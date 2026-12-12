using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Vanta.Agent.Core.Protocol;

namespace Vanta.Agent.Core.Storage;

public sealed record StoredCredential(
    string ServerUrl,
    string DeviceId,
    string DeviceName,
    string AccountEmail,
    string Credential,
    DateTimeOffset IssuedAt
);

/// <summary>
/// Persists the revocable device credential encrypted with Windows DPAPI (CurrentUser scope).
/// Never writes plaintext secrets to disk or logs.
/// </summary>
public sealed class CredentialStore
{
    private static readonly byte[] Entropy = Encoding.UTF8.GetBytes("VANTA.Agent.Credential.v1");
    private readonly string _filePath;

    public CredentialStore(string dataDir)
    {
        Directory.CreateDirectory(dataDir);
        _filePath = Path.Combine(dataDir, "credential.dpapi");
    }

    public string FilePath => _filePath;

    public void Save(StoredCredential cred)
    {
        var json = JsonSerializer.SerializeToUtf8Bytes(cred, ProtocolConstants.JsonOptions);
        var protectedBytes = ProtectedData.Protect(json, Entropy, DataProtectionScope.CurrentUser);
        var tmp = _filePath + ".tmp";
        File.WriteAllBytes(tmp, protectedBytes);
        File.Move(tmp, _filePath, overwrite: true);
    }

    public StoredCredential? Load()
    {
        if (!File.Exists(_filePath)) return null;
        try
        {
            var protectedBytes = File.ReadAllBytes(_filePath);
            var json = ProtectedData.Unprotect(protectedBytes, Entropy, DataProtectionScope.CurrentUser);
            return JsonSerializer.Deserialize<StoredCredential>(json, ProtocolConstants.JsonOptions);
        }
        catch
        {
            return null;
        }
    }

    public void Clear()
    {
        if (File.Exists(_filePath))
        {
            File.Delete(_filePath);
        }
    }
}
