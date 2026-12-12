# VANTA Windows Agent (.NET 10)

## Projects

- `src/Vanta.Agent.Core` — Wire protocol, real Win32 system telemetry (`GetSystemTimes`, `GlobalMemoryStatusEx`, `DriveInfo`, `NetworkInterface`), DPAPI credential store, `PathGuard`, `FileService`, `SessionManager`, `PairingClient`, `AgentConnection` (WebSocket + backoff + network change recovery).
- `src/Vanta.Agent.RemoteDesktop` — SIPSorcery WebRTC answerer, GDI interactive desktop capture, libvpx VP8 software encoding (`SIPSorceryMedia.Encoders`), `SendInput` mouse/keyboard/unicode injection.
- `src/Vanta.Agent.Desktop` — Dark WPF desktop UI (`VANTA.exe`) with tray icon, single-instance mutex, pairing UI, live telemetry, settings, `ConsentWindow`, and `ActiveSessionBanner`.
- `src/Vanta.Agent.Cli` — Headless CLI (`vanta-agent.exe`) for scripted pairing, telemetry, and E2E testing (remote desktop & files are always denied in CLI mode because there is no interactive consent UI).
- `tests/Vanta.Agent.Tests` — xUnit automated test suite.

## Build & Test

```bash
dotnet build apps/windows-agent/Vanta.Agent.slnx -c Release
dotnet test apps/windows-agent/Vanta.Agent.slnx -c Release --no-build
node scripts/windows-release.mjs
```

## Known Limitations

- **Software VP8 encoding**: `Vanta.Agent.RemoteDesktop` currently uses libvpx software VP8 encoding via `SIPSorceryMedia.Encoders` and GDI `CopyFromScreen`. Hardware encoding (NVENC/AMF/QuickSync) and DXGI Desktop Duplication are not yet implemented.
- **No UAC elevation**: Because the agent intentionally runs in the user's interactive session (never Session 0), it cannot interact with elevated UAC Secure Desktop prompts.
