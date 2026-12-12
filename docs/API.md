# VANTA API Reference (v1)

The machine-readable OpenAPI 3.1.0 specification is generated at [`docs/openapi.json`](openapi.json) and served live at `GET /api/v1/openapi.json`.

## Authentication

- **Browser clients**: HttpOnly, `SameSite=Lax`, `Secure` (on HTTPS) cookie `vanta_session`. Only the SHA-256 hash of the session token is stored in D1 (`auth_sessions`). State-changing requests validate the `Origin` header for CSRF protection.
- **Windows Agent**: `Authorization: Bearer vnt_<32-hex-id>_<secret>`. Only the SHA-256 hash of `<secret>` is stored in `device_credentials`. Credentials are revocable and rotatable.

## Endpoints

### Auth & Account
- `POST /api/v1/auth/register` — Create account (PBKDF2-SHA256, 100,000 iterations)
- `POST /api/v1/auth/login` — Authenticate (10-attempt lockout for 15 minutes)
- `POST /api/v1/auth/logout` — Revoke current browser session
- `GET /api/v1/auth/me` — Current user profile
- `PATCH /api/v1/account` — Update display name
- `POST /api/v1/account/password` — Change password (revokes all other sessions)
- `DELETE /api/v1/account` — Delete account and revoke all paired devices
- `GET /api/v1/security/sessions` — List active browser sessions
- `DELETE /api/v1/security/sessions/:id` — Revoke a specific session
- `GET /api/v1/security/audit` — Security audit log

### Devices & Telemetry
- `GET /api/v1/devices` — List owned devices with latest telemetry
- `GET /api/v1/devices/:id` — Device details
- `PATCH /api/v1/devices/:id` — Rename device
- `DELETE /api/v1/devices/:id` — Unpair device and push `device.revoked` to live agent
- `POST /api/v1/devices/pair` — Generate single-use 8-character pairing code (10 min TTL)
- `POST /api/v1/devices/pair/complete` — Agent completes pairing and receives revocable credential
- `GET /api/v1/devices/:id/metrics?range=1h|6h|24h|7d` — Bucketed historical metrics
- `GET /api/v1/devices/:id/history` — Device connection & session history
- `GET /api/v1/history` — Account-wide connection history

### Sessions & Files
- `POST /api/v1/sessions` — Request consent-gated `desktop` or `files` session (returns ICE servers)
- `GET /api/v1/sessions/:id` — Check session status
- `DELETE /api/v1/sessions/:id` — End/cancel session
- `POST /api/v1/files/list` — List approved roots or directory entries
- `POST /api/v1/files/mkdir` — Create directory inside approved root
- `POST /api/v1/files/rename` — Rename file or directory
- `POST /api/v1/files/delete` — Delete file or directory
- `POST /api/v1/files/download` — Initiate chunked download from Windows Agent to private R2
- `POST /api/v1/files/upload` — Initiate chunked upload from browser to private R2 → Windows Agent

### WebSockets
- `GET /ws/agent` — Persistent agent control & telemetry socket (`DeviceHub`)
- `GET /ws/dashboard` — Real-time dashboard event fan-out (`UserHub`)
- `GET /ws/signaling?sessionId=<uuid>` — WebRTC SDP/ICE relay (`DeviceHub`)
