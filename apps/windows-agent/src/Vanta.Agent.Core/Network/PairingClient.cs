using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Vanta.Agent.Core.Protocol;

namespace Vanta.Agent.Core.Network;

public sealed class PairingException(string code, string message, int? retryAfterSec = null)
    : Exception(message)
{
    public string Code { get; } = code;
    public int? RetryAfterSec { get; } = retryAfterSec;
}

public sealed class PairingClient(HttpClient http)
{
    public static string NormalizeCode(string raw) =>
        new string(raw.Where(c => !char.IsWhiteSpace(c) && c != '-').ToArray()).ToUpperInvariant();

    public async Task<PairCompleteResponse> CompletePairingAsync(
        string serverUrl,
        string code,
        DeviceInfo device,
        CancellationToken ct = default)
    {
        var baseUri = serverUrl.TrimEnd('/');
        var req = new PairCompleteRequest(NormalizeCode(code), device);

        using var response = await http.PostAsJsonAsync(
            $"{baseUri}/api/v1/devices/pair/complete",
            req,
            ProtocolConstants.JsonOptions,
            ct);

        if (response.IsSuccessStatusCode)
        {
            var result = await response.Content.ReadFromJsonAsync<PairCompleteResponse>(
                ProtocolConstants.JsonOptions,
                ct);
            return result ?? throw new PairingException("invalid_response", "Server returned empty pairing response");
        }

        int? retryAfter = null;
        if (response.StatusCode == HttpStatusCode.TooManyRequests &&
            response.Headers.RetryAfter?.Delta is { } delta)
        {
            retryAfter = (int)Math.Ceiling(delta.TotalSeconds);
        }

        string errCode = response.StatusCode == HttpStatusCode.TooManyRequests ? "rate_limited" : "invalid_code";
        string errMsg = $"Pairing failed ({(int)response.StatusCode})";
        try
        {
            using var doc = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(ct), cancellationToken: ct);
            if (doc.RootElement.TryGetProperty("error", out var errObj))
            {
                if (errObj.TryGetProperty("code", out var c)) errCode = c.GetString() ?? errCode;
                if (errObj.TryGetProperty("message", out var m)) errMsg = m.GetString() ?? errMsg;
            }
        }
        catch
        {
            // Keep default message.
        }

        throw new PairingException(errCode, errMsg, retryAfter);
    }

    public async Task<string> RotateCredentialAsync(string serverUrl, string currentCredential, CancellationToken ct = default)
    {
        var baseUri = serverUrl.TrimEnd('/');
        using var req = new HttpRequestMessage(HttpMethod.Post, $"{baseUri}/api/v1/agent/credentials/rotate");
        req.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", currentCredential);
        using var res = await http.SendAsync(req, ct);
        res.EnsureSuccessStatusCode();
        var body = await res.Content.ReadFromJsonAsync<RotateCredentialResponse>(ProtocolConstants.JsonOptions, ct);
        return body?.Credential ?? throw new InvalidOperationException("Empty credential from rotation");
    }

    public async Task UnpairAsync(string serverUrl, string currentCredential, CancellationToken ct = default)
    {
        var baseUri = serverUrl.TrimEnd('/');
        using var req = new HttpRequestMessage(HttpMethod.Post, $"{baseUri}/api/v1/agent/unpair");
        req.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", currentCredential);
        using var res = await http.SendAsync(req, ct);
        if (res.StatusCode != HttpStatusCode.Unauthorized && !res.IsSuccessStatusCode)
        {
            res.EnsureSuccessStatusCode();
        }
    }
}
