using System.Collections.Concurrent;
using Vanta.Agent.Core.Protocol;

namespace Vanta.Agent.Core.Sessions;

public sealed record ConsentDecision(bool Accepted, string? Reason = null);

public interface IConsentPrompt
{
    Task<ConsentDecision> RequestConsentAsync(SessionRequestPayload request, CancellationToken ct);
}

/// <summary>
/// Headless consent policy that always denies remote access (used by CLI mode).
/// </summary>
public sealed class AlwaysDenyConsentPrompt : IConsentPrompt
{
    public Task<ConsentDecision> RequestConsentAsync(SessionRequestPayload request, CancellationToken ct) =>
        Task.FromResult(new ConsentDecision(false, "no_interactive_consent_ui"));
}

public sealed record ActiveSession(
    string SessionId,
    string Kind,
    string RequestedByEmail,
    List<IceServerConfig> IceServers,
    DateTimeOffset StartedAt
);

public sealed class SessionManager
{
    private readonly ConcurrentDictionary<string, ActiveSession> _active = new();

    public event Action<ActiveSession>? SessionStarted;
    public event Action<string, string>? SessionEnded;

    public IReadOnlyCollection<ActiveSession> ActiveSessions => _active.Values.ToList();

    public bool HasActiveSession(string sessionId, string requiredKind) =>
        _active.TryGetValue(sessionId, out var s) &&
        string.Equals(s.Kind, requiredKind, StringComparison.OrdinalIgnoreCase);

    public async Task<ConsentDecision> HandleRequestAsync(
        SessionRequestPayload req,
        Capabilities capabilities,
        IConsentPrompt consentPrompt,
        CancellationToken ct,
        string? pairedOwnerEmail = null)
    {
        // Defense-in-depth: never accept a session requested by a different account email.
        if (!string.IsNullOrWhiteSpace(pairedOwnerEmail) &&
            !string.Equals(req.RequestedBy.Email, pairedOwnerEmail, StringComparison.OrdinalIgnoreCase))
        {
            return new ConsentDecision(false, "owner_mismatch");
        }

        if (req.Kind == "desktop" && !capabilities.RemoteDesktop)
            return new ConsentDecision(false, "capability_disabled");
        if (req.Kind == "files" && !capabilities.Files)
            return new ConsentDecision(false, "capability_disabled");

        if (capabilities.Unattended)
        {
            var active = new ActiveSession(
                req.SessionId,
                req.Kind,
                req.RequestedBy.Email,
                req.IceServers,
                DateTimeOffset.UtcNow);
            _active[req.SessionId] = active;
            SessionStarted?.Invoke(active);
            return new ConsentDecision(true);
        }

        if (DateTimeOffset.TryParse(req.ExpiresAt, out var expiresAt))
        {
            var remaining = expiresAt - DateTimeOffset.UtcNow;
            if (remaining <= TimeSpan.Zero)
                return new ConsentDecision(false, "expired");

            using var timeoutCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeoutCts.CancelAfter(remaining);
            try
            {
                var decision = await consentPrompt.RequestConsentAsync(req, timeoutCts.Token);
                if (decision.Accepted)
                {
                    var active = new ActiveSession(
                        req.SessionId,
                        req.Kind,
                        req.RequestedBy.Email,
                        req.IceServers,
                        DateTimeOffset.UtcNow);
                    _active[req.SessionId] = active;
                    SessionStarted?.Invoke(active);
                }
                return decision;
            }
            catch (OperationCanceledException) when (!ct.IsCancellationRequested)
            {
                return new ConsentDecision(false, "consent_timeout");
            }
        }

        return new ConsentDecision(false, "invalid_expiry");
    }

    public bool EndSession(string sessionId, string reason)
    {
        if (_active.TryRemove(sessionId, out _))
        {
            SessionEnded?.Invoke(sessionId, reason);
            return true;
        }
        return false;
    }

    public void EndAll(string reason)
    {
        foreach (var id in _active.Keys.ToList())
        {
            EndSession(id, reason);
        }
    }
}
