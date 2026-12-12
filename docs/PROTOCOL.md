# VANTA Agent Protocol (v1)

This document is the normative contract between the VANTA control plane
(Cloudflare Workers) and the VANTA Windows Agent. The TypeScript source of truth
is [`packages/protocol/src/index.ts`](../packages/protocol/src/index.ts).

All traffic is HTTPS / WSS in production. Local development uses
`http://127.0.0.1:<port>` and `ws://`.

## 1. Device credential

After pairing the agent receives a **device credential**:

```
vnt_<credentialId: 32 hex chars>_<secret: 43 base64url chars>
```

* Only the SHA-256 hash of the secret is stored server-side.
* The agent stores the credential encrypted with **DPAPI (CurrentUser scope)**
  and never writes it to logs.
* It is sent as `Authorization: Bearer <credential>` on every agent request,
  including the WebSocket upgrade.
* A `401` on any agent request means the credential was revoked: the agent must
  wipe its local credential and return to the *unpaired* state.

## 2. HTTP endpoints used by the agent

| Method | Path | Auth | Body / Response |
|---|---|---|---|
| POST | `/api/v1/devices/pair/complete` | none (pairing code) | `{ code, device: DeviceInfo }` → `201 { deviceId, deviceName, credential, account: { email } }` |
| POST | `/api/v1/agent/credentials/rotate` | Bearer | → `200 { credential }` (old credential immediately revoked) |
| POST | `/api/v1/agent/unpair` | Bearer | → `204` (device and credentials deleted server-side) |
| GET  | `/ws/agent` | Bearer | WebSocket upgrade |
| PUT  | `/api/v1/agent/transfers/{transferId}/parts/{partNumber}` | Bearer | raw bytes (≤ 8 MiB, partNumber starts at 1) → `200 { partNumber, received }` |
| POST | `/api/v1/agent/transfers/{transferId}/complete` | Bearer | `{ }` → `200 { status }` |
| POST | `/api/v1/agent/transfers/{transferId}/fail` | Bearer | `{ error: string }` → `200` |
| GET  | `/api/v1/agent/transfers/{transferId}/content` | Bearer | raw bytes, supports `Range: bytes=N-` for resume |

Pairing code format: 8 characters from the alphabet `23456789ABCDEFGHJKMNPQRSTVWXYZ`,
displayed as `XXXX-XXXX`. The agent must strip spaces/dashes and uppercase the
input before sending. Errors:

* `400 { error: { code: "invalid_code" } }` – unknown, used or expired code
* `429 { error: { code: "rate_limited" } }` – too many attempts (honour `Retry-After`)

`DeviceInfo`:

```json
{
  "hostname": "DESKTOP-01", "osName": "Windows 11 Pro", "osVersion": "10.0.26100",
  "osBuild": "26100", "architecture": "X64", "cpuModel": "AMD Ryzen 7 7840U",
  "cpuCores": 8, "cpuLogicalProcessors": 16, "memoryTotalBytes": 34359738368,
  "disks": [{ "name": "C:", "label": "OS", "totalBytes": 1, "freeBytes": 1 }],
  "agentVersion": "1.0.0"
}
```

## 3. WebSocket `/ws/agent`

JSON text frames: `{ "t": type, "id"?: string, "d"?: payload }`.
Max frame: 256 KiB. The agent may also send the literal text `ping`; the
server auto-responds `pong` without waking the Durable Object.

### Agent → server

| t | d | Notes |
|---|---|---|
| `hello` | `{ protocol: 1, device: DeviceInfo, capabilities }` | First frame after connect |
| `heartbeat` | `Metrics` | Every 30 s |
| `capabilities` | `{ remoteDesktop: bool, files: bool }` | When the owner changes local settings |
| `session.response` | `{ sessionId, accepted, reason? }` | After the owner answers the consent prompt |
| `session.ended` | `{ sessionId, reason }` | Owner ended an active session |
| `rtc.answer` / `rtc.offer` | `{ sessionId, sdp }` | WebRTC signaling |
| `rtc.ice` | `{ sessionId, candidate, sdpMid, sdpMLineIndex }` | `candidate: null` = end of candidates |
| `rpc.result` | `{ ok: true, result }` or `{ ok: false, error: { code, message } }` | `id` = rpc id |

`Metrics`:

```json
{
  "cpuPercent": 12.5, "memoryUsedBytes": 8589934592, "memoryTotalBytes": 17179869184,
  "disks": [{ "name": "C:", "label": "OS", "totalBytes": 512110190592, "freeBytes": 200000000000 }],
  "network": { "online": true, "interfaces": [{ "name": "Wi-Fi", "type": "Wireless80211", "speedMbps": 866 }] },
  "uptimeSec": 86400, "collectedAt": "2026-01-01T12:00:00.000Z"
}
```

### Server → agent

| t | d |
|---|---|
| `welcome` | `{ deviceId, serverTime, heartbeatIntervalSec }` |
| `ack` | `{ serverTime }` (reply to heartbeat, used for RTT) |
| `session.request` | `{ sessionId, kind: "desktop"\|"files", requestedBy: { email, name }, ip, userAgent, iceServers, expiresAt }` |
| `session.cancel` | `{ sessionId, reason }` |
| `rtc.offer` / `rtc.answer` / `rtc.ice` | as above |
| `rpc` | `{ method, sessionId, params }` with `id` |
| `device.revoked` | `{ reason }` – wipe credential, go to unpaired state |
| `error` | `{ code, message }` |

### Consent rules (mandatory)

1. `remoteDesktop` and `files` capabilities default to **off** and can only be
   enabled by the person at the computer in the agent UI.
2. Every `session.request` shows a visible consent dialog; no answer within the
   expiry → deny. A capability that is off → automatic deny with reason
   `capability_disabled`.
3. While any session is active the agent shows a persistent, visible indicator
   with an **End session** button.

### File RPC methods

Paths are virtual: `"<rootId>/<relative/path>"` where `rootId` is one of the
folders the owner approved. The agent validates every path (no `..`, no
absolute paths, no `:` streams, no reserved device names, no reparse-point
escape) and rejects anything outside approved roots with `path_denied`.

| method | params | result |
|---|---|---|
| `files.roots` | `{}` | `{ roots: [{ id, name }] }` |
| `files.list` | `{ path }` | `{ path, entries: [{ name, type: "file"\|"dir", size, modifiedAt }] }` |
| `files.mkdir` | `{ path }` | `{ path }` |
| `files.rename` | `{ path, newName }` | `{ path }` |
| `files.delete` | `{ path }` | `{ deleted: true }` (directories must be empty unless `recursive: true`) |
| `files.download` | `{ path, transferId, partSize }` | `{ name, size }` — then the agent uploads parts via HTTP and calls `complete` |
| `files.upload` | `{ path, name, transferId, size }` | `{ accepted: true }` — the agent downloads `/content`, writes to a temp file and moves it into `path/name` (no overwrite) then calls `complete` |
| `transfer.cancel` | `{ transferId }` | `{ cancelled: true }` |

Error codes: `path_denied`, `not_found`, `already_exists`, `not_empty`,
`io_error`, `capability_disabled`, `no_active_session`, `bad_request`.

## 4. Remote desktop media

* The browser creates the offer (recv-only video + data channel `input`).
* The agent answers with a VP8 video track captured from the interactive
  desktop of the logged-in user (never Session 0).
* Input arrives on the `input` data channel as JSON (`InputMessage` in the
  protocol package) with coordinates normalised to 0..1.
* The agent adapts bitrate/resolution/frame rate using RTCP feedback and the
  browser's `q` preset hint, and reports `stats` back on the data channel.

## 5. Reconnection

Agent reconnect delay: exponential backoff with full jitter,
`min(60 s, 1 s · 2^attempt)`, reset after a connection stays healthy for 60 s.
Network availability changes trigger an immediate reconnect attempt.
