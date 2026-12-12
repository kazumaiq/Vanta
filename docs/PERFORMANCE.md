# VANTA Performance Measurements

All measurements below were collected on the local Windows 11 development machine against the local Cloudflare Workers + Vite runtime (`http://127.0.0.1:5173`). No target is claimed without actual measurement.

## Web Bundle Sizes (Production Build)

| Artifact | Raw Size | Gzip Size |
|---|---|---|
| Cloudflare Worker bundle (`index.js`) | 370.90 kB | 84.63 kB |
| Global CSS (`index.css`) | 36.26 kB | 7.21 kB |
| React + Router vendor chunk | 245.81 kB | 78.45 kB |
| UI + Motion + Lucide vendor chunk | 142.02 kB | 49.87 kB |
| TanStack Query + Virtual vendor chunk | 89.21 kB | 25.78 kB |
| Code-split page chunks (11 pages) | 2.24 kB – 22.32 kB each | 1.06 kB – 8.56 kB each |

## Browser Load Performance (Playwright + Chrome)

| Viewport | Landing Load | DOMContentLoaded | Dashboard Load | Horizontal Overflow |
|---|---|---|---|---|
| Desktop (`1280×800`) | 247 ms | 238 ms | 988 ms | None (`false`) |
| Mobile iPhone 14 (`390×844`) | 234 ms | 226 ms | 985 ms | None (`false`) |

## Local API Latency (`tests/performance/api-latency.mjs`)

| Endpoint | Samples | p50 | p95 | Max |
|---|---|---|---|---|
| `GET /api/v1/health` | 40 | 11.32 ms | 13.14 ms | 41.91 ms |
| `GET /api/v1/devices` (authenticated + D1) | 30 | 12.69 ms | 17.42 ms | 18.41 ms |

## Windows Agent Footprint

| Deliverable | Disk Size | Startup Working Set (5s) | Total CPU Time (first 5s) |
|---|---|---|---|
| `VANTA.exe` (self-contained .NET 10 WPF + ReadyToRun + WebRTC/libvpx) | 86.36 MiB | 252.82 MiB | 1.547 s (includes WPF & R2R init) |
| `vanta-agent.exe` (self-contained .NET 10 CLI) | 35.93 MiB | — | — |
| `VANTA-Setup-1.0.0-x64.msi` (WiX v5 embedded CAB) | 79.59 MiB | — | — |

## Not Yet Externally Measured

- Real-world WAN WebRTC remote desktop RTT, FPS, frame delivery time, packet loss, and jitter across two separate physical networks (requires a live deployed Cloudflare Worker + coturn TURN server and two hosts).
- Edge Worker cold-start and global p95 latency on Cloudflare's production network (requires Cloudflare authentication and deployment).
