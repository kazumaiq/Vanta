using System.Text.Json;
using Vanta.Agent.Core.Protocol;

namespace Vanta.Agent.Core.Storage;

public sealed record ApprovedFolder(string Id, string Name, string Path);

public sealed class AgentSettings
{
    public const string DefaultServerUrl = "https://vanta.kazumaiq-music.workers.dev";

    public string ServerUrl { get; set; } = DefaultServerUrl;

    /// <summary>Defaults to false. Must only be toggled by the computer owner in the UI.</summary>
    public bool AllowRemoteDesktop { get; set; }

    /// <summary>Defaults to false. Must only be toggled by the computer owner in the UI.</summary>
    public bool AllowFiles { get; set; }

    public List<ApprovedFolder> ApprovedFolders { get; set; } = [];

    /// <summary>Visible opt-in only via HKCU Run key.</summary>
    public bool StartWithWindows { get; set; }

    /// <summary>When explicitly enabled by the owner, auto-accepts their own incoming sessions while still showing the active-session banner.</summary>
    public bool AllowUnattendedAccess { get; set; }

    /// <summary>When explicitly enabled by the owner, prevents Windows from entering sleep (display can still dim/turn off).</summary>
    public bool KeepSystemAwake { get; set; }

    public Capabilities ToCapabilities() => new(AllowRemoteDesktop, AllowFiles, AllowUnattendedAccess);
}

public sealed class SettingsStore
{
    private readonly string _filePath;

    public SettingsStore(string dataDir)
    {
        Directory.CreateDirectory(dataDir);
        _filePath = Path.Combine(dataDir, "settings.json");
    }

    public static string DefaultDataDir() =>
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "VANTA");

    public AgentSettings Load()
    {
        if (!File.Exists(_filePath)) return new AgentSettings();
        try
        {
            var json = File.ReadAllText(_filePath);
            var loaded = JsonSerializer.Deserialize<AgentSettings>(json, ProtocolConstants.JsonOptions) ?? new AgentSettings();
            if (string.IsNullOrWhiteSpace(loaded.ServerUrl) ||
                loaded.ServerUrl.Contains("vanta.example.com", StringComparison.OrdinalIgnoreCase))
            {
                loaded.ServerUrl = AgentSettings.DefaultServerUrl;
            }
            return loaded;
        }
        catch
        {
            return new AgentSettings();
        }
    }

    public void Save(AgentSettings settings)
    {
        var opts = new JsonSerializerOptions(ProtocolConstants.JsonOptions) { WriteIndented = true };
        var json = JsonSerializer.Serialize(settings, opts);
        var tmp = _filePath + ".tmp";
        File.WriteAllText(tmp, json);
        File.Move(tmp, _filePath, overwrite: true);
    }
}
