using System.Windows;

namespace Vanta.Agent.Desktop;

public partial class ActiveSessionBanner : Window
{
    public event Action? EndRequested;

    public ActiveSessionBanner(string label)
    {
        InitializeComponent();
        SessionText.Text = label;
        Left = (SystemParameters.PrimaryScreenWidth - Width) / 2.0;
        Top = 12;
    }

    private void EndSession_Click(object sender, RoutedEventArgs e)
    {
        EndRequested?.Invoke();
    }
}
