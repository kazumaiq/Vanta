using System.Net.NetworkInformation;
using System.Net.WebSockets;
using System.Text;
using System.Text.Json;
using Vanta.Agent.Core.Files;
using Vanta.Agent.Core.Protocol;
using Vanta.Agent.Core.Sessions;
using Vanta.Agent.Core.Storage;
using Vanta.Agent.Core.SystemInfo;

namespace Vanta.Agent.Core.Network;

public enum ConnectionStatus
{
    Disconnected,
    Connecting,
    Connected,
    Reconnecting,
    Revoked,
}

public interface IRtcSignalHandler
{
    Task OnOfferAsync(SdpPayload offer, Func<string, object, Task> sendSignal, CancellationToken ct);
    Task OnIceCandidateAsync(IceCandidatePayload candidate, CancellationToken ct);
    void EndSession(string sessionId);
}

/// <summary>
/// Manages the persistent outbound WebSocket connection to VANTA's control plane
/// with 30s heartbeats, exponential backoff, network-change recovery, and 401 revocation.
/// </summary>
public sealed class AgentConnection : IDisposable
{
    private readonly CredentialStore _credStore;
    private readonly Func<AgentSettings> _getSettings;
    private readonly SystemMetricsCollector _metrics;
    private readonly SessionManager _sessions;
    private readonly FileService _files;
    private readonly IConsentPrompt _consentPrompt;
    private readonly IRtcSignalHandler? _rtcHandler;
    private readonly int _heartbeatIntervalSec;
    private readonly SemaphoreSlim _sendLock = new(1, 1);

    private ClientWebSocket? _ws;
    private CancellationTokenSource? _reconnectTrigger;
    private bool _disposed;

    public event Action<ConnectionStatus>? StatusChanged;
    public event Action<SystemMetrics>? HeartbeatSent;
    public event Action<string>? Revoked;

    public AgentConnection(
        CredentialStore credStore,
        Func<AgentSettings> getSettings,
        SystemMetricsCollector metrics,
        SessionManager sessions,
        FileService files,
        IConsentPrompt consentPrompt,
        IRtcSignalHandler? rtcHandler = null,
        int heartbeatIntervalSec = ProtocolConstants.HeartbeatIntervalSec)
    {
        _credStore = credStore;
        _getSettings = getSettings;
        _metrics = metrics;
        _sessions = sessions;
        _files = files;
        _consentPrompt = consentPrompt;
        _rtcHandler = rtcHandler;
        _heartbeatIntervalSec = heartbeatIntervalSec;

        NetworkChange.NetworkAvailabilityChanged += OnNetworkAvailabilityChanged;
    }

    private void OnNetworkAvailabilityChanged(object? sender, NetworkAvailabilityEventArgs e)
    {
        if (e.IsAvailable)
        {
            try { _reconnectTrigger?.Cancel(); } catch { }
        }
    }

    public async Task RunAsync(CancellationToken ct)
    {
        int attempt = 0;

        while (!ct.IsCancellationRequested)
        {
            var cred = _credStore.Load();
            if (cred is null)
            {
                StatusChanged?.Invoke(ConnectionStatus.Disconnected);
                await Task.Delay(2000, ct);
                continue;
            }

            StatusChanged?.Invoke(attempt == 0 ? ConnectionStatus.Connecting : ConnectionStatus.Reconnecting);
            var connectedAt = DateTimeOffset.MinValue;

            try
            {
                using var ws = new ClientWebSocket();
                ws.Options.SetRequestHeader("Authorization", $"Bearer {cred.Credential}");
                ws.Options.KeepAliveInterval = TimeSpan.FromSeconds(25);

                var wsUri = BuildAgentWsUri(cred.ServerUrl);
                await ws.ConnectAsync(wsUri, ct);

                _ws = ws;
                connectedAt = DateTimeOffset.UtcNow;
                StatusChanged?.Invoke(ConnectionStatus.Connected);

                // Send hello immediately.
                var settings = _getSettings();
                await SendEnvelopeAsync(ws, "hello", null, new
                {
                    protocol = ProtocolConstants.ProtocolVersion,
                    device = _metrics.GetDeviceInfo(),
                    capabilities = settings.ToCapabilities(),
                }, ct);

                // Send initial heartbeat right away so dashboard gets immediate real metrics.
                await SendHeartbeatAsync(ws, ct);

                using var loopCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
                var hbTask = RunHeartbeatLoopAsync(ws, loopCts.Token);
                var rxTask = RunReceiveLoopAsync(ws, loopCts.Token);

                await Task.WhenAny(hbTask, rxTask);
                await loopCts.CancelAsync();
                try { await Task.WhenAll(hbTask, rxTask); } catch { }
            }
            catch (WebSocketException ex) when (ex.Message.Contains("401", StringComparison.OrdinalIgnoreCase))
            {
                HandleRevoked("credential_revoked");
                return;
            }
            catch (OperationCanceledException) when (ct.IsCancellationRequested)
            {
                break;
            }
            catch
            {
                // Transient network or server error; reconnect with backoff.
            }
            finally
            {
                _ws = null;
                _sessions.EndAll("disconnected");
            }

            if (ct.IsCancellationRequested) break;

            // Reset backoff if connection stayed healthy for at least 60 seconds.
            if (connectedAt != DateTimeOffset.MinValue &&
                DateTimeOffset.UtcNow - connectedAt >= TimeSpan.FromSeconds(60))
            {
                attempt = 0;
            }

            var delayMs = Backoff.DelayMs(attempt++);
            StatusChanged?.Invoke(ConnectionStatus.Reconnecting);

            _reconnectTrigger?.Dispose();
            _reconnectTrigger = CancellationTokenSource.CreateLinkedTokenSource(ct);
            try
            {
                await Task.Delay(delayMs, _reconnectTrigger.Token);
            }
            catch (OperationCanceledException) when (!ct.IsCancellationRequested)
            {
                // Network became available — retry immediately.
                attempt = 0;
            }
        }

        StatusChanged?.Invoke(ConnectionStatus.Disconnected);
    }

    public async Task PushCapabilitiesAsync(Capabilities capabilities, CancellationToken ct = default)
    {
        var ws = _ws;
        if (ws is { State: WebSocketState.Open })
        {
            await SendEnvelopeAsync(ws, "capabilities", null, capabilities, ct);
        }
    }

    public async Task EndSessionFromUserAsync(string sessionId, string reason = "ended_by_owner", CancellationToken ct = default)
    {
        _sessions.EndSession(sessionId, reason);
        _rtcHandler?.EndSession(sessionId);
        var ws = _ws;
        if (ws is { State: WebSocketState.Open })
        {
            await SendEnvelopeAsync(ws, "session.ended", null, new { sessionId, reason }, ct);
        }
    }

    private async Task RunHeartbeatLoopAsync(ClientWebSocket ws, CancellationToken ct)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(_heartbeatIntervalSec));
        while (await timer.WaitForNextTickAsync(ct))
        {
            if (ws.State != WebSocketState.Open) break;
            await SendHeartbeatAsync(ws, ct);
        }
    }

    private async Task SendHeartbeatAsync(ClientWebSocket ws, CancellationToken ct)
    {
        var sample = _metrics.CollectMetrics();
        await SendEnvelopeAsync(ws, "heartbeat", null, sample, ct);
        HeartbeatSent?.Invoke(sample);
    }

    private async Task RunReceiveLoopAsync(ClientWebSocket ws, CancellationToken ct)
    {
        var buffer = new byte[16 * 1024];
        using var ms = new MemoryStream();

        while (ws.State == WebSocketState.Open && !ct.IsCancellationRequested)
        {
            ms.SetLength(0);
            WebSocketReceiveResult result;
            do
            {
                result = await ws.ReceiveAsync(buffer, ct);
                if (result.MessageType == WebSocketMessageType.Close)
                {
                    if (result.CloseStatus == (WebSocketCloseStatus)4001)
                    {
                        HandleRevoked(result.CloseStatusDescription ?? "unpaired");
                    }
                    return;
                }
                if (ms.Length + result.Count > ProtocolConstants.MaxFrameBytes)
                    return;
                ms.Write(buffer, 0, result.Count);
            }
            while (!result.EndOfMessage);

            if (result.MessageType != WebSocketMessageType.Text) continue;
            var text = Encoding.UTF8.GetString(ms.GetBuffer(), 0, (int)ms.Length);
            if (text == "pong") continue;

            WireEnvelope? env;
            try
            {
                env = JsonSerializer.Deserialize<WireEnvelope>(text, ProtocolConstants.JsonOptions);
            }
            catch
            {
                continue;
            }
            if (env is null) continue;

            await HandleServerMessageAsync(ws, env, ct);
        }
    }

    private async Task HandleServerMessageAsync(ClientWebSocket ws, WireEnvelope env, CancellationToken ct)
    {
        switch (env.Type)
        {
            case "welcome":
            case "ack":
                break;

            case "device.revoked":
                var reason = env.Data?.TryGetProperty("reason", out var r) == true
                    ? r.GetString() ?? "revoked"
                    : "revoked";
                HandleRevoked(reason);
                try { await ws.CloseAsync(WebSocketCloseStatus.NormalClosure, reason, ct); } catch { }
                break;

            case "session.request":
                if (env.Data is { } reqEl)
                {
                    var req = reqEl.Deserialize<SessionRequestPayload>(ProtocolConstants.JsonOptions);
                    if (req is not null)
                    {
                        _ = Task.Run(async () =>
                        {
                            var decision = await _sessions.HandleRequestAsync(
                                req,
                                _getSettings().ToCapabilities(),
                                _consentPrompt,
                                ct,
                                _credStore.Load()?.AccountEmail);
                            await SendEnvelopeAsync(ws, "session.response", null, new
                            {
                                sessionId = req.SessionId,
                                accepted = decision.Accepted,
                                reason = decision.Reason,
                            }, ct);
                        }, ct);
                    }
                }
                break;

            case "session.cancel":
                if (env.Data is { } cancelEl)
                {
                    var cancel = cancelEl.Deserialize<SessionCancelPayload>(ProtocolConstants.JsonOptions);
                    if (cancel is not null)
                    {
                        _sessions.EndSession(cancel.SessionId, cancel.Reason);
                        _rtcHandler?.EndSession(cancel.SessionId);
                    }
                }
                break;

            case "rtc.offer":
                if (env.Data is { } offerEl && _rtcHandler is not null)
                {
                    var offer = offerEl.Deserialize<SdpPayload>(ProtocolConstants.JsonOptions);
                    if (offer is not null && _sessions.HasActiveSession(offer.SessionId, "desktop"))
                    {
                        _ = Task.Run(() => _rtcHandler.OnOfferAsync(
                            offer,
                            (type, payload) => SendEnvelopeAsync(ws, type, null, payload, ct),
                            ct), ct);
                    }
                }
                break;

            case "rtc.ice":
                if (env.Data is { } iceEl && _rtcHandler is not null)
                {
                    var ice = iceEl.Deserialize<IceCandidatePayload>(ProtocolConstants.JsonOptions);
                    if (ice is not null)
                    {
                        await _rtcHandler.OnIceCandidateAsync(ice, ct);
                    }
                }
                break;

            case "rpc":
                if (env.Data is { } rpcEl && !string.IsNullOrEmpty(env.Id))
                {
                    var rpc = rpcEl.Deserialize<RpcPayload>(ProtocolConstants.JsonOptions);
                    if (rpc is not null)
                    {
                        var rpcId = env.Id;
                        _ = Task.Run(async () =>
                        {
                            var (ok, result, error) = await _files.HandleRpcAsync(rpc, ct);
                            object payload = ok
                                ? new { ok = true, result }
                                : new { ok = false, error };
                            await SendEnvelopeAsync(ws, "rpc.result", rpcId, payload, ct);
                        }, ct);
                    }
                }
                break;
        }
    }

    private void HandleRevoked(string reason)
    {
        _credStore.Clear();
        _sessions.EndAll(reason);
        StatusChanged?.Invoke(ConnectionStatus.Revoked);
        Revoked?.Invoke(reason);
    }

    private async Task SendEnvelopeAsync(ClientWebSocket ws, string type, string? id, object data, CancellationToken ct)
    {
        if (ws.State != WebSocketState.Open) return;
        var envelope = id is null
            ? (object)new { t = type, d = data }
            : new { t = type, id, d = data };
        var bytes = JsonSerializer.SerializeToUtf8Bytes(envelope, ProtocolConstants.JsonOptions);

        await _sendLock.WaitAsync(ct);
        try
        {
            if (ws.State == WebSocketState.Open)
            {
                await ws.SendAsync(bytes, WebSocketMessageType.Text, endOfMessage: true, ct);
            }
        }
        finally
        {
            _sendLock.Release();
        }
    }

    public static Uri BuildAgentWsUri(string serverUrl)
    {
        var uri = new Uri(serverUrl.TrimEnd('/'));
        var scheme = uri.Scheme.Equals("https", StringComparison.OrdinalIgnoreCase) ? "wss" : "ws";
        var builder = new UriBuilder(uri) { Scheme = scheme, Path = "/ws/agent" };
        if ((scheme == "wss" && uri.Port == 443) || (scheme == "ws" && uri.Port == 80))
        {
            builder.Port = -1;
        }
        return builder.Uri;
    }

    public void Dispose()
    {
        if (_disposed) return;
        _disposed = true;
        NetworkChange.NetworkAvailabilityChanged -= OnNetworkAvailabilityChanged;
        _reconnectTrigger?.Dispose();
        _sendLock.Dispose();
    }
}
