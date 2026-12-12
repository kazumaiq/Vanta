using System.Text.Json;
using Vanta.Agent.Core.Files;
using Vanta.Agent.Core.Network;
using Vanta.Agent.Core.Protocol;
using Vanta.Agent.Core.Sessions;
using Vanta.Agent.Core.Storage;
using Vanta.Agent.Core.SystemInfo;

namespace Vanta.Agent.Cli;

public static class Program
{
    public static async Task<int> Main(string[] args)
    {
        if (args.Length == 0 || args[0] is "-h" or "--help")
        {
            Console.WriteLine("VANTA Agent CLI");
            Console.WriteLine("  vanta-agent pair --server <url> --code <code> [--data-dir <dir>]");
            Console.WriteLine("  vanta-agent run [--data-dir <dir>] [--heartbeat-sec <n>]");
            Console.WriteLine("  vanta-agent status [--data-dir <dir>]");
            Console.WriteLine("  vanta-agent unpair [--data-dir <dir>]");
            return 0;
        }

        var cmd = args[0].ToLowerInvariant();
        var dataDir = GetArg(args, "--data-dir") ?? SettingsStore.DefaultDataDir();
        var credStore = new CredentialStore(dataDir);
        var settingsStore = new SettingsStore(dataDir);
        var collector = new SystemMetricsCollector();

        switch (cmd)
        {
            case "status":
            {
                var cred = credStore.Load();
                var dev = collector.GetDeviceInfo();
                var metrics = collector.CollectMetrics();
                Console.WriteLine(JsonSerializer.Serialize(new
                {
                    paired = cred is not null,
                    deviceId = cred?.DeviceId,
                    serverUrl = cred?.ServerUrl,
                    hostname = dev.Hostname,
                    osName = dev.OsName,
                    cpuModel = dev.CpuModel,
                    memoryTotalBytes = dev.MemoryTotalBytes,
                    uptimeSec = metrics.UptimeSec,
                }, ProtocolConstants.JsonOptions));
                return 0;
            }

            case "pair":
            {
                var server = GetArg(args, "--server");
                var code = GetArg(args, "--code");
                if (string.IsNullOrWhiteSpace(server) || string.IsNullOrWhiteSpace(code))
                {
                    Console.Error.WriteLine("Usage: vanta-agent pair --server <url> --code <code> [--data-dir <dir>]");
                    return 2;
                }

                using var http = new HttpClient { Timeout = TimeSpan.FromSeconds(20) };
                var client = new PairingClient(http);
                var result = await client.CompletePairingAsync(server, code, collector.GetDeviceInfo());

                credStore.Save(new StoredCredential(
                    server.TrimEnd('/'),
                    result.DeviceId,
                    result.DeviceName,
                    result.Account.Email,
                    result.Credential,
                    DateTimeOffset.UtcNow));

                var settings = settingsStore.Load();
                settings.ServerUrl = server.TrimEnd('/');
                settingsStore.Save(settings);

                Console.WriteLine(JsonSerializer.Serialize(new
                {
                    @event = "paired",
                    deviceId = result.DeviceId,
                    deviceName = result.DeviceName,
                    accountEmail = result.Account.Email,
                }, ProtocolConstants.JsonOptions));
                return 0;
            }

            case "unpair":
            {
                var cred = credStore.Load();
                if (cred is not null)
                {
                    using var http = new HttpClient { Timeout = TimeSpan.FromSeconds(15) };
                    var client = new PairingClient(http);
                    try { await client.UnpairAsync(cred.ServerUrl, cred.Credential); } catch { }
                    credStore.Clear();
                }
                Console.WriteLine(JsonSerializer.Serialize(new { @event = "unpaired" }));
                return 0;
            }

            case "run":
            {
                var cred = credStore.Load();
                if (cred is null)
                {
                    Console.Error.WriteLine("Device is not paired. Run 'vanta-agent pair' first.");
                    return 2;
                }

                int hbSec = int.TryParse(GetArg(args, "--heartbeat-sec"), out var n) && n >= 2
                    ? n
                    : ProtocolConstants.HeartbeatIntervalSec;

                using var cts = new CancellationTokenSource();
                Console.CancelKeyPress += (_, e) => { e.Cancel = true; cts.Cancel(); };

                using var http = new HttpClient();
                var sessions = new SessionManager();
                var files = new FileService(() => settingsStore.Load(), sessions, http, () => credStore.Load());
                var consent = new AlwaysDenyConsentPrompt();

                int exitCode = 0;
                using var conn = new AgentConnection(
                    credStore,
                    () => new AgentSettings { ServerUrl = cred.ServerUrl, AllowRemoteDesktop = false, AllowFiles = false },
                    collector,
                    sessions,
                    files,
                    consent,
                    rtcHandler: null,
                    heartbeatIntervalSec: hbSec);

                conn.StatusChanged += (status) =>
                {
                    Console.WriteLine(JsonSerializer.Serialize(new { @event = status.ToString().ToLowerInvariant() }));
                };
                conn.HeartbeatSent += (m) =>
                {
                    Console.WriteLine(JsonSerializer.Serialize(new
                    {
                        @event = "heartbeat",
                        cpu = m.CpuPercent,
                        memoryUsedBytes = m.MemoryUsedBytes,
                        memoryTotalBytes = m.MemoryTotalBytes,
                    }));
                };
                conn.Revoked += (reason) =>
                {
                    Console.WriteLine(JsonSerializer.Serialize(new { @event = "revoked", reason }));
                    exitCode = 3;
                    cts.Cancel();
                };

                await conn.RunAsync(cts.Token);
                return exitCode;
            }

            default:
                Console.Error.WriteLine($"Unknown command '{cmd}'");
                return 2;
        }
    }

    private static string? GetArg(string[] args, string name)
    {
        for (int i = 0; i < args.Length - 1; i++)
        {
            if (string.Equals(args[i], name, StringComparison.OrdinalIgnoreCase))
                return args[i + 1];
        }
        return null;
    }
}
