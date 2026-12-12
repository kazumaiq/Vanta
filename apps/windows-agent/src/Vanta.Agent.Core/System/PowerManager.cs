using System.Runtime.InteropServices;

namespace Vanta.Agent.Core.SystemInfo;

/// <summary>
/// Controls Windows execution state via official Win32 SetThreadExecutionState API.
/// Keeps the system & network awake when explicitly enabled by the owner while allowing the display to power down.
/// </summary>
public static class PowerManager
{
    private const uint ES_CONTINUOUS = 0x80000000;
    private const uint ES_SYSTEM_REQUIRED = 0x00000001;
    private const uint ES_DISPLAY_REQUIRED = 0x00000002;

    public static void SetKeepAwake(bool enable)
    {
        try
        {
            uint flags = enable ? (ES_CONTINUOUS | ES_SYSTEM_REQUIRED) : ES_CONTINUOUS;
            SetThreadExecutionState(flags);
        }
        catch { }
    }

    public static void WakeDisplay()
    {
        try
        {
            SetThreadExecutionState(ES_DISPLAY_REQUIRED | ES_SYSTEM_REQUIRED);
        }
        catch { }
    }

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern uint SetThreadExecutionState(uint esFlags);
}
