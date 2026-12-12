using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Net.Http;
using System.Windows;
using System.Windows.Input;
using System.Windows.Media;
using Microsoft.Win32;
using Vanta.Agent.Core.Files;
using Vanta.Agent.Core.Network;
using Vanta.Agent.Core.Protocol;
using Vanta.Agent.Core.Sessions;
using Vanta.Agent.Core.Storage;
using Vanta.Agent.Core.SystemInfo;
using Vanta.Agent.RemoteDesktop;
using Forms = System.Windows.Forms;
using WpfColor = System.Windows.Media.Color;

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
        PowerManager.SetKeepAwake(false);
        _cts.Cancel();
        _banner?.Close();
        _rtcHost.Dispose();
        _connection.Dispose();
        _http.Dispose();
    }

    private void TitleBar_MouseLeftButtonDown(object sender, MouseButtonEventArgs e)
    {
        if (e.ChangedButton == MouseButton.Left) DragMove();
    }

    private void Minimize_Click(object sender, RoutedEventArgs e) => WindowState = WindowState.Minimized;

    private void CloseToTray_Click(object sender, RoutedEventArgs e) => Hide();

    private void TabStatus_Click(object sender, RoutedEventArgs e)
    {
        StatusTabPanel.Visibility = Visibility.Visible;
        SecurityTabPanel.Visibility = Visibility.Collapsed;
        TabStatusBtn.Background = new SolidColorBrush(WpfColor.FromRgb(0x1E, 0x1E, 0x2B));
        TabStatusBtn.Foreground = new SolidColorBrush(WpfColor.FromRgb(0xF4, 0xF4, 0xF6));
        TabSecurityBtn.Background = System.Windows.Media.Brushes.Transparent;
        TabSecurityBtn.Foreground = new SolidColorBrush(WpfColor.FromRgb(0x8B, 0x8B, 0x99));
    }

    private void TabSecurity_Click(object sender, RoutedEventArgs e)
    {
        StatusTabPanel.Visibility = Visibility.Collapsed;
        SecurityTabPanel.Visibility = Visibility.Visible;
        TabSecurityBtn.Background = new SolidColorBrush(WpfColor.FromRgb(0x1E, 0x1E, 0x2B));
        TabSecurityBtn.Foreground = new SolidColorBrush(WpfColor.FromRgb(0xF4, 0xF4, 0xF6));
        TabStatusBtn.Background = System.Windows.Media.Brushes.Transparent;
        TabStatusBtn.Foreground = new SolidColorBrush(WpfColor.FromRgb(0x8B, 0x8B, 0x99));
    }

    private void ToggleServer_Click(object sender, RoutedEventArgs e)
    {
        ServerUrlPanel.Visibility = ServerUrlPanel.Visibility == Visibility.Visible
            ? Visibility.Collapsed
            : Visibility.Visible;
    }

    private void OpenWebsite_Click(object sender, RoutedEventArgs e)
    {
        var url = ServerUrlBox.Text.Trim();
        if (!Uri.TryCreate(url, UriKind.Absolute, out _)) url = AgentSettings.DefaultServerUrl;
        try
        {
            Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
        }
        catch { }
    }

    private void LoadUiState()
    {
        ServerUrlBox.Text = _settings.ServerUrl;
        ServerSummaryText.Text = $"Сервер: {_settings.ServerUrl}";
        AllowDesktopCheck.IsChecked = _settings.AllowRemoteDesktop;
        AllowFilesCheck.IsChecked = _settings.AllowFiles;
        StartWithWindowsCheck.IsChecked = _settings.StartWithWindows;
        AllowUnattendedCheck.IsChecked = _settings.AllowUnattendedAccess;
        KeepAwakeCheck.IsChecked = _settings.KeepSystemAwake;
        PowerManager.SetKeepAwake(_settings.KeepSystemAwake);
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
            DeviceIdText.Text = $"ID: {cred.DeviceId}";
        }
        else
        {
            StatusLabel.Text = "Не привязан";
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

        if (!Uri.TryCreate(server, UriKind.Absolute, out _))
        {
            ShowPairingError("Укажите корректный адрес сервера (например, https://vanta.kazumaiq-music.workers.dev).");
            return;
        }
        if (string.IsNullOrWhiteSpace(code))
        {
            ShowPairingError("Введите 8-символьный код привязки из личного кабинета VANTA.");
            return;
        }

        PairButton.IsEnabled = false;
        PairButton.Content = "Привязка…";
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
            ServerSummaryText.Text = $"Сервер: {server}";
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
            PairButton.Content = "Привязать компьютер";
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
            "Отвязать этот компьютер от аккаунта VANTA? Локальный ключ устройства будет удалён.",
            "Подтвердите отвязку",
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
        _settings.AllowUnattendedAccess = AllowUnattendedCheck.IsChecked == true;
        _settings.KeepSystemAwake = KeepAwakeCheck.IsChecked == true;
        _settingsStore.Save(_settings);

        ApplyStartupRegistry(_settings.StartWithWindows);
        PowerManager.SetKeepAwake(_settings.KeepSystemAwake);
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
        catch { }
    }

    private void AddFolder_Click(object sender, RoutedEventArgs e)
    {
        using var dlg = new Forms.FolderBrowserDialog
        {
            Description = "Выберите папку для удалённого доступа",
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
                ConnectionStatus.Connected => "В сети",
                ConnectionStatus.Connecting => "Подключение…",
                ConnectionStatus.Reconnecting => "Переподключение…",
                ConnectionStatus.Revoked => "Отвязан",
                _ => _credStore.Load() is null ? "Не привязан" : "Не в сети",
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
            RamMetricText.Text = $"{usedGb:0.1}/{totalGb:0.0} ГБ";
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
                ? $"Удалённый экран активен · {session.RequestedByEmail}"
                : $"Доступ к файлам активен · {session.RequestedByEmail}";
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
