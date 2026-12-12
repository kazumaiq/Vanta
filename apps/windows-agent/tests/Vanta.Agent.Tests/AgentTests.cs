using System.Net;
using System.Net.WebSockets;
using System.Text;
using System.Text.Json;
using Vanta.Agent.Core.Files;
using Vanta.Agent.Core.Network;
using Vanta.Agent.Core.Protocol;
using Vanta.Agent.Core.Security;
using Vanta.Agent.Core.Sessions;
using Vanta.Agent.Core.Storage;
using Vanta.Agent.Core.SystemInfo;
using Xunit;

namespace Vanta.Agent.Tests;

public sealed class AgentTests
{
    [Fact]
    public void PathGuard_AllowsValidSubpath_AndBlocksTraversalAdsReservedAndEscapes()
    {
        var root = Path.Combine(Path.GetTempPath(), "vanta-pg-" + Guid.NewGuid().ToString("N"));
        var sub = Path.Combine(root, "docs");
        Directory.CreateDirectory(sub);
        try
        {
            var guard = new PathGuard([new ApprovedFolder("r1", "Root", root)]);

            Assert.True(guard.TryResolve("r1", out var resolvedRoot, out _));
            Assert.Equal(Path.GetFullPath(root), resolvedRoot);

            Assert.True(guard.TryResolve("r1/docs/report.txt", out var resolvedFile, out _));
            Assert.StartsWith(Path.GetFullPath(root) + Path.DirectorySeparatorChar, resolvedFile);

            // Traversal
            Assert.False(guard.TryResolve("r1/../Windows/System32", out _, out _));
            Assert.False(guard.TryResolve("r1/docs/../../secret.txt", out _, out _));
            // Alternate data stream
            Assert.False(guard.TryResolve("r1/file.txt:hidden", out _, out _));
            // Reserved Windows device names
            Assert.False(guard.TryResolve("r1/CON", out _, out _));
            Assert.False(guard.TryResolve("r1/NUL.txt", out _, out _));
            Assert.False(guard.TryResolve("r1/COM1", out _, out _));
            // Trailing dot/space
            Assert.False(guard.TryResolve("r1/test.", out _, out _));
            Assert.False(guard.TryResolve("r1/test ", out _, out _));
            // Unapproved root
            Assert.False(guard.TryResolve("unknown/file.txt", out _, out _));
            // UNC path
            Assert.False(guard.TryResolve("\\\\server\\share\\file.txt", out _, out _));
        }
        finally
        {
            Directory.Delete(root, recursive: true);
        }
    }

    [Fact]
    public void Backoff_GrowsExponentiallyAndCapsAtMax()
    {
        Assert.Equal(1000, Backoff.DelayMs(0, 1000, 60_000, () => 1.0));
        Assert.Equal(500, Backoff.DelayMs(0, 1000, 60_000, () => 0.0));
        Assert.Equal(4000, Backoff.DelayMs(2, 1000, 60_000, () => 1.0));
        Assert.Equal(60_000, Backoff.DelayMs(10, 1000, 60_000, () => 1.0));
    }

    [Fact]
    public void SystemMetricsCollector_ReturnsRealHardwareAndPlausibleTelemetry()
    {
        var collector = new SystemMetricsCollector();
        var info = collector.GetDeviceInfo("1.0.0");

        Assert.Equal(Environment.MachineName, info.Hostname);
        Assert.False(string.IsNullOrWhiteSpace(info.OsName));
        Assert.True(info.CpuLogicalProcessors >= 1);
        Assert.True(info.CpuCores >= 1);
        Assert.True(info.MemoryTotalBytes > 100_000_000);
        Assert.NotEmpty(info.Disks);

        var m1 = collector.CollectMetrics();
        Thread.Sleep(50);
        var m2 = collector.CollectMetrics();
        Assert.InRange(m2.CpuPercent, 0.0, 100.0);
        Assert.True(m2.MemoryTotalBytes == info.MemoryTotalBytes);
        Assert.True(m2.MemoryUsedBytes > 0 && m2.MemoryUsedBytes <= m2.MemoryTotalBytes);
        Assert.True(m2.UptimeSec >= m1.UptimeSec);
    }

    [Fact]
    public void CredentialStore_EncryptsWithDpapiAndRoundTrips()
    {
        var dir = Path.Combine(Path.GetTempPath(), "vanta-cred-" + Guid.NewGuid().ToString("N"));
        try
        {
            var store = new CredentialStore(dir);
            var secret = "vnt_0123456789abcdef0123456789abcdef_SuperSecretTokenValue1234567890";
            var cred = new StoredCredential("https://vanta.test", Guid.NewGuid().ToString(), "PC", "a@b.com", secret, DateTimeOffset.UtcNow);
            store.Save(cred);

            var rawBytes = File.ReadAllText(store.FilePath);
            Assert.DoesNotContain("SuperSecretTokenValue", rawBytes);

            var loaded = store.Load();
            Assert.NotNull(loaded);
            Assert.Equal(secret, loaded!.Credential);
            Assert.Equal(cred.DeviceId, loaded.DeviceId);

            store.Clear();
            Assert.Null(store.Load());
        }
        finally
        {
            if (Directory.Exists(dir)) Directory.Delete(dir, recursive: true);
        }
    }

    [Fact]
    public async Task PairingClient_CompletesPairingAgainstLocalServer()
    {
        var port = GetFreePort();
        var prefix = $"http://127.0.0.1:{port}/";
        using var listener = new HttpListener();
        listener.Prefixes.Add(prefix);
        listener.Start();

        var serverTask = Task.Run(async () =>
        {
            var ctx = await listener.GetContextAsync();
            Assert.Equal("/api/v1/devices/pair/complete", ctx.Request.Url?.AbsolutePath);
            using var reader = new StreamReader(ctx.Request.InputStream);
            var body = await reader.ReadToEndAsync();
            Assert.Contains("ABCDEF23", body);

            var resp = JsonSerializer.Serialize(new
            {
                deviceId = Guid.NewGuid().ToString(),
                deviceName = "TEST-PC",
                credential = "vnt_0123456789abcdef0123456789abcdef_abcdef0123456789abcdef0123456789",
                account = new { email = "owner@vanta.test" },
            });
            var bytes = Encoding.UTF8.GetBytes(resp);
            ctx.Response.StatusCode = 201;
            ctx.Response.ContentType = "application/json";
            await ctx.Response.OutputStream.WriteAsync(bytes);
            ctx.Response.Close();
        });

        using var http = new HttpClient();
        var client = new PairingClient(http);
        var info = new SystemMetricsCollector().GetDeviceInfo();
        var res = await client.CompletePairingAsync(prefix, "abcd-ef23", info);
        await serverTask;

        Assert.Equal("owner@vanta.test", res.Account.Email);
        Assert.StartsWith("vnt_", res.Credential);
    }

    [Fact]
    public async Task SessionManager_AutoDeniesWhenCapabilityDisabled()
    {
        var sm = new SessionManager();
        var req = new SessionRequestPayload(
            Guid.NewGuid().ToString(),
            "desktop",
            new RequestedByInfo("a@b.com", "A"),
            "127.0.0.1",
            "Test",
            [],
            DateTimeOffset.UtcNow.AddSeconds(30).ToString("O"));

        var decision = await sm.HandleRequestAsync(
            req,
            new Capabilities(RemoteDesktop: false, Files: false),
            new AlwaysDenyConsentPrompt(),
            CancellationToken.None);

        Assert.False(decision.Accepted);
        Assert.Equal("capability_disabled", decision.Reason);
    }

    [Fact]
    public async Task FileService_ListsCreatesRenamesAndDeletesWithinApprovedRoot()
    {
        var root = Path.Combine(Path.GetTempPath(), "vanta-fs-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(root);
        try
        {
            var settings = new AgentSettings
            {
                AllowFiles = true,
                ApprovedFolders = [new ApprovedFolder("docs", "Docs", root)],
            };
            var sm = new SessionManager();
            var sid = Guid.NewGuid().ToString();
            var req = new SessionRequestPayload(
                sid, "files", new RequestedByInfo("a@b.com", "A"), null, null, [],
                DateTimeOffset.UtcNow.AddMinutes(5).ToString("O"));
            var accept = await sm.HandleRequestAsync(req, settings.ToCapabilities(), new TestAcceptConsent(), CancellationToken.None);
            Assert.True(accept.Accepted);

            using var http = new HttpClient();
            var svc = new FileService(() => settings, sm, http, () => null);

            // mkdir
            var mk = await svc.HandleRpcAsync(new RpcPayload("files.mkdir", sid, JsonSerializer.SerializeToElement(new { path = "docs/sub" })), CancellationToken.None);
            Assert.True(mk.Ok);
            Assert.True(Directory.Exists(Path.Combine(root, "sub")));

            // rename
            var rn = await svc.HandleRpcAsync(new RpcPayload("files.rename", sid, JsonSerializer.SerializeToElement(new { path = "docs/sub", newName = "sub2" })), CancellationToken.None);
            Assert.True(rn.Ok);
            Assert.True(Directory.Exists(Path.Combine(root, "sub2")));

            // list
            var ls = await svc.HandleRpcAsync(new RpcPayload("files.list", sid, JsonSerializer.SerializeToElement(new { path = "docs" })), CancellationToken.None);
            Assert.True(ls.Ok);

            // delete
            var dl = await svc.HandleRpcAsync(new RpcPayload("files.delete", sid, JsonSerializer.SerializeToElement(new { path = "docs/sub2" })), CancellationToken.None);
            Assert.True(dl.Ok);
            Assert.False(Directory.Exists(Path.Combine(root, "sub2")));
        }
        finally
        {
            if (Directory.Exists(root)) Directory.Delete(root, recursive: true);
        }
    }

    [Fact]
    public async Task AgentConnection_ReconnectsAndHandlesRevokeOn401()
    {
        var port = GetFreePort();
        var prefix = $"http://127.0.0.1:{port}/";
        var dir = Path.Combine(Path.GetTempPath(), "vanta-ws-" + Guid.NewGuid().ToString("N"));
        using var listener = new HttpListener();
        listener.Prefixes.Add(prefix);
        listener.Start();

        int connections = 0;
        var serverTask = Task.Run(async () =>
        {
            // First connection: accept WebSocket, receive hello, then close abruptly to trigger reconnect.
            var ctx1 = await listener.GetContextAsync();
            connections++;
            var wsCtx = await ctx1.AcceptWebSocketAsync(null);
            var buf = new byte[8192];
            await wsCtx.WebSocket.ReceiveAsync(buf, CancellationToken.None);
            await wsCtx.WebSocket.CloseOutputAsync(WebSocketCloseStatus.InternalServerError, "drop", CancellationToken.None);

            // Second connection: return 401 to test revocation wipe.
            var ctx2 = await listener.GetContextAsync();
            connections++;
            ctx2.Response.StatusCode = 401;
            ctx2.Response.Close();
        });

        try
        {
            var credStore = new CredentialStore(dir);
            credStore.Save(new StoredCredential(
                prefix.TrimEnd('/'),
                Guid.NewGuid().ToString(),
                "TEST-PC",
                "a@b.com",
                "vnt_0123456789abcdef0123456789abcdef_secretsecretsecretsecretsecret12",
                DateTimeOffset.UtcNow));

            using var http = new HttpClient();
            var sm = new SessionManager();
            var settings = new AgentSettings { ServerUrl = prefix.TrimEnd('/') };
            var fs = new FileService(() => settings, sm, http, () => credStore.Load());
            using var conn = new AgentConnection(
                credStore, () => settings, new SystemMetricsCollector(), sm, fs, new AlwaysDenyConsentPrompt(), heartbeatIntervalSec: 30);

            bool revoked = false;
            conn.Revoked += (_) => revoked = true;

            using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(15));
            await conn.RunAsync(cts.Token);
            await serverTask;

            Assert.Equal(2, connections);
            Assert.True(revoked);
            Assert.Null(credStore.Load());
        }
        finally
        {
            if (Directory.Exists(dir)) Directory.Delete(dir, recursive: true);
        }
    }

    [Fact]
    public async Task Cli_StatusCommandExitsZero()
    {
        var dir = Path.Combine(Path.GetTempPath(), "vanta-cli-" + Guid.NewGuid().ToString("N"));
        try
        {
            var exit = await Vanta.Agent.Cli.Program.Main(["status", "--data-dir", dir]);
            Assert.Equal(0, exit);
        }
        finally
        {
            if (Directory.Exists(dir)) Directory.Delete(dir, recursive: true);
        }
    }

    private sealed class TestAcceptConsent : IConsentPrompt
    {
        public Task<ConsentDecision> RequestConsentAsync(SessionRequestPayload request, CancellationToken ct) =>
            Task.FromResult(new ConsentDecision(true));
    }

    private static int GetFreePort()
    {
        var l = new System.Net.Sockets.TcpListener(IPAddress.Loopback, 0);
        l.Start();
        int p = ((IPEndPoint)l.LocalEndpoint).Port;
        l.Stop();
        return p;
    }
}
