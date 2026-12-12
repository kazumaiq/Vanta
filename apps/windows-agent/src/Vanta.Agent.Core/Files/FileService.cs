using System.Collections.Concurrent;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Vanta.Agent.Core.Protocol;
using Vanta.Agent.Core.Security;
using Vanta.Agent.Core.Sessions;
using Vanta.Agent.Core.Storage;

namespace Vanta.Agent.Core.Files;

/// <summary>
/// Implements authorized remote file operations strictly within owner-approved folders.
/// </summary>
public sealed class FileService(
    Func<AgentSettings> getSettings,
    SessionManager sessions,
    HttpClient http,
    Func<StoredCredential?> getCredential)
{
    private readonly ConcurrentDictionary<string, CancellationTokenSource> _transfers = new();

    public async Task<(bool Ok, object? Result, RpcError? Error)> HandleRpcAsync(
        RpcPayload rpc,
        CancellationToken ct)
    {
        var settings = getSettings();
        if (!settings.AllowFiles)
            return (false, null, new RpcError("capability_disabled", "File access is disabled on this PC"));

        if (!sessions.HasActiveSession(rpc.SessionId, "files"))
            return (false, null, new RpcError("no_active_session", "No approved file session"));

        var guard = new PathGuard(settings.ApprovedFolders);

        try
        {
            return rpc.Method switch
            {
                "files.roots" => (true, new
                {
                    roots = guard.Roots.Select(r => new { id = r.Id, name = r.Name }).ToArray()
                }, null),
                "files.list" => HandleList(guard, rpc.Params),
                "files.mkdir" => HandleMkdir(guard, rpc.Params),
                "files.rename" => HandleRename(guard, rpc.Params),
                "files.delete" => HandleDelete(guard, rpc.Params),
                "files.download" => HandleDownload(guard, rpc.Params),
                "files.upload" => HandleUpload(guard, rpc.Params),
                "transfer.cancel" => HandleCancel(rpc.Params),
                _ => (false, null, new RpcError("bad_request", $"Unknown method '{rpc.Method}'")),
            };
        }
        catch (UnauthorizedAccessException ex)
        {
            return (false, null, new RpcError("path_denied", ex.Message));
        }
        catch (IOException ex)
        {
            return (false, null, new RpcError("io_error", ex.Message));
        }
        finally
        {
            await Task.CompletedTask;
        }
    }

    private static (bool, object?, RpcError?) HandleList(PathGuard guard, JsonElement p)
    {
        var vpath = p.TryGetProperty("path", out var pe) ? pe.GetString() ?? "" : "";
        if (!guard.TryResolve(vpath, out var full, out var err))
            return (false, null, new RpcError("path_denied", err ?? "Path denied"));

        if (!Directory.Exists(full))
            return (false, null, new RpcError("not_found", "Directory not found"));

        var entries = new List<object>();
        foreach (var dir in Directory.EnumerateDirectories(full))
        {
            var di = new DirectoryInfo(dir);
            if ((di.Attributes & FileAttributes.ReparsePoint) != 0) continue;
            entries.Add(new
            {
                name = di.Name,
                type = "dir",
                size = (long?)null,
                modifiedAt = di.LastWriteTimeUtc.ToString("O"),
            });
        }
        foreach (var file in Directory.EnumerateFiles(full))
        {
            var fi = new FileInfo(file);
            if ((fi.Attributes & FileAttributes.ReparsePoint) != 0) continue;
            entries.Add(new
            {
                name = fi.Name,
                type = "file",
                size = fi.Length,
                modifiedAt = fi.LastWriteTimeUtc.ToString("O"),
            });
        }

        return (true, new { path = vpath, entries }, null);
    }

    private static (bool, object?, RpcError?) HandleMkdir(PathGuard guard, JsonElement p)
    {
        var vpath = p.TryGetProperty("path", out var pe) ? pe.GetString() ?? "" : "";
        if (!guard.TryResolve(vpath, out var full, out var err))
            return (false, null, new RpcError("path_denied", err ?? "Path denied"));
        if (Directory.Exists(full) || File.Exists(full))
            return (false, null, new RpcError("already_exists", "Path already exists"));

        Directory.CreateDirectory(full);
        return (true, new { path = vpath }, null);
    }

    private static (bool, object?, RpcError?) HandleRename(PathGuard guard, JsonElement p)
    {
        var vpath = p.TryGetProperty("path", out var pe) ? pe.GetString() ?? "" : "";
        var newName = p.TryGetProperty("newName", out var ne) ? ne.GetString() ?? "" : "";
        if (!PathGuard.IsValidSegment(newName))
            return (false, null, new RpcError("bad_request", "Invalid target name"));

        if (!guard.TryResolve(vpath, out var srcFull, out var err))
            return (false, null, new RpcError("path_denied", err ?? "Path denied"));

        var idx = vpath.LastIndexOf('/');
        if (idx <= 0)
            return (false, null, new RpcError("path_denied", "Cannot rename approved root folder"));

        var targetVirtual = vpath[..idx] + "/" + newName;
        if (!guard.TryResolve(targetVirtual, out var dstFull, out err))
            return (false, null, new RpcError("path_denied", err ?? "Destination path denied"));

        if (File.Exists(dstFull) || Directory.Exists(dstFull))
            return (false, null, new RpcError("already_exists", "Destination already exists"));

        if (File.Exists(srcFull))
            File.Move(srcFull, dstFull);
        else if (Directory.Exists(srcFull))
            Directory.Move(srcFull, dstFull);
        else
            return (false, null, new RpcError("not_found", "Source path not found"));

        return (true, new { path = targetVirtual }, null);
    }

    private static (bool, object?, RpcError?) HandleDelete(PathGuard guard, JsonElement p)
    {
        var vpath = p.TryGetProperty("path", out var pe) ? pe.GetString() ?? "" : "";
        var recursive = p.TryGetProperty("recursive", out var re) && re.ValueKind == JsonValueKind.True;

        if (!vpath.Contains('/'))
            return (false, null, new RpcError("path_denied", "Cannot delete approved root folder"));

        if (!guard.TryResolve(vpath, out var full, out var err))
            return (false, null, new RpcError("path_denied", err ?? "Path denied"));

        if (File.Exists(full))
        {
            File.Delete(full);
            return (true, new { deleted = true }, null);
        }

        if (Directory.Exists(full))
        {
            if (!recursive && Directory.EnumerateFileSystemEntries(full).Any())
                return (false, null, new RpcError("not_empty", "Directory is not empty"));
            Directory.Delete(full, recursive);
            return (true, new { deleted = true }, null);
        }

        return (false, null, new RpcError("not_found", "Path not found"));
    }

    private (bool, object?, RpcError?) HandleDownload(PathGuard guard, JsonElement p)
    {
        var vpath = p.TryGetProperty("path", out var pe) ? pe.GetString() ?? "" : "";
        var transferId = p.TryGetProperty("transferId", out var te) ? te.GetString() ?? "" : "";
        var partSize = p.TryGetProperty("partSize", out var pse) && pse.TryGetInt32(out var ps)
            ? Math.Clamp(ps, 64 * 1024, ProtocolConstants.TransferPartSize)
            : ProtocolConstants.TransferPartSize;

        if (!guard.TryResolve(vpath, out var full, out var err))
            return (false, null, new RpcError("path_denied", err ?? "Path denied"));
        if (!File.Exists(full))
            return (false, null, new RpcError("not_found", "File not found"));

        var fi = new FileInfo(full);
        var cts = new CancellationTokenSource();
        _transfers[transferId] = cts;

        _ = Task.Run(() => RunDownloadUploadToServerAsync(transferId, full, partSize, cts.Token));
        return (true, new { name = fi.Name, size = fi.Length }, null);
    }

    private (bool, object?, RpcError?) HandleUpload(PathGuard guard, JsonElement p)
    {
        var vpath = p.TryGetProperty("path", out var pe) ? pe.GetString() ?? "" : "";
        var name = p.TryGetProperty("name", out var ne) ? ne.GetString() ?? "" : "";
        var transferId = p.TryGetProperty("transferId", out var te) ? te.GetString() ?? "" : "";

        if (!PathGuard.IsValidSegment(name))
            return (false, null, new RpcError("bad_request", "Invalid file name"));

        var targetVirtual = vpath.TrimEnd('/') + "/" + name;
        if (!guard.TryResolve(targetVirtual, out var dstFull, out var err))
            return (false, null, new RpcError("path_denied", err ?? "Path denied"));

        if (File.Exists(dstFull) || Directory.Exists(dstFull))
            return (false, null, new RpcError("already_exists", "File already exists"));

        var cts = new CancellationTokenSource();
        _transfers[transferId] = cts;
        _ = Task.Run(() => RunUploadFromServerAsync(transferId, dstFull, cts.Token));
        return (true, new { accepted = true }, null);
    }

    private (bool, object?, RpcError?) HandleCancel(JsonElement p)
    {
        var transferId = p.TryGetProperty("transferId", out var te) ? te.GetString() ?? "" : "";
        if (_transfers.TryRemove(transferId, out var cts))
        {
            cts.Cancel();
            cts.Dispose();
        }
        return (true, new { cancelled = true }, null);
    }

    private async Task RunDownloadUploadToServerAsync(string transferId, string fullPath, int partSize, CancellationToken ct)
    {
        var cred = getCredential();
        if (cred is null) return;
        var baseUrl = cred.ServerUrl.TrimEnd('/');

        try
        {
            await using var fs = new FileStream(fullPath, FileMode.Open, FileAccess.Read, FileShare.Read, 65536, useAsync: true);
            var buffer = new byte[partSize];
            int partNumber = 1;
            while (true)
            {
                int read = await fs.ReadAsync(buffer, ct);
                if (read == 0 && partNumber > 1) break;

                using var req = new HttpRequestMessage(HttpMethod.Put, $"{baseUrl}/api/v1/agent/transfers/{transferId}/parts/{partNumber}");
                req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", cred.Credential);
                req.Content = new ByteArrayContent(buffer, 0, read);
                using var res = await http.SendAsync(req, ct);
                res.EnsureSuccessStatusCode();

                if (read == 0) break;
                partNumber++;
            }

            using var doneReq = new HttpRequestMessage(HttpMethod.Post, $"{baseUrl}/api/v1/agent/transfers/{transferId}/complete");
            doneReq.Headers.Authorization = new AuthenticationHeaderValue("Bearer", cred.Credential);
            doneReq.Content = JsonContent.Create(new { });
            using var doneRes = await http.SendAsync(doneReq, ct);
            doneRes.EnsureSuccessStatusCode();
        }
        catch (Exception ex) when (!ct.IsCancellationRequested)
        {
            await NotifyFailAsync(baseUrl, cred.Credential, transferId, ex.Message);
        }
        finally
        {
            if (_transfers.TryRemove(transferId, out var cts)) cts.Dispose();
        }
    }

    private async Task RunUploadFromServerAsync(string transferId, string dstFull, CancellationToken ct)
    {
        var cred = getCredential();
        if (cred is null) return;
        var baseUrl = cred.ServerUrl.TrimEnd('/');
        var tmpPath = dstFull + $".vanta-tmp-{transferId[..8]}";

        try
        {
            using var req = new HttpRequestMessage(HttpMethod.Get, $"{baseUrl}/api/v1/agent/transfers/{transferId}/content");
            req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", cred.Credential);
            using var res = await http.SendAsync(req, HttpCompletionOption.ResponseHeadersRead, ct);
            res.EnsureSuccessStatusCode();

            await using (var src = await res.Content.ReadAsStreamAsync(ct))
            await using (var dst = new FileStream(tmpPath, FileMode.CreateNew, FileAccess.Write, FileShare.None, 65536, useAsync: true))
            {
                await src.CopyToAsync(dst, ct);
            }

            File.Move(tmpPath, dstFull, overwrite: false);

            using var doneReq = new HttpRequestMessage(HttpMethod.Post, $"{baseUrl}/api/v1/agent/transfers/{transferId}/complete");
            doneReq.Headers.Authorization = new AuthenticationHeaderValue("Bearer", cred.Credential);
            doneReq.Content = JsonContent.Create(new { });
            using var doneRes = await http.SendAsync(doneReq, ct);
            doneRes.EnsureSuccessStatusCode();
        }
        catch (Exception ex) when (!ct.IsCancellationRequested)
        {
            if (File.Exists(tmpPath)) File.Delete(tmpPath);
            await NotifyFailAsync(baseUrl, cred.Credential, transferId, ex.Message);
        }
        finally
        {
            if (_transfers.TryRemove(transferId, out var cts)) cts.Dispose();
        }
    }

    private async Task NotifyFailAsync(string baseUrl, string credential, string transferId, string error)
    {
        try
        {
            using var req = new HttpRequestMessage(HttpMethod.Post, $"{baseUrl}/api/v1/agent/transfers/{transferId}/fail");
            req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", credential);
            req.Content = JsonContent.Create(new { error });
            await http.SendAsync(req);
        }
        catch
        {
            // Ignore secondary failure.
        }
    }
}
