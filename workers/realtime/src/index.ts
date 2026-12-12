import { DurableObject } from "cloudflare:workers";
import {
  AGENT_RPC_TIMEOUT_MS,
  HEARTBEAT_INTERVAL_SEC,
  HEARTBEAT_TIMEOUT_SEC,
  PROTOCOL_VERSION,
  ROLE_TAGS,
  agentMessageSchema,
  browserSignalSchema,
  encode,
  safeParseJson,
  type DashboardEvent,
  type RpcError,
  type ServerToAgentMessage,
  type SignalingServerMessage,
} from "@vanta/protocol";
import { computeDiskTotals } from "@vanta/shared";

export interface RealtimeEnv {
  DB: D1Database;
  USER_HUB: DurableObjectNamespace<UserHub>;
  DEVICE_HUB: DurableObjectNamespace<DeviceHub>;
}

interface AgentAttachment {
  role: typeof ROLE_TAGS.agent;
  deviceId: string;
  userId: string;
  ip: string | null;
}

interface SignalAttachment {
  role: typeof ROLE_TAGS.signaling;
  sessionId: string;
  userId: string;
}

type SocketAttachment = AgentAttachment | SignalAttachment;

interface PendingRpc {
  resolve: (value: { ok: true; result: unknown } | { ok: false; error: RpcError }) => void;
  timer: ReturnType<typeof setTimeout>;
}

/**
 * UserHub maintains dashboard WebSocket connections for a single user and
 * fans out real-time device status, telemetry, and session events.
 */
export class UserHub extends DurableObject<RealtimeEnv> {
  constructor(ctx: DurableObjectState, env: RealtimeEnv) {
    super(ctx, env);
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  override async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/connect") {
      if (request.headers.get("Upgrade") !== "websocket") {
        return new Response("Expected WebSocket upgrade", { status: 426 });
      }
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair) as [WebSocket, WebSocket];
      this.ctx.acceptWebSocket(server, [ROLE_TAGS.dashboard]);
      return new Response(null, { status: 101, webSocket: client });
    }

    if (url.pathname === "/broadcast" && request.method === "POST") {
      const payload = await request.text();
      for (const ws of this.ctx.getWebSockets(ROLE_TAGS.dashboard)) {
        try {
          ws.send(payload);
        } catch {
          // Socket may already be closing.
        }
      }
      return new Response(null, { status: 204 });
    }

    return new Response("Not found", { status: 404 });
  }

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (message === "ping") {
      ws.send("pong");
    }
  }
}

/**
 * DeviceHub coordinates a single Windows device's live WebSocket connection,
 * WebRTC signaling relay, consent-gated sessions, and file-management RPCs.
 */
export class DeviceHub extends DurableObject<RealtimeEnv> {
  private pendingRpcs = new Map<string, PendingRpc>();

  constructor(ctx: DurableObjectState, env: RealtimeEnv) {
    super(ctx, env);
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  private getAgentSocket(): { ws: WebSocket; meta: AgentAttachment } | null {
    const sockets = this.ctx.getWebSockets(ROLE_TAGS.agent);
    const ws = sockets[0];
    if (!ws) return null;
    const meta = ws.deserializeAttachment() as AgentAttachment | null;
    if (!meta) return null;
    return { ws, meta };
  }

  private getSignalingSockets(sessionId: string): WebSocket[] {
    return this.ctx.getWebSockets(`${ROLE_TAGS.signaling}:${sessionId}`);
  }

  private sendAgent(ws: WebSocket, msg: ServerToAgentMessage): void {
    ws.send(encode(msg));
  }

  private sendSignal(sessionId: string, msg: SignalingServerMessage): void {
    const raw = encode(msg);
    for (const ws of this.getSignalingSockets(sessionId)) {
      try {
        ws.send(raw);
      } catch {
        // Ignore broken sockets.
      }
    }
  }

  private async notifyUser(userId: string, event: DashboardEvent): Promise<void> {
    try {
      const stub = this.env.USER_HUB.get(this.env.USER_HUB.idFromName(userId));
      await stub.fetch("https://user-hub/broadcast", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: encode(event),
      });
    } catch {
      // Non-fatal: dashboard clients also re-sync on reconnect.
    }
  }

  override async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/connect/agent") {
      if (request.headers.get("Upgrade") !== "websocket") {
        return new Response("Expected WebSocket upgrade", { status: 426 });
      }
      const deviceId = url.searchParams.get("deviceId") ?? "";
      const userId = url.searchParams.get("userId") ?? "";
      const ip = url.searchParams.get("ip");
      if (!deviceId || !userId) return new Response("Missing params", { status: 400 });

      // Close any previous agent connection for this device cleanly.
      for (const existing of this.ctx.getWebSockets(ROLE_TAGS.agent)) {
        try {
          existing.close(4000, "Replaced by newer connection");
        } catch {
          // Ignore.
        }
      }

      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair) as [WebSocket, WebSocket];
      this.ctx.acceptWebSocket(server, [ROLE_TAGS.agent]);
      const attachment: AgentAttachment = {
        role: ROLE_TAGS.agent,
        deviceId,
        userId,
        ip,
      };
      server.serializeAttachment(attachment);

      const now = Date.now();
      await this.ctx.storage.put("meta", { deviceId, userId });
      await this.ctx.storage.setAlarm(now + HEARTBEAT_TIMEOUT_SEC * 1000);

      await this.env.DB.prepare(
        "UPDATE devices SET status = 'online', last_seen_at = ?, last_ip = ?, updated_at = ? WHERE id = ?",
      )
        .bind(now, ip, now, deviceId)
        .run();

      await this.env.DB.prepare(
        "INSERT INTO connection_events (id, device_id, user_id, session_id, event, ip, detail, created_at) VALUES (?, ?, ?, NULL, 'agent.connected', ?, NULL, ?)",
      )
        .bind(crypto.randomUUID(), deviceId, userId, ip, now)
        .run();

      await this.notifyUser(userId, {
        t: "device.status",
        d: { deviceId, status: "online", lastSeenAt: new Date(now).toISOString() },
      });

      this.sendAgent(server, {
        t: "welcome",
        d: {
          deviceId,
          serverTime: new Date(now).toISOString(),
          heartbeatIntervalSec: HEARTBEAT_INTERVAL_SEC,
        },
      });

      return new Response(null, { status: 101, webSocket: client });
    }

    if (url.pathname === "/connect/signaling") {
      if (request.headers.get("Upgrade") !== "websocket") {
        return new Response("Expected WebSocket upgrade", { status: 426 });
      }
      const sessionId = url.searchParams.get("sessionId") ?? "";
      const userId = url.searchParams.get("userId") ?? "";
      if (!sessionId || !userId) return new Response("Missing params", { status: 400 });

      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair) as [WebSocket, WebSocket];
      this.ctx.acceptWebSocket(server, [
        ROLE_TAGS.signaling,
        `${ROLE_TAGS.signaling}:${sessionId}`,
      ]);
      const attachment: SignalAttachment = {
        role: ROLE_TAGS.signaling,
        sessionId,
        userId,
      };
      server.serializeAttachment(attachment);

      // Push current session status immediately.
      const row = await this.env.DB.prepare(
        "SELECT status, end_reason FROM device_sessions WHERE id = ?",
      )
        .bind(sessionId)
        .first<{ status: string; end_reason: string | null }>();
      if (row) {
        server.send(
          encode({
            t: "session.state",
            d: {
              sessionId,
              status: row.status,
              reason: row.end_reason ?? undefined,
            },
          }),
        );
      }

      return new Response(null, { status: 101, webSocket: client });
    }

    if (url.pathname === "/internal/status") {
      const extras = (await this.ctx.storage.get("extras")) ?? null;
      return Response.json({ connected: this.getAgentSocket() !== null, extras });
    }

    if (url.pathname === "/internal/session-request" && request.method === "POST") {
      const agent = this.getAgentSocket();
      if (!agent) {
        return Response.json(
          { error: { code: "device_offline", message: "Device is not connected" } },
          { status: 409 },
        );
      }
      const payload = (await request.json()) as Extract<
        ServerToAgentMessage,
        { t: "session.request" }
      >["d"];
      this.sendAgent(agent.ws, { t: "session.request", d: payload });
      return Response.json({ ok: true });
    }

    if (url.pathname === "/internal/session-cancel" && request.method === "POST") {
      const body = (await request.json()) as { sessionId: string; reason: string };
      const agent = this.getAgentSocket();
      if (agent) {
        this.sendAgent(agent.ws, {
          t: "session.cancel",
          d: { sessionId: body.sessionId, reason: body.reason },
        });
      }
      this.sendSignal(body.sessionId, {
        t: "session.state",
        d: { sessionId: body.sessionId, status: "ended", reason: body.reason },
      });
      return Response.json({ ok: true });
    }

    if (url.pathname === "/internal/rpc" && request.method === "POST") {
      const agent = this.getAgentSocket();
      if (!agent) {
        return Response.json(
          { ok: false, error: { code: "device_offline", message: "Device is not connected" } },
          { status: 409 },
        );
      }
      const body = (await request.json()) as {
        method: Extract<ServerToAgentMessage, { t: "rpc" }>["d"]["method"];
        sessionId: string;
        params: Record<string, unknown>;
      };
      const id = crypto.randomUUID();
      const result = await new Promise<
        { ok: true; result: unknown } | { ok: false; error: RpcError }
      >((resolve) => {
        const timer = setTimeout(() => {
          this.pendingRpcs.delete(id);
          resolve({
            ok: false,
            error: { code: "agent_timeout", message: "Device did not respond in time" },
          });
        }, AGENT_RPC_TIMEOUT_MS);
        this.pendingRpcs.set(id, { resolve, timer });
        try {
          this.sendAgent(agent.ws, {
            t: "rpc",
            id,
            d: { method: body.method, sessionId: body.sessionId, params: body.params },
          });
        } catch {
          clearTimeout(timer);
          this.pendingRpcs.delete(id);
          resolve({
            ok: false,
            error: { code: "device_offline", message: "Failed to send command to device" },
          });
        }
      });
      return Response.json(result, { status: result.ok ? 200 : 400 });
    }

    if (url.pathname === "/internal/revoke" && request.method === "POST") {
      const body = (await request.json().catch(() => ({ reason: "unpaired" }))) as {
        reason?: string;
      };
      const reason = body.reason ?? "unpaired";
      for (const ws of this.ctx.getWebSockets(ROLE_TAGS.agent)) {
        try {
          this.sendAgent(ws, { t: "device.revoked", d: { reason } });
          ws.close(4001, reason);
        } catch {
          // Ignore.
        }
      }
      this.failAllPendingRpcs("device_revoked", "Device was unpaired");
      return Response.json({ ok: true });
    }

    return new Response("Not found", { status: 404 });
  }

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (message === "ping") {
      ws.send("pong");
      return;
    }
    const meta = ws.deserializeAttachment() as SocketAttachment | null;
    if (!meta) return;

    const raw = safeParseJson(message);
    if (!raw) {
      ws.send(encode({ t: "error", d: { code: "invalid_frame", message: "Invalid JSON frame" } }));
      return;
    }

    if (meta.role === ROLE_TAGS.agent) {
      await this.handleAgentMessage(ws, meta, raw);
    } else {
      await this.handleSignalMessage(ws, meta, raw);
    }
  }

  private async handleAgentMessage(
    ws: WebSocket,
    meta: AgentAttachment,
    raw: unknown,
  ): Promise<void> {
    const parsed = agentMessageSchema.safeParse(raw);
    if (!parsed.success) {
      this.sendAgent(ws, {
        t: "error",
        d: { code: "invalid_message", message: "Malformed protocol message" },
      });
      return;
    }

    const msg = parsed.data;
    const now = Date.now();
    await this.ctx.storage.setAlarm(now + HEARTBEAT_TIMEOUT_SEC * 1000);

    switch (msg.t) {
      case "hello": {
        if (msg.d.protocol !== PROTOCOL_VERSION) {
          this.sendAgent(ws, {
            t: "error",
            d: { code: "protocol_mismatch", message: `Expected protocol v${PROTOCOL_VERSION}` },
          });
          ws.close(4002, "Protocol version mismatch");
          return;
        }
        const dev = msg.d.device;
        await this.env.DB.prepare(
          `UPDATE devices
             SET hostname = ?, os_name = ?, os_version = ?, os_build = ?, architecture = ?,
                 cpu_model = ?, cpu_cores = ?, cpu_logical = ?, memory_total_bytes = ?,
                 disks_json = ?, agent_version = ?, capabilities_json = ?,
                 status = 'online', last_seen_at = ?, updated_at = ?
           WHERE id = ?`,
        )
          .bind(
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
            JSON.stringify(msg.d.capabilities),
            now,
            now,
            meta.deviceId,
          )
          .run();

        await this.notifyUser(meta.userId, {
          t: "device.capabilities",
          d: { deviceId: meta.deviceId, capabilities: msg.d.capabilities },
        });
        this.sendAgent(ws, { t: "ack", d: { serverTime: new Date(now).toISOString() } });
        break;
      }

      case "heartbeat": {
        const m = msg.d;
        const { usedBytes, totalBytes } = computeDiskTotals(m.disks);
        if (m.extras) {
          await this.ctx.storage.put("extras", m.extras);
        }
        await this.env.DB.batch([
          this.env.DB.prepare(
            `INSERT OR REPLACE INTO device_metrics
               (device_id, recorded_at, cpu_percent, memory_used_bytes, memory_total_bytes,
                disk_used_bytes, disk_total_bytes, disks_json, network_online, uptime_sec)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          ).bind(
            meta.deviceId,
            now,
            m.cpuPercent,
            m.memoryUsedBytes,
            m.memoryTotalBytes,
            usedBytes,
            totalBytes,
            JSON.stringify(m.disks),
            m.network.online ? 1 : 0,
            Math.floor(m.uptimeSec),
          ),
          this.env.DB.prepare(
            "UPDATE devices SET status = 'online', last_seen_at = ?, disks_json = ?, updated_at = ? WHERE id = ?",
          ).bind(now, JSON.stringify(m.disks), now, meta.deviceId),
          // Retain 7 days of telemetry per device.
          this.env.DB.prepare(
            "DELETE FROM device_metrics WHERE device_id = ? AND recorded_at < ?",
          ).bind(meta.deviceId, now - 7 * 86_400_000),
        ]);

        this.sendAgent(ws, { t: "ack", d: { serverTime: new Date(now).toISOString() } });
        await this.notifyUser(meta.userId, {
          t: "device.metrics",
          d: { deviceId: meta.deviceId, metrics: m },
        });
        break;
      }

      case "capabilities": {
        await this.env.DB.prepare(
          "UPDATE devices SET capabilities_json = ?, updated_at = ? WHERE id = ?",
        )
          .bind(JSON.stringify(msg.d), now, meta.deviceId)
          .run();
        await this.notifyUser(meta.userId, {
          t: "device.capabilities",
          d: { deviceId: meta.deviceId, capabilities: msg.d },
        });
        break;
      }

      case "session.response": {
        const nextStatus = msg.d.accepted ? "active" : "denied";
        await this.env.DB.prepare(
          `UPDATE device_sessions
              SET status = ?, accepted_at = CASE WHEN ? = 'active' THEN ? ELSE accepted_at END,
                  ended_at = CASE WHEN ? = 'denied' THEN ? ELSE ended_at END,
                  end_reason = CASE WHEN ? = 'denied' THEN ? ELSE end_reason END,
                  updated_at = ?
            WHERE id = ? AND device_id = ? AND status = 'pending'`,
        )
          .bind(
            nextStatus,
            nextStatus,
            now,
            nextStatus,
            now,
            nextStatus,
            msg.d.reason ?? "denied_by_user",
            now,
            msg.d.sessionId,
            meta.deviceId,
          )
          .run();

        await this.env.DB.prepare(
          "INSERT INTO connection_events (id, device_id, user_id, session_id, event, ip, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        )
          .bind(
            crypto.randomUUID(),
            meta.deviceId,
            meta.userId,
            msg.d.sessionId,
            msg.d.accepted ? "session.accepted" : "session.denied",
            meta.ip,
            msg.d.reason ?? null,
            now,
          )
          .run();

        this.sendSignal(msg.d.sessionId, {
          t: "session.state",
          d: { sessionId: msg.d.sessionId, status: nextStatus, reason: msg.d.reason },
        });
        await this.notifyUser(meta.userId, {
          t: "session.state",
          d: {
            deviceId: meta.deviceId,
            sessionId: msg.d.sessionId,
            status: nextStatus,
            reason: msg.d.reason,
          },
        });
        break;
      }

      case "session.ended": {
        await this.env.DB.prepare(
          "UPDATE device_sessions SET status = 'ended', ended_at = ?, end_reason = ?, updated_at = ? WHERE id = ? AND device_id = ? AND status IN ('pending', 'active')",
        )
          .bind(now, msg.d.reason, now, msg.d.sessionId, meta.deviceId)
          .run();

        await this.env.DB.prepare(
          "INSERT INTO connection_events (id, device_id, user_id, session_id, event, ip, detail, created_at) VALUES (?, ?, ?, ?, 'session.ended', ?, ?, ?)",
        )
          .bind(
            crypto.randomUUID(),
            meta.deviceId,
            meta.userId,
            msg.d.sessionId,
            meta.ip,
            msg.d.reason,
            now,
          )
          .run();

        this.sendSignal(msg.d.sessionId, {
          t: "session.state",
          d: { sessionId: msg.d.sessionId, status: "ended", reason: msg.d.reason },
        });
        await this.notifyUser(meta.userId, {
          t: "session.state",
          d: {
            deviceId: meta.deviceId,
            sessionId: msg.d.sessionId,
            status: "ended",
            reason: msg.d.reason,
          },
        });
        break;
      }

      case "rtc.offer":
      case "rtc.answer":
      case "rtc.ice": {
        this.sendSignal(msg.d.sessionId, msg);
        break;
      }

      case "rpc.result": {
        const pending = this.pendingRpcs.get(msg.id);
        if (pending) {
          clearTimeout(pending.timer);
          this.pendingRpcs.delete(msg.id);
          pending.resolve(msg.d);
        }
        break;
      }
    }
  }

  private async handleSignalMessage(
    ws: WebSocket,
    meta: SignalAttachment,
    raw: unknown,
  ): Promise<void> {
    const parsed = browserSignalSchema.safeParse(raw);
    if (!parsed.success) {
      ws.send(
        encode({ t: "error", d: { code: "invalid_signal", message: "Invalid signaling frame" } }),
      );
      return;
    }

    const msg = parsed.data;
    if (msg.t === "ping") {
      ws.send(encode({ t: "pong", d: { ts: msg.d.ts, serverTime: new Date().toISOString() } }));
      return;
    }

    if (msg.d.sessionId !== meta.sessionId) {
      ws.send(encode({ t: "error", d: { code: "session_mismatch", message: "Wrong session" } }));
      return;
    }

    const agent = this.getAgentSocket();
    if (!agent) {
      ws.send(encode({ t: "error", d: { code: "device_offline", message: "Device offline" } }));
      return;
    }

    this.sendAgent(agent.ws, msg);
  }

  override async webSocketClose(ws: WebSocket): Promise<void> {
    const meta = ws.deserializeAttachment() as SocketAttachment | null;
    if (meta?.role === ROLE_TAGS.agent) {
      // Only mark offline if no replacement agent socket is open.
      const remaining = this.ctx.getWebSockets(ROLE_TAGS.agent).filter((s) => s !== ws);
      if (remaining.length === 0) {
        await this.markOffline(meta.deviceId, meta.userId, "disconnected");
      }
    }
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    await this.webSocketClose(ws);
  }

  override async alarm(): Promise<void> {
    const meta = await this.ctx.storage.get<{ deviceId: string; userId: string }>("meta");
    if (!meta) return;
    for (const ws of this.ctx.getWebSockets(ROLE_TAGS.agent)) {
      try {
        ws.close(4003, "Heartbeat timeout");
      } catch {
        // Ignore.
      }
    }
    await this.markOffline(meta.deviceId, meta.userId, "heartbeat_timeout");
  }

  private failAllPendingRpcs(code: string, message: string): void {
    for (const [id, pending] of this.pendingRpcs.entries()) {
      clearTimeout(pending.timer);
      pending.resolve({ ok: false, error: { code, message } });
      this.pendingRpcs.delete(id);
    }
  }

  private async markOffline(deviceId: string, userId: string, reason: string): Promise<void> {
    const now = Date.now();
    this.failAllPendingRpcs("device_offline", "Device disconnected");

    const updated = await this.env.DB.prepare(
      "UPDATE devices SET status = 'offline', updated_at = ? WHERE id = ?",
    )
      .bind(now, deviceId)
      .run();

    // If the device was already unpaired/deleted, skip session & event writes to avoid FK violations.
    if ((updated.meta.changes ?? 0) > 0) {
      await this.env.DB.batch([
        this.env.DB.prepare(
          "UPDATE device_sessions SET status = 'ended', ended_at = ?, end_reason = ?, updated_at = ? WHERE device_id = ? AND status IN ('pending', 'active')",
        ).bind(now, reason, now, deviceId),
        this.env.DB.prepare(
          "INSERT INTO connection_events (id, device_id, user_id, session_id, event, ip, detail, created_at) VALUES (?, ?, ?, NULL, 'agent.disconnected', NULL, ?, ?)",
        ).bind(crypto.randomUUID(), deviceId, userId, reason, now),
      ]);
    }

    for (const ws of this.ctx.getWebSockets(ROLE_TAGS.signaling)) {
      const sMeta = ws.deserializeAttachment() as SignalAttachment | null;
      if (sMeta) {
        try {
          ws.send(
            encode({
              t: "session.state",
              d: { sessionId: sMeta.sessionId, status: "ended", reason },
            }),
          );
        } catch {
          // Ignore.
        }
      }
    }

    await this.notifyUser(userId, {
      t: "device.status",
      d: { deviceId, status: "offline", lastSeenAt: new Date(now).toISOString() },
    });
  }
}
