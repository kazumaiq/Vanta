using System.Windows;
using System.Windows.Threading;
using Vanta.Agent.Core.Protocol;

namespace Vanta.Agent.Desktop;

public partial class ConsentWindow : Window
{
    private readonly DateTimeOffset _expiresAt;
    private readonly DispatcherTimer _timer;

    public bool Accepted { get; private set; }

    public ConsentWindow(SessionRequestPayload request)
    {
        InitializeComponent();
        TitleText.Text = request.Kind == "desktop"
            ? "Remote Desktop Session"
            : "Remote File Access Session";
        RequesterText.Text = $"Requested by: {request.RequestedBy.Name} ({request.RequestedBy.Email})";
        IpText.Text = $"Source IP: {request.Ip ?? "Unknown"}";

        _expiresAt = DateTimeOffset.TryParse(request.ExpiresAt, out var exp)
            ? exp
            : DateTimeOffset.UtcNow.AddSeconds(60);

        _timer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(1) };
        _timer.Tick += (_, _) => UpdateCountdown();
        _timer.Start();
        UpdateCountdown();
    }

    private void UpdateCountdown()
    {
        var rem = _expiresAt - DateTimeOffset.UtcNow;
        if (rem <= TimeSpan.Zero)
        {
            _timer.Stop();
            Accepted = false;
            Close();
            return;
        }
        CountdownText.Text = $"Auto-denies in {(int)Math.Ceiling(rem.TotalSeconds)}s";
    }

    private void Allow_Click(object sender, RoutedEventArgs e)
    {
        _timer.Stop();
        Accepted = true;
        Close();
    }

    private void Deny_Click(object sender, RoutedEventArgs e)
    {
        _timer.Stop();
        Accepted = false;
        Close();
    }
}
