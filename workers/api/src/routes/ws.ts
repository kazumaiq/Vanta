import { Hono } from "hono";
import { uuidSchema } from "@vanta/contracts";
import type { AppEnv } from "../env.ts";
import { resolveAuthDevice, resolveAuthUser } from "../lib/auth.ts";
import { getClientIp, jsonError } from "../lib/http.ts";

export const wsRoutes = new Hono<AppEnv>();

wsRoutes.get("/ws/agent", async (c) => {
  if (c.req.header("Upgrade")?.toLowerCase() !== "websocket") {
    return jsonError(c, 426, "upgrade_required", "WebSocket upgrade required");
  }
  const device = await resolveAuthDevice(c);
  if (!device) {
    return jsonError(c, 401, "invalid_credential", "Invalid or revoked device credential");
  }

  const stub = c.env.DEVICE_HUB.get(c.env.DEVICE_HUB.idFromName(device.deviceId));
  const url = new URL("https://device-hub/connect/agent");
  url.searchParams.set("deviceId", device.deviceId);
  url.searchParams.set("userId", device.userId);
  const ip = getClientIp(c);
  if (ip) url.searchParams.set("ip", ip);

  return stub.fetch(url.toString(), { headers: c.req.raw.headers });
});

wsRoutes.get("/ws/dashboard", async (c) => {
  if (c.req.header("Upgrade")?.toLowerCase() !== "websocket") {
    return jsonError(c, 426, "upgrade_required", "WebSocket upgrade required");
  }
  const user = await resolveAuthUser(c);
  if (!user) {
    return jsonError(c, 401, "unauthenticated", "Authentication required");
  }

  const stub = c.env.USER_HUB.get(c.env.USER_HUB.idFromName(user.id));
  return stub.fetch("https://user-hub/connect", { headers: c.req.raw.headers });
});

wsRoutes.get("/ws/signaling", async (c) => {
  if (c.req.header("Upgrade")?.toLowerCase() !== "websocket") {
    return jsonError(c, 426, "upgrade_required", "WebSocket upgrade required");
  }
  const user = await resolveAuthUser(c);
  if (!user) {
    return jsonError(c, 401, "unauthenticated", "Authentication required");
  }

  const sessionId = c.req.query("sessionId") ?? "";
  if (!uuidSchema.safeParse(sessionId).success) {
    return jsonError(c, 400, "invalid_session", "Valid sessionId query parameter required");
  }

  const row = await c.env.DB.prepare(
    "SELECT id, device_id FROM device_sessions WHERE id = ? AND user_id = ?",
  )
    .bind(sessionId, user.id)
    .first<{ id: string; device_id: string }>();
  if (!row) {
    return jsonError(c, 404, "not_found", "Session not found");
  }

  const stub = c.env.DEVICE_HUB.get(c.env.DEVICE_HUB.idFromName(row.device_id));
  const url = new URL("https://device-hub/connect/signaling");
  url.searchParams.set("sessionId", row.id);
  url.searchParams.set("userId", user.id);
  return stub.fetch(url.toString(), { headers: c.req.raw.headers });
});
