using System.ComponentModel;
using System.IO;
using System.Net.Http;
using System.Windows;
using System.Windows.Media;
using WpfColor = System.Windows.Media.Color;
using Microsoft.Win32;
using Vanta.Agent.Core.Files;
using Vanta.Agent.Core.Network;
using Vanta.Agent.Core.Protocol;
using Vanta.Agent.Core.Sessions;
using Vanta.Agent.Core.Storage;
using Vanta.Agent.Core.SystemInfo;
using Vanta.Agent.RemoteDesktop;
using Forms = System.Windows.Forms;

namespace Vanta.Agent.Desktop;

public partial class MainWindow : Window, IConsentPrompt
{
    private const string RunKeyPath = @"Software\Microsoft\Windows\CurrentVersion\Run";
    private const string RunValueName = "VANTA";

    private readonly string _dataDir = SettingsStore.DefaultDataDir();
    private readonly CredentialStore _credStore;
    private readonly SettingsStore _settingsStore;
    private readonly SystemMetricsCollector _collector = new();
    private readonly SessionManager _sessions = new();
    private readonly HttpClient _http = new();
    private readonly WebRtcDesktopHost _rtcHost;
    private readonly FileService _fileService;
    private readonly AgentConnection _connection;
    private readonly CancellationTokenSource _cts = new();

    private AgentSettings _settings;
    private ActiveSessionBanner? _banner;
    private bool _loadingUi = true;
    private bool _shuttingDown;

    public MainWindow()
    {
        InitializeComponent();

        _credStore = new CredentialStore(_dataDir);
        _settingsStore = new SettingsStore(_dataDir);
        _settings = _settingsStore.Load();

        _rtcHost = new WebRtcDesktopHost(_sessions);
        _fileService = new FileService(() => _settings, _sessions, _http, () => _credStore.Load());
        _connection = new AgentConnection(
            _credStore,
            () => _settings,
            _collector,
            _sessions,
            _fileService,
            this,
            _rtcHost);

        _connection.StatusChanged += OnConnectionStatusChanged;
        _connection.HeartbeatSent += OnHeartbeatSent;
        _connection.Revoked += OnDeviceRevoked;
        _sessions.SessionStarted += OnSessionStarted;
        _sessions.SessionEnded += OnSessionEnded;

        LoadUiState();
        _loadingUi = false;

        _ = Task.Run(() => _connection.RunAsync(_cts.Token));
    }

    protected override void OnClosing(CancelEventArgs e)
    {
        if (!_shuttingDown)
        {
            e.Cancel = true;
            Hide();
            return;
        }
        base.OnClosing(e);
    }

    public void ShutdownAgent()
    {
        _shuttingDown = true;
        _cts.Cancel();
        _banner?.Close();
        _rtcHost.Dispose();
        _connection.Dispose();
        _http.Dispose();
    }

    private void LoadUiState()
    {
        ServerUrlBox.Text = _settings.ServerUrl;
        AllowDesktopCheck.IsChecked = _settings.AllowRemoteDesktop;
        AllowFilesCheck.IsChecked = _settings.AllowFiles;
        StartWithWindowsCheck.IsChecked = _settings.StartWithWindows;
        RefreshFoldersList();
        RefreshPairingPanels();
    }

    private void RefreshPairingPanels()
    {
        var cred = _credStore.Load();
        bool paired = cred is not null;
        PairingPanel.Visibility = paired ? Visibility.Collapsed : Visibility.Visible;
        ConnectedPanel.Visibility = paired ? Visibility.Visible : Visibility.Collapsed;

        if (cred is not null)
        {
            DeviceNameText.Text = cred.DeviceName;
            AccountEmailText.Text = $"{cred.AccountEmail} · {cred.ServerUrl}";
            DeviceIdText.Text = $"Device ID: {cred.DeviceId}";
        }
        else
        {
            StatusLabel.Text = "Not paired";
            StatusDot.Fill = new SolidColorBrush(WpfColor.FromRgb(0x71, 0x71, 0x7A));
        }
    }

    private void RefreshFoldersList()
    {
        FoldersList.Items.Clear();
        foreach (var f in _settings.ApprovedFolders)
        {
            FoldersList.Items.Add($"{f.Name}  —  {f.Path}");
        }
    }

    private async void PairButton_Click(object sender, RoutedEventArgs e)
    {
        PairingErrorText.Visibility = Visibility.Collapsed;
        var server = ServerUrlBox.Text.Trim().TrimEnd('/');
        var code = PairingCodeBox.Text.Trim();

        if (!Uri.TryCreate(server, UriKind.Absolute, out _) || string.IsNullOrWhiteSpace(code))
        {
            ShowPairingError("Enter a valid server URL and 8-character pairing code.");
            return;
        }

        PairButton.IsEnabled = false;
        try
        {
            var client = new PairingClient(_http);
            var res = await client.CompletePairingAsync(server, code, _collector.GetDeviceInfo());

            _credStore.Save(new StoredCredential(
                server,
                res.DeviceId,
                res.DeviceName,
                res.Account.Email,
                res.Credential,
                DateTimeOffset.UtcNow));

            _settings.ServerUrl = server;
            _settingsStore.Save(_settings);
            PairingCodeBox.Text = "";
            RefreshPairingPanels();
        }
        catch (Exception ex)
        {
            ShowPairingError(ex.Message);
        }
        finally
        {
            PairButton.IsEnabled = true;
        }
    }

    private void ShowPairingError(string message)
    {
        PairingErrorText.Text = message;
        PairingErrorText.Visibility = Visibility.Visible;
    }

    private async void UnpairButton_Click(object sender, RoutedEventArgs e)
    {
        var confirm = System.Windows.MessageBox.Show(
            "Unpair this Windows PC from your VANTA account? Its local credential will be deleted.",
            "Confirm Unpair",
            MessageBoxButton.YesNo,
            MessageBoxImage.Warning);

        if (confirm != MessageBoxResult.Yes) return;

        var cred = _credStore.Load();
        if (cred is not null)
        {
            var client = new PairingClient(_http);
            try { await client.UnpairAsync(cred.ServerUrl, cred.Credential); } catch { }
            _credStore.Clear();
        }
        RefreshPairingPanels();
    }

    private async void SettingsChanged(object sender, RoutedEventArgs e)
    {
        if (_loadingUi) return;

        _settings.AllowRemoteDesktop = AllowDesktopCheck.IsChecked == true;
        _settings.AllowFiles = AllowFilesCheck.IsChecked == true;
        _settings.StartWithWindows = StartWithWindowsCheck.IsChecked == true;
        _settingsStore.Save(_settings);

        ApplyStartupRegistry(_settings.StartWithWindows);
        await _connection.PushCapabilitiesAsync(_settings.ToCapabilities());
    }

    private static void ApplyStartupRegistry(bool enable)
    {
        try
        {
            using var key = Registry.CurrentUser.OpenSubKey(RunKeyPath, writable: true);
            if (key is null) return;
            if (enable)
            {
                var exe = Environment.ProcessPath;
                if (!string.IsNullOrEmpty(exe)) key.SetValue(RunValueName, $"\"{exe}\"");
            }
            else
            {
                key.DeleteValue(RunValueName, throwOnMissingValue: false);
            }
        }
        catch
        {
            // Ignore registry permission errors.
        }
    }

    private void AddFolder_Click(object sender, RoutedEventArgs e)
    {
        using var dlg = new Forms.FolderBrowserDialog
        {
            Description = "Select a folder to allow remote access to",
            UseDescriptionForTitle = true,
        };
        if (dlg.ShowDialog() != Forms.DialogResult.OK || string.IsNullOrWhiteSpace(dlg.SelectedPath))
            return;

        var path = dlg.SelectedPath;
        if (_settings.ApprovedFolders.Any(f => string.Equals(f.Path, path, StringComparison.OrdinalIgnoreCase)))
            return;

        var id = Guid.NewGuid().ToString("N")[..8];
        var name = Path.GetFileName(path.TrimEnd('\\')) is { Length: > 0 } n ? n : path;
        _settings.ApprovedFolders.Add(new ApprovedFolder(id, name, path));
        _settingsStore.Save(_settings);
        RefreshFoldersList();
    }

    private void RemoveFolder_Click(object sender, RoutedEventArgs e)
    {
        var idx = FoldersList.SelectedIndex;
        if (idx < 0 || idx >= _settings.ApprovedFolders.Count) return;
        _settings.ApprovedFolders.RemoveAt(idx);
        _settingsStore.Save(_settings);
        RefreshFoldersList();
    }

    private void OnConnectionStatusChanged(ConnectionStatus status)
    {
        Dispatcher.Invoke(() =>
        {
            StatusLabel.Text = status switch
            {
                ConnectionStatus.Connected => "Connected",
                ConnectionStatus.Connecting => "Connecting…",
                ConnectionStatus.Reconnecting => "Reconnecting…",
                ConnectionStatus.Revoked => "Unpaired",
                _ => _credStore.Load() is null ? "Not paired" : "Disconnected",
            };
            StatusDot.Fill = status switch
            {
                ConnectionStatus.Connected => new SolidColorBrush(WpfColor.FromRgb(0x22, 0xC5, 0x5E)),
                ConnectionStatus.Connecting or ConnectionStatus.Reconnecting => new SolidColorBrush(WpfColor.FromRgb(0xF5, 0x9E, 0x0B)),
                _ => new SolidColorBrush(WpfColor.FromRgb(0x71, 0x71, 0x7A)),
            };
        });
    }

    private void OnHeartbeatSent(SystemMetrics m)
    {
        Dispatcher.Invoke(() =>
        {
            CpuMetricText.Text = $"{m.CpuPercent:0.0}%";
            var usedGb = m.MemoryUsedBytes / (1024.0 * 1024.0 * 1024.0);
            var totalGb = m.MemoryTotalBytes / (1024.0 * 1024.0 * 1024.0);
            RamMetricText.Text = $"{usedGb:0.1} / {totalGb:0.0} GB";
            HeartbeatText.Text = DateTime.Now.ToString("HH:mm:ss");
        });
    }

    private void OnDeviceRevoked(string reason)
    {
        Dispatcher.Invoke(RefreshPairingPanels);
    }

    public Task<ConsentDecision> RequestConsentAsync(SessionRequestPayload request, CancellationToken ct)
    {
        var tcs = new TaskCompletionSource<ConsentDecision>();
        Dispatcher.Invoke(() =>
        {
            var win = new ConsentWindow(request);
            using var reg = ct.Register(() => Dispatcher.Invoke(() => { if (win.IsVisible) win.Close(); }));
            win.ShowDialog();
            tcs.TrySetResult(new ConsentDecision(win.Accepted, win.Accepted ? null : "denied_by_owner"));
        });
        return tcs.Task;
    }

    private void OnSessionStarted(ActiveSession session)
    {
        Dispatcher.Invoke(() =>
        {
            _banner?.Close();
            var label = session.Kind == "desktop"
                ? $"Remote Desktop active · {session.RequestedByEmail}"
                : $"File Access active · {session.RequestedByEmail}";
            _banner = new ActiveSessionBanner(label);
            _banner.EndRequested += () => _ = _connection.EndSessionFromUserAsync(session.SessionId);
            _banner.Show();
        });
    }

    private void OnSessionEnded(string sessionId, string reason)
    {
        Dispatcher.Invoke(() =>
        {
            if (_sessions.ActiveSessions.Count == 0)
            {
                _banner?.Close();
                _banner = null;
            }
        });
    }
}
