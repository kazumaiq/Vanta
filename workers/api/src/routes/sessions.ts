import { Hono } from "hono";
import { createSessionRequestSchema, uuidSchema } from "@vanta/contracts";
import type { Capabilities } from "@vanta/protocol";
import { safeJsonParse, toIso } from "@vanta/shared";
import type { AppEnv } from "../env.ts";
import { requireUser, writeAuditLog, writeConnectionEvent } from "../lib/auth.ts";
import { getClientIp, getUserAgent, jsonError, parseJsonBody } from "../lib/http.ts";
import { enforceRateLimit } from "../lib/rate-limit.ts";
import { buildIceServers } from "../lib/turn.ts";

export const sessionRoutes = new Hono<AppEnv>();

const SESSION_CONSENT_TTL_MS = 60_000;

interface SessionRow {
  id: string;
  device_id: string;
  user_id: string;
  kind: "desktop" | "files";
  status: "pending" | "active" | "denied" | "ended" | "expired";
  created_at: number;
  expires_at: number;
  accepted_at: number | null;
  ended_at: number | null;
  end_reason: string | null;
}

function mapSession(s: SessionRow) {
  return {
    id: s.id,
    deviceId: s.device_id,
    kind: s.kind,
    status: s.status,
    createdAt: new Date(s.created_at).toISOString(),
    expiresAt: new Date(s.expires_at).toISOString(),
    acceptedAt: toIso(s.accepted_at),
    endedAt: toIso(s.ended_at),
    endReason: s.end_reason,
  };
}

sessionRoutes.post("/sessions", requireUser, async (c) => {
  const user = c.get("user")!;
  const limited = await enforceRateLimit(c, `sessions:${user.id}`, 30, 300);
  if (limited) return limited;

  const body = await parseJsonBody(c, createSessionRequestSchema);
  if (!body.ok) return body.response;

  const { deviceId, kind } = body.data;
  const device = await c.env.DB.prepare(
    "SELECT id, status, capabilities_json FROM devices WHERE id = ? AND user_id = ?",
  )
    .bind(deviceId, user.id)
    .first<{ id: string; status: string; capabilities_json: string }>();

  if (!device) return jsonError(c, 404, "not_found", "Device not found");
  if (device.status !== "online") {
    return jsonError(c, 409, "device_offline", "Device is currently offline");
  }

  const caps = safeJsonParse<Capabilities>(device.capabilities_json, {
    remoteDesktop: false,
    files: false,
  });
  if (kind === "desktop" && !caps.remoteDesktop) {
    return jsonError(
      c,
      409,
      "capability_disabled",
      "Remote desktop is disabled on this device. Enable it in the VANTA Windows Agent.",
    );
  }
  if (kind === "files" && !caps.files) {
    return jsonError(
      c,
      409,
      "capability_disabled",
      "Remote file access is disabled on this device. Enable it in the VANTA Windows Agent.",
    );
  }

  const sessionId = crypto.randomUUID();
  const now = Date.now();
  const expiresAt = now + SESSION_CONSENT_TTL_MS;
  const ip = getClientIp(c);
  const ua = getUserAgent(c);
  const iceServers = await buildIceServers(c.env, user.id);

  await c.env.DB.prepare(
    `INSERT INTO device_sessions
       (id, device_id, user_id, kind, status, client_ip, user_agent, expires_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?)`,
  )
    .bind(sessionId, deviceId, user.id, kind, ip, ua, expiresAt, now, now)
    .run();

  const hub = c.env.DEVICE_HUB.get(c.env.DEVICE_HUB.idFromName(deviceId));
  const res = await hub.fetch("https://device-hub/internal/session-request", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      sessionId,
      kind,
      requestedBy: { email: user.email, name: user.name },
      ip,
      userAgent: ua,
      iceServers,
      expiresAt: new Date(expiresAt).toISOString(),
    }),
  });

  if (!res.ok) {
    await c.env.DB.prepare(
      "UPDATE device_sessions SET status = 'ended', ended_at = ?, end_reason = 'device_offline', updated_at = ? WHERE id = ?",
    )
      .bind(Date.now(), Date.now(), sessionId)
      .run();
    return jsonError(c, 409, "device_offline", "Device is not connected");
  }

  await writeConnectionEvent(c.env.DB, {
    deviceId,
    userId: user.id,
    sessionId,
    event: "session.requested",
    ip,
    detail: kind,
  });
  await writeAuditLog(c.env.DB, {
    userId: user.id,
    deviceId,
    action: "session.requested",
    ip,
    userAgent: ua,
    metadata: { sessionId, kind },
  });

  return c.json(
    {
      session: {
        id: sessionId,
        deviceId,
        kind,
        status: "pending",
        createdAt: new Date(now).toISOString(),
        expiresAt: new Date(expiresAt).toISOString(),
        acceptedAt: null,
        endedAt: null,
        endReason: null,
      },
      iceServers,
    },
    201,
  );
});

sessionRoutes.get("/sessions/:id", requireUser, async (c) => {
  const user = c.get("user")!;
  const id = c.req.param("id");
  if (!uuidSchema.safeParse(id).success) {
    return jsonError(c, 400, "invalid_id", "Invalid session ID");
  }

  const row = await c.env.DB.prepare("SELECT * FROM device_sessions WHERE id = ? AND user_id = ?")
    .bind(id, user.id)
    .first<SessionRow>();
  if (!row) return jsonError(c, 404, "not_found", "Session not found");

  return c.json({ session: mapSession(row) });
});

sessionRoutes.delete("/sessions/:id", requireUser, async (c) => {
  const user = c.get("user")!;
  const id = c.req.param("id");
  if (!uuidSchema.safeParse(id).success) {
    return jsonError(c, 400, "invalid_id", "Invalid session ID");
  }

  const row = await c.env.DB.prepare(
    "SELECT id, device_id, status FROM device_sessions WHERE id = ? AND user_id = ?",
  )
    .bind(id, user.id)
    .first<{ id: string; device_id: string; status: string }>();
  if (!row) return jsonError(c, 404, "not_found", "Session not found");

  const now = Date.now();
  await c.env.DB.prepare(
    "UPDATE device_sessions SET status = 'ended', ended_at = ?, end_reason = 'ended_by_client', updated_at = ? WHERE id = ? AND status IN ('pending', 'active')",
  )
    .bind(now, now, id)
    .run();

  const hub = c.env.DEVICE_HUB.get(c.env.DEVICE_HUB.idFromName(row.device_id));
  await hub
    .fetch("https://device-hub/internal/session-cancel", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId: id, reason: "ended_by_client" }),
    })
    .catch(() => {});

  await writeConnectionEvent(c.env.DB, {
    deviceId: row.device_id,
    userId: user.id,
    sessionId: id,
    event: "session.ended",
    ip: getClientIp(c),
    detail: "ended_by_client",
  });

  return c.body(null, 204);
});
