# VANTA

**REMOTE ACCESS. WITHOUT LIMITS.**

VANTA is a free, Cloudflare-native remote access and device management platform for Windows 10 and 11 computers. Pair your personal Windows PCs to your account and monitor real hardware telemetry, browse approved folders, or launch consent-gated WebRTC remote desktop sessions from iPhone, Android, and desktop browsers.

## Architecture Overview

- **Web App (`apps/web`)**: React 19, TypeScript, Vite 8, Tailwind CSS v4, TanStack Query, TanStack Virtual, Zustand, Motion. Unified full-stack build with `@cloudflare/vite-plugin`.
- **Control Plane (`workers/api`, `workers/realtime`)**: Cloudflare Workers + Hono + Durable Objects (`DeviceHub`, `UserHub`) with WebSocket Hibernation, D1 relational database, and private R2 storage for chunked file transfers.
- **Windows Agent (`apps/windows-agent`)**: C# / .NET 10 LTS WPF desktop application (`VANTA.exe`) + headless CLI (`vanta-agent.exe`). Uses Win32 APIs for real telemetry, DPAPI for credential storage, strict `PathGuard` for approved folders, and SIPSorcery WebRTC + VP8 for remote desktop.
- **Windows Installer (`apps/windows-installer`)**: WiX Toolset v5 per-user MSI (`VANTA-Setup-1.0.0-x64.msi`) with Start Menu shortcut, icon, version metadata, and clean uninstall.

## Quick Start (Local Development)

Prerequisites: Node.js ≥ 22.19 (tested on Node 24 LTS) and .NET 10 LTS SDK (for Windows Agent).

```bash
npm install
npm run db:migrate:local
npm run dev
```

Open `http://127.0.0.1:5173`.

## Scripts

| Command | Description |
|---|---|
| `npm run dev` | Apply local D1 migrations and start Vite + Cloudflare Worker dev server |
| `npm run build` | Typecheck and build production SPA + Cloudflare Worker bundle |
| `npm run test` | Run unit, React component, and Cloudflare Workers (Miniflare + D1 + DO) tests |
| `npm run test:e2e` | Run Playwright E2E tests (including real Windows Agent pairing & heartbeats) |
| `npm run test:perf` | Run dashboard load, mobile rendering, and API latency benchmarks |
| `npm run lint` | Run ESLint across the monorepo |
| `npm run typecheck` | Run strict TypeScript checks across all workspaces |
| `npm run windows:build` | Build the .NET 10 Windows Agent solution |
| `npm run windows:test` | Run xUnit tests for the Windows Agent |
| `npm run windows:release` | Publish self-contained `VANTA.exe`, `vanta-agent.exe`, and build the MSI |
| `npm run openapi` | Regenerate `docs/openapi.json` |

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [API Reference](docs/API.md) & [OpenAPI 3.1](docs/openapi.json)
- [Wire Protocol](docs/PROTOCOL.md)
- [Security Model](docs/SECURITY.md)
- [Cloudflare & TURN Deployment](docs/DEPLOYMENT.md)
- [Windows Installation Guide](docs/INSTALLATION.md)
- [Performance Measurements](docs/PERFORMANCE.md)
- [Troubleshooting](docs/TROUBLESHOOTING.md)
- [Final Implementation Report](FINAL-REPORT.md)

## License

MIT — see [LICENSE](LICENSE).
