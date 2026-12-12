# VANTA Windows Agent Installation Guide

## System Requirements

- Windows 10 (64-bit) or Windows 11 (64-bit)
- No separate .NET runtime installation required (self-contained .NET 10 executable)
- No Administrator privileges required (per-user installation)

## Installing via MSI

1. Download `VANTA-Setup-1.0.0-x64.msi` and verify its SHA-256 checksum against `SHA256SUMS.txt`.
2. Double-click `VANTA-Setup-1.0.0-x64.msi` (or run silently: `msiexec /i VANTA-Setup-1.0.0-x64.msi /qn`).
   > **SmartScreen note for unsigned builds**: Until the release is signed with an Authenticode code-signing certificate, Windows SmartScreen may display an "Unknown publisher" warning. Verify the SHA-256 hash before proceeding.
3. VANTA installs to `%LOCALAPPDATA%\Programs\VANTA\VANTA.exe` and creates a **VANTA** shortcut in the Start Menu.

## Pairing Your Computer

1. Open the VANTA web dashboard, sign in, and click **Pair Device** to generate an 8-character single-use code (valid for 10 minutes).
2. Launch **VANTA** from the Start Menu.
3. Enter your VANTA Server URL and the 8-character pairing code, then click **Pair Device**.
4. Your PC immediately appears online in the dashboard with real CPU, RAM, and disk telemetry.

## Enabling Remote Desktop or File Access

Both features are **disabled by default**:
- Check **Allow Remote Desktop requests** and/or **Allow Remote File Manager requests** inside the VANTA desktop window.
- Click **Add Folder** to explicitly approve which directories can be accessed remotely.
- Every incoming session still displays a visible approval prompt with a 60-second countdown.

## Uninstalling

- Open **Windows Settings → Apps → Installed apps → VANTA → Uninstall**, or run:
  ```cmd
  msiexec /x VANTA-Setup-1.0.0-x64.msi /qn
  ```
- Uninstallation removes `VANTA.exe`, the Start Menu shortcut, and the optional `HKCU\...\Run\VANTA` autostart entry.
- Local settings and DPAPI credentials stored in `%LOCALAPPDATA%\VANTA` are preserved by default unless deleted manually (unpair first to revoke the server-side device credential).
