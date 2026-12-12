using System.Text.Json;
using System.Text.Json.Serialization;

namespace Vanta.Agent.Core.Protocol;

public static class ProtocolConstants
{
    public const int ProtocolVersion = 1;
    public const int HeartbeatIntervalSec = 30;
    public const int TransferPartSize = 8 * 1024 * 1024;
    public const int MaxFrameBytes = 256 * 1024;

    public static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
        PropertyNameCaseInsensitive = true,
    };
}

public sealed record WireEnvelope(
    [property: JsonPropertyName("t")] string Type,
    [property: JsonPropertyName("id")] string? Id = null,
    [property: JsonPropertyName("d")] JsonElement? Data = null
);

public sealed record DiskMetric(
    string Name,
    string? Label,
    long TotalBytes,
    long FreeBytes
);

public sealed record NetworkInterfaceMetric(
    string Name,
    string Type,
    long? SpeedMbps
);

public sealed record NetworkMetric(
    bool Online,
    List<NetworkInterfaceMetric>? Interfaces
);

public sealed record TelemetryExtras(
    double? TemperatureC,
    int? BatteryPercent,
    bool? IsCharging,
    string PowerSource,
    string? GpuName,
    int? ProcessCount,
    string? LocalIp
);

public sealed record SystemMetrics(
    double CpuPercent,
    long MemoryUsedBytes,
    long MemoryTotalBytes,
    List<DiskMetric> Disks,
    NetworkMetric Network,
    long UptimeSec,
    string CollectedAt,
    TelemetryExtras? Extras = null
);

public sealed record DeviceInfo(
    string Hostname,
    string OsName,
    string OsVersion,
    string? OsBuild,
    string Architecture,
    string CpuModel,
    int CpuCores,
    int CpuLogicalProcessors,
    long MemoryTotalBytes,
    List<DiskMetric> Disks,
    string AgentVersion
);

public sealed record Capabilities(
    bool RemoteDesktop,
    bool Files,
    bool Unattended = false
);

public sealed record IceServerConfig(
    JsonElement Urls,
    string? Username = null,
    string? Credential = null
);

public sealed record RequestedByInfo(string Email, string Name);

public sealed record SessionRequestPayload(
    string SessionId,
    string Kind,
    RequestedByInfo RequestedBy,
    string? Ip,
    string? UserAgent,
    List<IceServerConfig> IceServers,
    string ExpiresAt
);

public sealed record SessionCancelPayload(string SessionId, string Reason);

public sealed record SdpPayload(string SessionId, string Sdp);

public sealed record IceCandidatePayload(
    string SessionId,
    string? Candidate,
    string? SdpMid,
    int? SdpMLineIndex
);

public sealed record RpcPayload(
    string Method,
    string SessionId,
    JsonElement Params
);

public sealed record RpcError(string Code, string Message);

public sealed record PairCompleteRequest(string Code, DeviceInfo Device);

public sealed record PairAccountInfo(string Email);

public sealed record PairCompleteResponse(
    string DeviceId,
    string DeviceName,
    string Credential,
    PairAccountInfo Account
);

public sealed record RotateCredentialResponse(string Credential);
