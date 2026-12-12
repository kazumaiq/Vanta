import { Hono } from "hono";
import {
  PAIRING_CODE_TTL_SEC,
  historyQuerySchema,
  metricsQuerySchema,
  pairCompleteRequestSchema,
  renameDeviceRequestSchema,
  uuidSchema,
} from "@vanta/contracts";
import type { Capabilities, DiskMetric, TelemetryExtras } from "@vanta/protocol";
import { formatPairingCode, safeJsonParse, toIso } from "@vanta/shared";
import type { AppEnv } from "../env.ts";
import { requireUser, writeAuditLog, writeConnectionEvent } from "../lib/auth.ts";
import { generateDeviceCredential, generatePairingCode, sha256Hex } from "../lib/crypto.ts";
import { getClientIp, getUserAgent, jsonError, parseJsonBody } from "../lib/http.ts";
import { enforceRateLimit } from "../lib/rate-limit.ts";

export const deviceRoutes = new Hono<AppEnv>();

interface DeviceRow {
  id: string;
  user_id: string;
  name: string;
  hostname: string;
  os_name: string;
  os_version: string;
  os_build: string | null;
  architecture: string;
  cpu_model: string;
  cpu_cores: number;
  cpu_logical: number;
  memory_total_bytes: number;
  disks_json: string;
  agent_version: string;
  status: "online" | "offline";
  capabilities_json: string;
  last_seen_at: number | null;
  paired_at: number;
}

interface MetricRow {
  device_id: string;
  recorded_at: number;
  cpu_percent: number;
  memory_used_bytes: number;
  memory_total_bytes: number;
  disk_used_bytes: number;
  disk_total_bytes: number;
  disks_json: string;
  network_online: number;
  uptime_sec: number;
}

function mapMetric(m: MetricRow, extras: TelemetryExtras | null = null) {
  return {
    recordedAt: new Date(m.recorded_at).toISOString(),
    cpuPercent: m.cpu_percent,
    memoryUsedBytes: m.memory_used_bytes,
    memoryTotalBytes: m.memory_total_bytes,
    diskUsedBytes: m.disk_used_bytes,
    diskTotalBytes: m.disk_total_bytes,
    disks: safeJsonParse<DiskMetric[]>(m.disks_json, []),
    networkOnline: m.network_online === 1,
    uptimeSec: m.uptime_sec,
    extras,
  };
}

function mapDevice(d: DeviceRow, latest: MetricRow | null, extras: TelemetryExtras | null = null) {
  return {
    id: d.id,
    name: d.name,
    hostname: d.hostname,
    osName: d.os_name,
    osVersion: d.os_version,
    osBuild: d.os_build,
    architecture: d.architecture,
    cpuModel: d.cpu_model,
    cpuCores: d.cpu_cores,
    cpuLogicalProcessors: d.cpu_logical,
    memoryTotalBytes: d.memory_total_bytes,
    disks: safeJsonParse<DiskMetric[]>(d.disks_json, []),
    agentVersion: d.agent_version,
    status: d.status,
    capabilities: safeJsonParse<Capabilities>(d.capabilities_json, {
      remoteDesktop: false,
      files: false,
    }),
    lastSeenAt: toIso(d.last_seen_at),
    pairedAt: new Date(d.paired_at).toISOString(),
    latestMetrics: latest ? mapMetric(latest, extras) : null,
  };
}

deviceRoutes.get("/devices", requireUser, async (c) => {
  const user = c.get("user")!;
  const devs = await c.env.DB.prepare(
    "SELECT * FROM devices WHERE user_id = ? ORDER BY created_at DESC",
  )
    .bind(user.id)
    .all<DeviceRow>();

  const latestByDevice = new Map<string, MetricRow>();
  if (devs.results.length > 0) {
    const metrics = await c.env.DB.prepare(
      `SELECT m.*
         FROM device_metrics m
         JOIN (
           SELECT device_id, MAX(recorded_at) AS max_ts
             FROM device_metrics
            WHERE device_id IN (SELECT id FROM devices WHERE user_id = ?)
            GROUP BY device_id
         ) latest
           ON latest.device_id = m.device_id AND latest.max_ts = m.recorded_at`,
    )
      .bind(user.id)
      .all<MetricRow>();
    for (const m of metrics.results) latestByDevice.set(m.device_id, m);
  }

  return c.json({
    devices: devs.results.map((d) => mapDevice(d, latestByDevice.get(d.id) ?? null)),
  });
});

deviceRoutes.post("/devices/pair", requireUser, async (c) => {
  const user = c.get("user")!;
  const limited = await enforceRateLimit(c, `pair-gen:${user.id}`, 10, 600);
  if (limited) return limited;

  const rawCode = generatePairingCode();
  const codeHash = await sha256Hex(rawCode);
  const id = crypto.randomUUID();
  const now = Date.now();
  const expiresAt = now + PAIRING_CODE_TTL_SEC * 1000;

  await c.env.DB.prepare(
    "INSERT INTO pairing_codes (id, user_id, code_hash, created_at, updated_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)",
  )
    .bind(id, user.id, codeHash, now, now, expiresAt)
    .run();

  await writeAuditLog(c.env.DB, {
    userId: user.id,
    action: "device.pairing_code_created",
    ip: getClientIp(c),
    userAgent: getUserAgent(c),
  });

  return c.json(
    {
      code: formatPairingCode(rawCode),
      expiresAt: new Date(expiresAt).toISOString(),
    },
    201,
  );
});

deviceRoutes.post("/devices/pair/complete", async (c) => {
  const ip = getClientIp(c) ?? "unknown";
  const limited = await enforceRateLimit(c, `pair-complete:${ip}`, 15, 600);
  if (limited) return limited;

  const body = await parseJsonBody(c, pairCompleteRequestSchema);
  if (!body.ok) return body.response;

  const codeHash = await sha256Hex(body.data.code);
  const now = Date.now();

  // Atomically claim the single-use code (replay protection).
  const claimed = await c.env.DB.prepare(
    `UPDATE pairing_codes
        SET used_at = ?, updated_at = ?
      WHERE code_hash = ? AND used_at IS NULL AND expires_at > ?
      RETURNING id, user_id`,
  )
    .bind(now, now, codeHash, now)
    .first<{ id: string; user_id: string }>();

  if (!claimed) {
    return jsonError(c, 400, "invalid_code", "Pairing code is invalid, expired, or already used");
  }

  const owner = await c.env.DB.prepare("SELECT email FROM users WHERE id = ?")
    .bind(claimed.user_id)
    .first<{ email: string }>();
  if (!owner) {
    return jsonError(c, 400, "invalid_code", "Account no longer exists");
  }

  const dev = body.data.device;
  const deviceId = crypto.randomUUID();
  const cred = generateDeviceCredential();
  const secretHash = await sha256Hex(cred.secret);

  await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT INTO devices
         (id, user_id, name, hostname, os_name, os_version, os_build, architecture,
          cpu_model, cpu_cores, cpu_logical, memory_total_bytes, disks_json,
          agent_version, status, capabilities_json, last_ip, paired_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'offline', ?, ?, ?, ?, ?)`,
    ).bind(
      deviceId,
      claimed.user_id,
      dev.hostname,
      dev.hostname,
      dev.osName,
      dev.osVersion,
      dev.osBuild ?? null,
      dev.architecture,
      dev.cpuModel,
      dev.cpuCores,
      dev.cpuLogicalProcessors,
      dev.memoryTotalBytes,
      JSON.stringify(dev.disks),
      dev.agentVersion,
      JSON.stringify({ remoteDesktop: false, files: false }),
      getClientIp(c),
      now,
      now,
      now,
    ),
    c.env.DB.prepare(
      "INSERT INTO device_credentials (id, device_id, secret_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
    ).bind(cred.credentialId, deviceId, secretHash, now, now),
    c.env.DB.prepare("UPDATE pairing_codes SET used_by_device_id = ? WHERE id = ?").bind(
      deviceId,
      claimed.id,
    ),
  ]);

  await writeConnectionEvent(c.env.DB, {
    deviceId,
    userId: claimed.user_id,
    event: "device.paired",
    ip: getClientIp(c),
    detail: `${dev.hostname} (${dev.osName})`,
  });
  await writeAuditLog(c.env.DB, {
    userId: claimed.user_id,
    deviceId,
    action: "device.paired",
    ip: getClientIp(c),
    userAgent: getUserAgent(c),
    metadata: { hostname: dev.hostname, agentVersion: dev.agentVersion },
  });

  return c.json(
    {
      deviceId,
      deviceName: dev.hostname,
      credential: cred.token,
      account: { email: owner.email },
    },
    201,
  );
});

deviceRoutes.get("/devices/:id", requireUser, async (c) => {
  const user = c.get("user")!;
  const id = c.req.param("id");
  if (!uuidSchema.safeParse(id).success) {
    return jsonError(c, 400, "invalid_id", "Invalid device ID");
  }

  const dev = await c.env.DB.prepare("SELECT * FROM devices WHERE id = ? AND user_id = ?")
    .bind(id, user.id)
    .first<DeviceRow>();
  if (!dev) return jsonError(c, 404, "not_found", "Device not found");

  const latest = await c.env.DB.prepare(
    "SELECT * FROM device_metrics WHERE device_id = ? ORDER BY recorded_at DESC LIMIT 1",
  )
    .bind(id)
    .first<MetricRow>();

  let extras: TelemetryExtras | null = null;
  try {
    const hub = c.env.DEVICE_HUB.get(c.env.DEVICE_HUB.idFromName(id));
    const stRes = await hub.fetch("https://device-hub/internal/status");
    if (stRes.ok) {
      const st = (await stRes.json()) as { extras?: TelemetryExtras | null };
      extras = st.extras ?? null;
    }
  } catch {
    // Non-fatal.
  }

  return c.json({ device: mapDevice(dev, latest, extras) });
});

deviceRoutes.patch("/devices/:id", requireUser, async (c) => {
  const user = c.get("user")!;
  const id = c.req.param("id");
  if (!uuidSchema.safeParse(id).success) {
    return jsonError(c, 400, "invalid_id", "Invalid device ID");
  }

  const body = await parseJsonBody(c, renameDeviceRequestSchema);
  if (!body.ok) return body.response;

  const updated = await c.env.DB.prepare(
    "UPDATE devices SET name = ?, updated_at = ? WHERE id = ? AND user_id = ? RETURNING id",
  )
    .bind(body.data.name, Date.now(), id, user.id)
    .first<{ id: string }>();
  if (!updated) return jsonError(c, 404, "not_found", "Device not found");

  await writeAuditLog(c.env.DB, {
    userId: user.id,
    deviceId: id,
    action: "device.renamed",
    ip: getClientIp(c),
    metadata: { name: body.data.name },
  });
  return c.json({ id, name: body.data.name });
});

deviceRoutes.delete("/devices/:id", requireUser, async (c) => {
  const user = c.get("user")!;
  const id = c.req.param("id");
  if (!uuidSchema.safeParse(id).success) {
    return jsonError(c, 400, "invalid_id", "Invalid device ID");
  }

  const existing = await c.env.DB.prepare(
    "SELECT id, name FROM devices WHERE id = ? AND user_id = ?",
  )
    .bind(id, user.id)
    .first<{ id: string; name: string }>();
  if (!existing) return jsonError(c, 404, "not_found", "Device not found");

  // Notify live agent to wipe local credential and disconnect.
  const deviceHub = c.env.DEVICE_HUB.get(c.env.DEVICE_HUB.idFromName(id));
  await deviceHub
    .fetch("https://device-hub/internal/revoke", {
      method: "POST",
      body: JSON.stringify({ reason: "unpaired_by_owner" }),
    })
    .catch(() => {});

  await c.env.DB.prepare("DELETE FROM devices WHERE id = ? AND user_id = ?")
    .bind(id, user.id)
    .run();

  const userHub = c.env.USER_HUB.get(c.env.USER_HUB.idFromName(user.id));
  await userHub
    .fetch("https://user-hub/broadcast", {
      method: "POST",
      body: JSON.stringify({ t: "device.removed", d: { deviceId: id } }),
    })
    .catch(() => {});

  await writeAuditLog(c.env.DB, {
    userId: user.id,
    deviceId: null,
    action: "device.unpaired",
    ip: getClientIp(c),
    userAgent: getUserAgent(c),
    metadata: { deviceId: id, name: existing.name },
  });

  return c.body(null, 204);
});

deviceRoutes.get("/devices/:id/metrics", requireUser, async (c) => {
  const user = c.get("user")!;
  const id = c.req.param("id");
  if (!uuidSchema.safeParse(id).success) {
    return jsonError(c, 400, "invalid_id", "Invalid device ID");
  }

  const owned = await c.env.DB.prepare("SELECT id FROM devices WHERE id = ? AND user_id = ?")
    .bind(id, user.id)
    .first<{ id: string }>();
  if (!owned) return jsonError(c, 404, "not_found", "Device not found");

  const parsed = metricsQuerySchema.safeParse({ range: c.req.query("range") ?? "1h" });
  const range = parsed.success ? parsed.data.range : "1h";

  const rangeConfig: Record<string, { windowMs: number; bucketSec: number }> = {
    "1h": { windowMs: 3_600_000, bucketSec: 30 },
    "6h": { windowMs: 6 * 3_600_000, bucketSec: 120 },
    "24h": { windowMs: 24 * 3_600_000, bucketSec: 300 },
    "7d": { windowMs: 7 * 86_400_000, bucketSec: 1800 },
  };
  const cfg = rangeConfig[range]!;
  const since = Date.now() - cfg.windowMs;

  const rows = await c.env.DB.prepare(
    "SELECT * FROM device_metrics WHERE device_id = ? AND recorded_at >= ? ORDER BY recorded_at ASC LIMIT 2000",
  )
    .bind(id, since)
    .all<MetricRow>();

  // Downsample into fixed buckets when needed to keep chart payloads small.
  const bucketMs = cfg.bucketSec * 1000;
  const buckets = new Map<number, MetricRow>();
  for (const r of rows.results) {
    const key = Math.floor(r.recorded_at / bucketMs) * bucketMs;
    buckets.set(key, r);
  }

  return c.json({
    range,
    bucketSec: cfg.bucketSec,
    points: Array.from(buckets.values()).map((m) => mapMetric(m)),
  });
});

deviceRoutes.get("/devices/:id/history", requireUser, async (c) => {
  const user = c.get("user")!;
  const id = c.req.param("id");
  if (!uuidSchema.safeParse(id).success) {
    return jsonError(c, 400, "invalid_id", "Invalid device ID");
  }

  const owned = await c.env.DB.prepare("SELECT id, name FROM devices WHERE id = ? AND user_id = ?")
    .bind(id, user.id)
    .first<{ id: string; name: string }>();
  if (!owned) return jsonError(c, 404, "not_found", "Device not found");

  const q = historyQuerySchema.safeParse({
    cursor: c.req.query("cursor"),
    limit: c.req.query("limit") ?? "50",
  });
  const limit = q.success ? q.data.limit : 50;
  const before = q.success && q.data.cursor ? Number(q.data.cursor) : Date.now() + 1;

  const rows = await c.env.DB.prepare(
    "SELECT id, device_id, session_id, event, ip, detail, created_at FROM connection_events WHERE device_id = ? AND user_id = ? AND created_at < ? ORDER BY created_at DESC LIMIT ?",
  )
    .bind(id, user.id, before, limit + 1)
    .all<{
      id: string;
      device_id: string;
      session_id: string | null;
      event: string;
      ip: string | null;
      detail: string | null;
      created_at: number;
    }>();

  const hasMore = rows.results.length > limit;
  const items = hasMore ? rows.results.slice(0, limit) : rows.results;
  const nextCursor = hasMore ? String(items[items.length - 1]!.created_at) : null;

  return c.json({
    events: items.map((e) => ({
      id: e.id,
      deviceId: e.device_id,
      deviceName: owned.name,
      sessionId: e.session_id,
      event: e.event,
      ip: e.ip,
      detail: e.detail,
      createdAt: new Date(e.created_at).toISOString(),
    })),
    nextCursor,
  });
});

deviceRoutes.get("/history", requireUser, async (c) => {
  const user = c.get("user")!;
  const q = historyQuerySchema.safeParse({
    cursor: c.req.query("cursor"),
    limit: c.req.query("limit") ?? "50",
  });
  const limit = q.success ? q.data.limit : 50;
  const before = q.success && q.data.cursor ? Number(q.data.cursor) : Date.now() + 1;

  const rows = await c.env.DB.prepare(
    `SELECT e.id, e.device_id, d.name AS device_name, e.session_id, e.event, e.ip, e.detail, e.created_at
       FROM connection_events e
       LEFT JOIN devices d ON d.id = e.device_id
      WHERE e.user_id = ? AND e.created_at < ?
      ORDER BY e.created_at DESC
      LIMIT ?`,
  )
    .bind(user.id, before, limit + 1)
    .all<{
      id: string;
      device_id: string;
      device_name: string | null;
      session_id: string | null;
      event: string;
      ip: string | null;
      detail: string | null;
      created_at: number;
    }>();

  const hasMore = rows.results.length > limit;
  const items = hasMore ? rows.results.slice(0, limit) : rows.results;
  const nextCursor = hasMore ? String(items[items.length - 1]!.created_at) : null;

  return c.json({
    events: items.map((e) => ({
      id: e.id,
      deviceId: e.device_id,
      deviceName: e.device_name ?? "Removed device",
      sessionId: e.session_id,
      event: e.event,
      ip: e.ip,
      detail: e.detail,
      createdAt: new Date(e.created_at).toISOString(),
    })),
    nextCursor,
  });
});
