namespace Vanta.Agent.Core.Network;

/// <summary>
/// Exponential backoff with full jitter, matching packages/protocol.
/// </summary>
public static class Backoff
{
    public static int DelayMs(int attempt, int baseMs = 1000, int maxMs = 60_000, Func<double>? random = null)
    {
        var rng = random ?? Random.Shared.NextDouble;
        var safeAttempt = Math.Max(0, Math.Min(attempt, 20));
        var exp = Math.Min((double)maxMs, baseMs * Math.Pow(2, safeAttempt));
        return (int)Math.Round(exp / 2.0 + rng() * (exp / 2.0));
    }
}
