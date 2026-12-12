# VANTA Architecture

## High-Level Topology

```
Browser (iOS / Android / Desktop)
  │  HTTPS (REST /api/v1/*) + WSS (/ws/dashboard, /ws/signaling)
  ▼
Cloudflare Worker (@vanta/api) + Static Assets (@vanta/web)
  ├── Cloudflare D1 (users, auth_sessions, devices, device_credentials,
  │                  pairing_codes, device_sessions, device_metrics,
  │                  audit_logs, connection_events, file_transfers, rate_limits)
  ├── Cloudflare R2 (private bucket for chunked file transfers)
  └── Cloudflare Durable Objects (SQLite-backed, WebSocket Hibernation)
        ├── UserHub   (1 per userId — fans out live status/metrics to dashboards)
        └── DeviceHub (1 per deviceId — persistent agent WS, signaling relay, file RPCs)
              ▲
              │ Outbound WSS (/ws/agent) with revocable Bearer credential
Windows 10/11 PC (VANTA.exe — .NET 10 WPF in interactive user session)
  └── Direct WebRTC Peer-to-Peer Media (VP8 video + "input" DataChannel)
        └── STUN / external coturn TURN fallback
```

## Key Architectural Decisions

1. **Zero Permanently Running Backend Servers**: The entire control plane runs on Cloudflare Workers, Durable Objects, D1, and R2. Video frames never pass through D1 or Workers HTTP endpoints.
2. **Interactive User Session Only**: The Windows Agent runs as a normal per-user WPF application (never a Session 0 Windows Service), preventing hidden background capture and ensuring desktop capture and `SendInput` work natively in the logged-in user's desktop session.
3. **Explicit Consent Boundary**: Remote desktop and file access default to disabled in `AgentSettings`. Every incoming session prompts the local user via `ConsentWindow` and displays an always-on-top `ActiveSessionBanner` while active.
4. **Private R2 Chunked Transfers**: Large files are split into 8 MiB parts using R2 multipart uploads, accessed only via authenticated API routes or short-lived HMAC-SHA256 signed URLs (5-minute TTL).
