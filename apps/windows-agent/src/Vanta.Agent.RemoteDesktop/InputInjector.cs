using System.Runtime.InteropServices;

namespace Vanta.Agent.RemoteDesktop;

/// <summary>
/// Translates normalized remote input messages into Win32 SendInput events
/// inside the active user's interactive desktop session.
/// </summary>
public static class InputInjector
{
    private const uint INPUT_MOUSE = 0;
    private const uint INPUT_KEYBOARD = 1;

    private const uint MOUSEEVENTF_MOVE = 0x0001;
    private const uint MOUSEEVENTF_LEFTDOWN = 0x0002;
    private const uint MOUSEEVENTF_LEFTUP = 0x0004;
    private const uint MOUSEEVENTF_RIGHTDOWN = 0x0008;
    private const uint MOUSEEVENTF_RIGHTUP = 0x0010;
    private const uint MOUSEEVENTF_MIDDLEDOWN = 0x0020;
    private const uint MOUSEEVENTF_MIDDLEUP = 0x0040;
    private const uint MOUSEEVENTF_WHEEL = 0x0800;
    private const uint MOUSEEVENTF_ABSOLUTE = 0x8000;

    private const uint KEYEVENTF_KEYUP = 0x0002;
    private const uint KEYEVENTF_UNICODE = 0x0004;

    public static void MoveMouse(double normX, double normY)
    {
        SendMouse(MOUSEEVENTF_MOVE | MOUSEEVENTF_ABSOLUTE, normX, normY, 0);
    }

    public static void MouseButton(int button, bool down, double normX, double normY)
    {
        uint flag = (button, down) switch
        {
            (0, true) => MOUSEEVENTF_LEFTDOWN,
            (0, false) => MOUSEEVENTF_LEFTUP,
            (1, true) => MOUSEEVENTF_MIDDLEDOWN,
            (1, false) => MOUSEEVENTF_MIDDLEUP,
            (2, true) => MOUSEEVENTF_RIGHTDOWN,
            (2, false) => MOUSEEVENTF_RIGHTUP,
            _ => 0,
        };
        if (flag != 0)
        {
            SendMouse(MOUSEEVENTF_MOVE | MOUSEEVENTF_ABSOLUTE | flag, normX, normY, 0);
        }
    }

    public static void MouseWheel(int deltaY)
    {
        int wheel = Math.Clamp(-deltaY, -1200, 1200);
        SendMouse(MOUSEEVENTF_WHEEL, 0, 0, unchecked((uint)wheel));
    }

    public static void KeyEvent(string code, bool down)
    {
        ushort vk = MapCodeToVk(code);
        if (vk == 0) return;

        var input = new INPUT
        {
            type = INPUT_KEYBOARD,
            U = new InputUnion
            {
                ki = new KEYBDINPUT
                {
                    wVk = vk,
                    dwFlags = down ? 0u : KEYEVENTF_KEYUP,
                }
            }
        };
        SendInput(1, [input], Marshal.SizeOf<INPUT>());
    }

    public static void TypeUnicodeText(string text)
    {
        if (string.IsNullOrEmpty(text)) return;
        var inputs = new List<INPUT>(text.Length * 2);
        foreach (char ch in text)
        {
            inputs.Add(new INPUT
            {
                type = INPUT_KEYBOARD,
                U = new InputUnion { ki = new KEYBDINPUT { wScan = ch, dwFlags = KEYEVENTF_UNICODE } }
            });
            inputs.Add(new INPUT
            {
                type = INPUT_KEYBOARD,
                U = new InputUnion { ki = new KEYBDINPUT { wScan = ch, dwFlags = KEYEVENTF_UNICODE | KEYEVENTF_KEYUP } }
            });
        }
        SendInput((uint)inputs.Count, inputs.ToArray(), Marshal.SizeOf<INPUT>());
    }

    private static void SendMouse(uint flags, double normX, double normY, uint mouseData)
    {
        int x = (int)Math.Round(Math.Clamp(normX, 0.0, 1.0) * 65535.0);
        int y = (int)Math.Round(Math.Clamp(normY, 0.0, 1.0) * 65535.0);
        var input = new INPUT
        {
            type = INPUT_MOUSE,
            U = new InputUnion
            {
                mi = new MOUSEINPUT { dx = x, dy = y, mouseData = mouseData, dwFlags = flags }
            }
        };
        SendInput(1, [input], Marshal.SizeOf<INPUT>());
    }

    private static ushort MapCodeToVk(string code) => code switch
    {
        "Backspace" => 0x08,
        "Tab" => 0x09,
        "Enter" => 0x0D,
        "ShiftLeft" or "ShiftRight" => 0x10,
        "ControlLeft" or "ControlRight" => 0x11,
        "AltLeft" or "AltRight" => 0x12,
        "Escape" => 0x1B,
        "Space" => 0x20,
        "PageUp" => 0x21,
        "PageDown" => 0x22,
        "End" => 0x23,
        "Home" => 0x24,
        "ArrowLeft" => 0x25,
        "ArrowUp" => 0x26,
        "ArrowRight" => 0x27,
        "ArrowDown" => 0x28,
        "Delete" => 0x2E,
        "MetaLeft" or "MetaRight" => 0x5B,
        _ when code.Length == 4 && code.StartsWith("Key") => (ushort)char.ToUpperInvariant(code[3]),
        _ when code.Length == 6 && code.StartsWith("Digit") => (ushort)code[5],
        _ when code.StartsWith("F") && int.TryParse(code[1..], out var fn) && fn is >= 1 and <= 12 => (ushort)(0x6F + fn),
        _ => 0,
    };

    [StructLayout(LayoutKind.Sequential)]
    private struct INPUT
    {
        public uint type;
        public InputUnion U;
    }

    [StructLayout(LayoutKind.Explicit)]
    private struct InputUnion
    {
        [FieldOffset(0)] public MOUSEINPUT mi;
        [FieldOffset(0)] public KEYBDINPUT ki;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct MOUSEINPUT
    {
        public int dx;
        public int dy;
        public uint mouseData;
        public uint dwFlags;
        public uint time;
        public IntPtr dwExtraInfo;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct KEYBDINPUT
    {
        public ushort wVk;
        public ushort wScan;
        public uint dwFlags;
        public uint time;
        public IntPtr dwExtraInfo;
    }

    [DllImport("user32.dll", SetLastError = true)]
    private static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);
}
