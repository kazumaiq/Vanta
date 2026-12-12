-- VANTA initial schema.
-- Timestamps are INTEGER Unix epoch milliseconds (UTC). Identifiers are UUID v4 strings
-- except device_metrics, which uses a compact (device_id, recorded_at) composite key.
-- D1 enforces foreign keys by default.

CREATE TABLE users (
  id                  TEXT PRIMARY KEY NOT NULL,
  email               TEXT NOT NULL COLLATE NOCASE,
  name                TEXT NOT NULL,
  password_hash       TEXT NOT NULL,
  password_salt       TEXT NOT NULL,
  password_iterations INTEGER NOT NULL,
  failed_logins       INTEGER NOT NULL DEFAULT 0,
  locked_until        INTEGER,
  created_at          INTEGER NOT NULL,
  updated_at          INTEGER NOT NULL
);
CREATE UNIQUE INDEX idx_users_email ON users (email);

-- Browser login sessions. The primary key is the SHA-256 hash of the opaque cookie token,
-- so a database leak does not reveal usable session tokens.
CREATE TABLE auth_sessions (
  id            TEXT PRIMARY KEY NOT NULL,
  user_id       TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL,
  expires_at    INTEGER NOT NULL,
  ip            TEXT,
  user_agent    TEXT
);
CREATE INDEX idx_auth_sessions_user ON auth_sessions (user_id);
CREATE INDEX idx_auth_sessions_expires ON auth_sessions (expires_at);

CREATE TABLE devices (
  id                  TEXT PRIMARY KEY NOT NULL,
  user_id             TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  name                TEXT NOT NULL,
  hostname            TEXT NOT NULL,
  os_name             TEXT NOT NULL,
  os_version          TEXT NOT NULL,
  os_build            TEXT,
  architecture        TEXT NOT NULL,
  cpu_model           TEXT NOT NULL,
  cpu_cores           INTEGER NOT NULL,
  cpu_logical         INTEGER NOT NULL,
  memory_total_bytes  INTEGER NOT NULL,
  disks_json          TEXT NOT NULL DEFAULT '[]',
  agent_version       TEXT NOT NULL,
  status              TEXT NOT NULL DEFAULT 'offline' CHECK (status IN ('online', 'offline')),
  capabilities_json   TEXT NOT NULL DEFAULT '{"remoteDesktop":false,"files":false}',
  last_seen_at        INTEGER,
  last_ip             TEXT,
  paired_at           INTEGER NOT NULL,
  created_at          INTEGER NOT NULL,
  updated_at          INTEGER NOT NULL
);
CREATE INDEX idx_devices_user ON devices (user_id, created_at);

CREATE TABLE device_credentials (
  id            TEXT PRIMARY KEY NOT NULL,
  device_id     TEXT NOT NULL REFERENCES devices (id) ON DELETE CASCADE,
  secret_hash   TEXT NOT NULL,
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL,
  last_used_at  INTEGER,
  revoked_at    INTEGER,
  rotated_from  TEXT
);
CREATE INDEX idx_device_credentials_device ON device_credentials (device_id);

CREATE TABLE pairing_codes (
  id                 TEXT PRIMARY KEY NOT NULL,
  user_id            TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  code_hash          TEXT NOT NULL,
  created_at         INTEGER NOT NULL,
  updated_at         INTEGER NOT NULL,
  expires_at         INTEGER NOT NULL,
  used_at            INTEGER,
  used_by_device_id  TEXT REFERENCES devices (id) ON DELETE SET NULL
);
CREATE UNIQUE INDEX idx_pairing_codes_hash ON pairing_codes (code_hash);
CREATE INDEX idx_pairing_codes_user ON pairing_codes (user_id, created_at);
CREATE INDEX idx_pairing_codes_expires ON pairing_codes (expires_at);

-- Remote access sessions (desktop or files). Each requires explicit consent on the device.
CREATE TABLE device_sessions (
  id            TEXT PRIMARY KEY NOT NULL,
  device_id     TEXT NOT NULL REFERENCES devices (id) ON DELETE CASCADE,
  user_id       TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  kind          TEXT NOT NULL CHECK (kind IN ('desktop', 'files')),
  status        TEXT NOT NULL CHECK (status IN ('pending', 'active', 'denied', 'ended', 'expired')),
  client_ip     TEXT,
  user_agent    TEXT,
  expires_at    INTEGER NOT NULL,
  accepted_at   INTEGER,
  ended_at      INTEGER,
  end_reason    TEXT,
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL
);
CREATE INDEX idx_device_sessions_device ON device_sessions (device_id, created_at);
CREATE INDEX idx_device_sessions_user ON device_sessions (user_id, created_at);
CREATE INDEX idx_device_sessions_status ON device_sessions (device_id, status);

CREATE TABLE device_metrics (
  device_id           TEXT NOT NULL REFERENCES devices (id) ON DELETE CASCADE,
  recorded_at         INTEGER NOT NULL,
  cpu_percent         REAL NOT NULL,
  memory_used_bytes   INTEGER NOT NULL,
  memory_total_bytes  INTEGER NOT NULL,
  disk_used_bytes     INTEGER NOT NULL,
  disk_total_bytes    INTEGER NOT NULL,
  disks_json          TEXT NOT NULL,
  network_online      INTEGER NOT NULL CHECK (network_online IN (0, 1)),
  uptime_sec          INTEGER NOT NULL,
  PRIMARY KEY (device_id, recorded_at)
) WITHOUT ROWID;

CREATE TABLE audit_logs (
  id             TEXT PRIMARY KEY NOT NULL,
  user_id        TEXT REFERENCES users (id) ON DELETE CASCADE,
  device_id      TEXT REFERENCES devices (id) ON DELETE SET NULL,
  action         TEXT NOT NULL,
  ip             TEXT,
  user_agent     TEXT,
  metadata_json  TEXT NOT NULL DEFAULT '{}',
  created_at     INTEGER NOT NULL
);
CREATE INDEX idx_audit_logs_user ON audit_logs (user_id, created_at);

CREATE TABLE connection_events (
  id          TEXT PRIMARY KEY NOT NULL,
  device_id   TEXT NOT NULL REFERENCES devices (id) ON DELETE CASCADE,
  user_id     TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  session_id  TEXT REFERENCES device_sessions (id) ON DELETE SET NULL,
  event       TEXT NOT NULL,
  ip          TEXT,
  detail      TEXT,
  created_at  INTEGER NOT NULL
);
CREATE INDEX idx_connection_events_device ON connection_events (device_id, created_at);
CREATE INDEX idx_connection_events_user ON connection_events (user_id, created_at);

CREATE TABLE file_transfers (
  id                 TEXT PRIMARY KEY NOT NULL,
  session_id         TEXT NOT NULL REFERENCES device_sessions (id) ON DELETE CASCADE,
  device_id          TEXT NOT NULL REFERENCES devices (id) ON DELETE CASCADE,
  user_id            TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  direction          TEXT NOT NULL CHECK (direction IN ('download', 'upload')),
  path               TEXT NOT NULL,
  name               TEXT NOT NULL,
  size               INTEGER,
  status             TEXT NOT NULL CHECK (status IN ('pending', 'transferring', 'ready', 'completed', 'failed', 'cancelled')),
  r2_key             TEXT NOT NULL,
  upload_id          TEXT,
  parts_json         TEXT NOT NULL DEFAULT '[]',
  bytes_transferred  INTEGER NOT NULL DEFAULT 0,
  error              TEXT,
  expires_at         INTEGER NOT NULL,
  created_at         INTEGER NOT NULL,
  updated_at         INTEGER NOT NULL
);
CREATE INDEX idx_file_transfers_session ON file_transfers (session_id);
CREATE INDEX idx_file_transfers_user ON file_transfers (user_id, created_at);
CREATE INDEX idx_file_transfers_expires ON file_transfers (expires_at);

-- Fixed-window rate limit counters.
CREATE TABLE rate_limits (
  key           TEXT PRIMARY KEY NOT NULL,
  window_start  INTEGER NOT NULL,
  count         INTEGER NOT NULL
) WITHOUT ROWID;
