# VANTA Security Model

## Threat Model & Controls

1. **No Hidden Remote Access**:
   - The Windows Agent runs visibly in the logged-in user's desktop session with a system tray icon.
   - `AllowRemoteDesktop` and `AllowFiles` default to `false` and can only be enabled locally on the PC.
   - Every incoming session displays a topmost `ConsentWindow` with requester identity, IP address, and auto-deny countdown.
   - Every active session displays an always-on-top `ActiveSessionBanner` with a one-click **End Session** button.
2. **Authentication & Passwords**:
   - Passwords are hashed with PBKDF2-SHA256 (100,000 iterations, unique 16-byte random salt per user) and verified with constant-time comparison.
   - Failed logins trigger temporary account lockout after 10 failures (15 minutes).
   - Browser session cookies are `HttpOnly`, `SameSite=Lax`, `Secure` (HTTPS), and stored hashed (SHA-256) in D1.
3. **Device Pairing & Credentials**:
   - Pairing codes are 8 characters from an unambiguous 30-character alphabet (~39 bits of entropy), single-use, expire in 10 minutes, rate-limited, and claimed atomically via SQL `UPDATE ... WHERE used_at IS NULL RETURNING`.
   - Device credentials (`vnt_<id>_<secret>`) are encrypted on Windows with DPAPI (`DataProtectionScope.CurrentUser`) and never written to logs.
   - Credentials can be rotated (`POST /api/v1/agent/credentials/rotate`) or immediately revoked on unpair (`DELETE /api/v1/devices/:id`).
4. **File Manager Path Isolation (`PathGuard`)**:
   - Remote file operations are strictly restricted to owner-approved folders.
   - `PathGuard` rejects `..` traversal, absolute/UNC paths, NTFS Alternate Data Streams (`:`), Windows reserved device names (`CON`, `PRN`, `AUX`, `NUL`, `COM1-9`, `LPT1-9`), trailing dots/spaces, and symlinks/junctions resolving outside the canonical root.
5. **Private R2 Storage**:
   - File transfer objects live in a private R2 bucket (`FILES`) under `transfers/<userId>/<transferId>`.
   - Downloads require either an authenticated session cookie or a short-lived HMAC-SHA256 signed URL (5-minute expiry).
6. **HTTP Hardening**:
   - Strict CSP, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, HSTS on HTTPS, and `Origin` CSRF checks on state-changing cookie requests.
   - D1-backed fixed-window rate limiting on registration, login, pairing, sessions, and file transfers.
