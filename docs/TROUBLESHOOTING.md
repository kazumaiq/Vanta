# VANTA Troubleshooting

## Device shows Offline after pairing
- Verify the VANTA Windows Agent is running in the system tray.
- Confirm outbound HTTPS/WSS (port 443, or your local dev port) is not blocked by a firewall or proxy.
- If the device was unpaired from the web dashboard, the agent automatically wipes its revoked credential on `401` and returns to the pairing screen.

## Remote Desktop fails to connect behind strict corporate NAT
- Direct WebRTC peer-to-peer requires UDP connectivity via STUN.
- Configure an external coturn TURN relay (`TURN_URLS` + `TURN_SHARED_SECRET`) as documented in `docs/DEPLOYMENT.md` so WebRTC automatically falls back to TCP/TLS 5349 relay.

## Remote Desktop or File Access returns 409 (`capability_disabled`)
- Both capabilities default to off on the Windows Agent for security. Open the VANTA desktop window on the Windows PC and check the corresponding permission box.

## Local D1 database errors during development
- Run `npm run db:migrate:local` to ensure all migrations in `database/migrations/` are applied to `.wrangler/state`.

## PowerShell execution policy blocks `.ps1` scripts on Windows
- All VANTA build and release scripts are written in Node.js (`.mjs` / `.ts`) and invoked via `npm` or `node`, avoiding PowerShell script execution policy issues.
