/**
 * VANTA real-time wire protocol.
 *
 * All WebSocket frames are UTF-8 JSON text frames using a compact envelope:
 *   { "t": <type>, "id"?: <request id>, "d"?: <payload> }
 *
 * The Windows agent implements the same contract in C#
 * (apps/windows-agent/src/Vanta.Agent.Core/Protocol). Any change here must be
 * mirrored there and covered by tests on both sides.
 */
import { z } from "zod";

export const PROTOCOL_VERSION = 1;
export const HEARTBEAT_INTERVAL_SEC = 30;
/** A device is considered offline when no heartbeat arrived within this window. */
export const HEARTBEAT_TIMEOUT_SEC = 95;
/** Size of a single file transfer part (R2 multipart minimum is 5 MiB). */
export const TRANSFER_PART_SIZE = 8 * 1024 * 1024;
/** Maximum size of a single file transfer. */
export const TRANSFER_MAX_BYTES = 4 * 1024 * 1024 * 1024;
/** Maximum WebSocket frame we accept from any client. */
export const MAX_FRAME_BYTES = 256 * 1024;
/** Timeout for an RPC call from the server to an agent. */
export const AGENT_RPC_TIMEOUT_MS = 15_000;

// ---------------------------------------------------------------------------
// Shared payloads
// ---------------------------------------------------------------------------

const nonNeg = z.number().finite().nonnegative();

export const diskMetricSchema = z.object({
  name: z.string().min(1).max(64),
  label: z.string().max(128).optional(),
  totalBytes: nonNeg,
  freeBytes: nonNeg,
});
export type DiskMetric = z.infer<typeof diskMetricSchema>;

export const networkInterfaceSchema = z.object({
  name: z.string().max(256),
  type: z.string().max(64),
  speedMbps: nonNeg.optional(),
});

export const telemetryExtrasSchema = z.object({
  temperatureC: z.number().finite().min(-40).max(150).nullable().optional(),
  batteryPercent: z.number().finite().min(0).max(100).nullable().optional(),
  isCharging: z.boolean().nullable().optional(),
  powerSource: z.enum(["ac", "battery", "unknown"]).optional(),
  gpuName: z.string().max(256).nullable().optional(),
  processCount: z.number().int().nonnegative().max(100_000).nullable().optional(),
  localIp: z.string().max(64).nullable().optional(),
});
export type TelemetryExtras = z.infer<typeof telemetryExtrasSchema>;

export const metricsSchema = z.object({
  cpuPercent: z.number().finite().min(0).max(100),
  memoryUsedBytes: nonNeg,
  memoryTotalBytes: nonNeg,
  disks: z.array(diskMetricSchema).max(32),
  network: z.object({
    online: z.boolean(),
    interfaces: z.array(networkInterfaceSchema).max(32).optional(),
  }),
  uptimeSec: nonNeg,
  collectedAt: z.string().datetime({ offset: true }),
  extras: telemetryExtrasSchema.optional(),
});
export type Metrics = z.infer<typeof metricsSchema>;

export const deviceInfoSchema = z.object({
  hostname: z.string().min(1).max(255),
  osName: z.string().max(128),
  osVersion: z.string().max(64),
  osBuild: z.string().max(64).optional(),
  architecture: z.string().max(32),
  cpuModel: z.string().max(256),
  cpuCores: z.number().int().positive().max(4096),
  cpuLogicalProcessors: z.number().int().positive().max(4096),
  memoryTotalBytes: nonNeg,
  disks: z.array(diskMetricSchema).max(32),
  agentVersion: z.string().min(1).max(32),
});
export type DeviceInfo = z.infer<typeof deviceInfoSchema>;

/**
 * Capabilities are controlled exclusively by the computer owner in the agent UI.
 * Both default to `false`; the server never enables them remotely.
 */
export const capabilitiesSchema = z.object({
  remoteDesktop: z.boolean(),
  files: z.boolean(),
  unattended: z.boolean().optional(),
});
export type Capabilities = z.infer<typeof capabilitiesSchema>;

export const sessionKindSchema = z.enum(["desktop", "files"]);
export type SessionKind = z.infer<typeof sessionKindSchema>;

export const iceServerSchema = z.object({
  urls: z.union([z.string(), z.array(z.string())]),
  username: z.string().optional(),
  credential: z.string().optional(),
});
export type IceServer = z.infer<typeof iceServerSchema>;

export const sdpSchema = z.object({
  sessionId: z.string().uuid(),
  sdp: z
    .string()
    .min(1)
    .max(64 * 1024),
});
export const iceCandidateSchema = z.object({
  sessionId: z.string().uuid(),
  candidate: z.string().max(4096).nullable(),
  sdpMid: z.string().max(64).nullable().optional(),
  sdpMLineIndex: z.number().int().min(0).max(64).nullable().optional(),
});

export const rpcErrorSchema = z.object({
  code: z.string().max(64),
  message: z.string().max(1024),
});
export type RpcError = z.infer<typeof rpcErrorSchema>;

// ---------------------------------------------------------------------------
// Agent -> server
// ---------------------------------------------------------------------------

export const agentMessageSchema = z.discriminatedUnion("t", [
  z.object({
    t: z.literal("hello"),
    d: z.object({
      protocol: z.number().int(),
      device: deviceInfoSchema,
      capabilities: capabilitiesSchema,
    }),
  }),
  z.object({ t: z.literal("heartbeat"), d: metricsSchema }),
  z.object({ t: z.literal("capabilities"), d: capabilitiesSchema }),
  z.object({
    t: z.literal("session.response"),
    d: z.object({
      sessionId: z.string().uuid(),
      accepted: z.boolean(),
      reason: z.string().max(256).optional(),
    }),
  }),
  z.object({
    t: z.literal("session.ended"),
    d: z.object({ sessionId: z.string().uuid(), reason: z.string().max(256) }),
  }),
  z.object({ t: z.literal("rtc.answer"), d: sdpSchema }),
  z.object({ t: z.literal("rtc.offer"), d: sdpSchema }),
  z.object({ t: z.literal("rtc.ice"), d: iceCandidateSchema }),
  z.object({
    t: z.literal("rpc.result"),
    id: z.string().min(1).max(64),
    d: z.union([
      z.object({ ok: z.literal(true), result: z.unknown() }),
      z.object({ ok: z.literal(false), error: rpcErrorSchema }),
    ]),
  }),
]);
export type AgentMessage = z.infer<typeof agentMessageSchema>;

// ---------------------------------------------------------------------------
// Server -> agent
// ---------------------------------------------------------------------------

export const rpcMethodSchema = z.enum([
  "files.roots",
  "files.list",
  "files.mkdir",
  "files.rename",
  "files.delete",
  "files.download",
  "files.upload",
  "transfer.cancel",
]);
export type RpcMethod = z.infer<typeof rpcMethodSchema>;

export type ServerToAgentMessage =
  | {
      t: "welcome";
      d: { deviceId: string; serverTime: string; heartbeatIntervalSec: number };
    }
  | { t: "ack"; d: { serverTime: string } }
  | {
      t: "session.request";
      d: {
        sessionId: string;
        kind: SessionKind;
        requestedBy: { email: string; name: string };
        ip: string | null;
        userAgent: string | null;
        iceServers: IceServer[];
        expiresAt: string;
      };
    }
  | { t: "session.cancel"; d: { sessionId: string; reason: string } }
  | { t: "rtc.offer"; d: z.infer<typeof sdpSchema> }
  | { t: "rtc.answer"; d: z.infer<typeof sdpSchema> }
  | { t: "rtc.ice"; d: z.infer<typeof iceCandidateSchema> }
  | {
      t: "rpc";
      id: string;
      d: { method: RpcMethod; sessionId: string; params: Record<string, unknown> };
    }
  | { t: "device.revoked"; d: { reason: string } }
  | { t: "error"; d: RpcError };

// ---------------------------------------------------------------------------
// Browser <-> server (signaling and dashboard sockets)
// ---------------------------------------------------------------------------

export const browserSignalSchema = z.discriminatedUnion("t", [
  z.object({ t: z.literal("rtc.offer"), d: sdpSchema }),
  z.object({ t: z.literal("rtc.answer"), d: sdpSchema }),
  z.object({ t: z.literal("rtc.ice"), d: iceCandidateSchema }),
  z.object({ t: z.literal("ping"), d: z.object({ ts: z.number() }) }),
]);
export type BrowserSignal = z.infer<typeof browserSignalSchema>;

export type SessionStatus = "pending" | "active" | "denied" | "ended" | "expired";

export type SignalingServerMessage =
  | { t: "session.state"; d: { sessionId: string; status: SessionStatus; reason?: string } }
  | { t: "rtc.offer"; d: z.infer<typeof sdpSchema> }
  | { t: "rtc.answer"; d: z.infer<typeof sdpSchema> }
  | { t: "rtc.ice"; d: z.infer<typeof iceCandidateSchema> }
  | { t: "pong"; d: { ts: number; serverTime: string } }
  | { t: "error"; d: RpcError };

export type DeviceStatus = "online" | "offline";

export type DashboardEvent =
  | {
      t: "device.status";
      d: { deviceId: string; status: DeviceStatus; lastSeenAt: string | null };
    }
  | { t: "device.metrics"; d: { deviceId: string; metrics: Metrics } }
  | { t: "device.capabilities"; d: { deviceId: string; capabilities: Capabilities } }
  | { t: "device.removed"; d: { deviceId: string } }
  | {
      t: "session.state";
      d: { deviceId: string; sessionId: string; status: SessionStatus; reason?: string };
    }
  | { t: "transfer.state"; d: { transferId: string; status: string; bytes: number } };

// ---------------------------------------------------------------------------
// Remote desktop data channel ("input") messages, browser -> agent.
// Coordinates are normalised to the captured screen: 0..1.
// ---------------------------------------------------------------------------

export type InputMessage =
  | { t: "mm"; x: number; y: number }
  | { t: "md"; b: 0 | 1 | 2; x: number; y: number }
  | { t: "mu"; b: 0 | 1 | 2; x: number; y: number }
  | { t: "wh"; dx: number; dy: number }
  | { t: "kd"; code: string; key: string }
  | { t: "ku"; code: string; key: string }
  | { t: "txt"; s: string }
  | { t: "ping"; ts: number }
  | { t: "q"; preset: "auto" | "high" | "balanced" | "low" };

export type AgentDataMessage =
  | { t: "screen"; w: number; h: number }
  | { t: "pong"; ts: number }
  | {
      t: "stats";
      fps: number;
      encodeMs: number;
      bitrateKbps: number;
      width: number;
      height: number;
    };

export const ROLE_TAGS = {
  agent: "agent",
  signaling: "signal",
  dashboard: "dash",
} as const;

export function encode(msg: unknown): string {
  return JSON.stringify(msg);
}

export function safeParseJson(raw: string | ArrayBuffer): unknown {
  if (typeof raw !== "string") return undefined;
  if (raw.length > MAX_FRAME_BYTES) return undefined;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return undefined;
  }
}

/** Exponential backoff with full jitter, mirrored by the Windows agent. */
export function backoffDelayMs(
  attempt: number,
  baseMs = 1000,
  maxMs = 60_000,
  random: () => number = Math.random,
): number {
  const exp = Math.min(maxMs, baseMs * 2 ** Math.max(0, attempt));
  return Math.round(exp / 2 + random() * (exp / 2));
}
