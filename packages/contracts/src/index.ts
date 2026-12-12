/**
 * VANTA HTTP API contracts (v1). Shared by the Worker (validation) and the web app (types).
 */
import { z } from "zod";
import {
  capabilitiesSchema,
  deviceInfoSchema,
  diskMetricSchema,
  iceServerSchema,
  sessionKindSchema,
  telemetryExtrasSchema,
} from "@vanta/protocol";

export * from "./openapi.ts";

export const API_PREFIX = "/api/v1";

// ---------------------------------------------------------------- primitives

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .pipe(z.email({ message: "Enter a valid email address" }));

export const passwordSchema = z
  .string()
  .min(10, "Use at least 10 characters")
  .max(128, "Use at most 128 characters")
  .refine((p) => /[a-zA-Z]/.test(p) && /[0-9]/.test(p), "Use letters and numbers");

export const nameSchema = z.string().trim().min(1, "Enter your name").max(80);
export const uuidSchema = z.string().uuid();

/** Pairing code alphabet: no 0/O, 1/I/L, U to avoid confusion. */
export const PAIRING_ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ";
export const PAIRING_CODE_LENGTH = 8;
export const PAIRING_CODE_TTL_SEC = 600;

export function normalizePairingCode(input: string): string {
  return input.replace(/[\s-]/g, "").toUpperCase();
}

export const pairingCodeSchema = z
  .string()
  .transform(normalizePairingCode)
  .pipe(
    z
      .string()
      .length(PAIRING_CODE_LENGTH)
      .regex(new RegExp(`^[${PAIRING_ALPHABET}]+$`), "Invalid pairing code"),
  );

function hasControlChars(str: string): boolean {
  for (let i = 0; i < str.length; i++) {
    if (str.charCodeAt(i) < 0x20) return true;
  }
  return false;
}

/** Virtual agent path "<rootId>/<relative>" – validated again on the device. */
export const virtualPathSchema = z
  .string()
  .min(1)
  .max(1024)
  .refine((p) => !p.split(/[\\/]/).some((s) => s === ".." || s === "."), "Invalid path")
  .refine((p) => !hasControlChars(p), "Invalid path");

export const fileNameSchema = z
  .string()
  .min(1)
  .max(255)
  .refine(
    (n) => !/[\\/:*?"<>|]/.test(n) && !hasControlChars(n) && n !== "." && n !== "..",
    "Invalid name",
  );

// ---------------------------------------------------------------- auth

export const registerRequestSchema = z.object({
  email: emailSchema,
  name: nameSchema,
  password: passwordSchema,
});
export type RegisterRequest = z.infer<typeof registerRequestSchema>;

export const loginRequestSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(128),
});
export type LoginRequest = z.infer<typeof loginRequestSchema>;

export const userSchema = z.object({
  id: uuidSchema,
  email: z.string(),
  name: z.string(),
  createdAt: z.string(),
});
export type User = z.infer<typeof userSchema>;

export const authResponseSchema = z.object({ user: userSchema });

export const updateAccountRequestSchema = z.object({ name: nameSchema });
export const changePasswordRequestSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: passwordSchema,
});
export const deleteAccountRequestSchema = z.object({ password: z.string().min(1).max(128) });

export const authSessionSchema = z.object({
  id: z.string(),
  current: z.boolean(),
  createdAt: z.string(),
  lastActiveAt: z.string(),
  expiresAt: z.string(),
  ip: z.string().nullable(),
  userAgent: z.string().nullable(),
});
export type AuthSession = z.infer<typeof authSessionSchema>;

export const auditLogSchema = z.object({
  id: z.string(),
  action: z.string(),
  deviceId: z.string().nullable(),
  ip: z.string().nullable(),
  userAgent: z.string().nullable(),
  metadata: z.record(z.string(), z.unknown()),
  createdAt: z.string(),
});
export type AuditLog = z.infer<typeof auditLogSchema>;

// ---------------------------------------------------------------- devices

export const deviceMetricsPointSchema = z.object({
  recordedAt: z.string(),
  cpuPercent: z.number(),
  memoryUsedBytes: z.number(),
  memoryTotalBytes: z.number(),
  diskUsedBytes: z.number(),
  diskTotalBytes: z.number(),
  disks: z.array(diskMetricSchema),
  networkOnline: z.boolean(),
  uptimeSec: z.number(),
  extras: telemetryExtrasSchema.nullable().optional(),
});
export type DeviceMetricsPoint = z.infer<typeof deviceMetricsPointSchema>;

export const deviceSchema = z.object({
  id: uuidSchema,
  name: z.string(),
  hostname: z.string(),
  osName: z.string(),
  osVersion: z.string(),
  osBuild: z.string().nullable(),
  architecture: z.string(),
  cpuModel: z.string(),
  cpuCores: z.number(),
  cpuLogicalProcessors: z.number(),
  memoryTotalBytes: z.number(),
  disks: z.array(diskMetricSchema),
  agentVersion: z.string(),
  status: z.enum(["online", "offline"]),
  capabilities: capabilitiesSchema,
  lastSeenAt: z.string().nullable(),
  pairedAt: z.string(),
  latestMetrics: deviceMetricsPointSchema.nullable(),
});
export type Device = z.infer<typeof deviceSchema>;

export const renameDeviceRequestSchema = z.object({ name: z.string().trim().min(1).max(80) });

export const pairingCodeResponseSchema = z.object({
  code: z.string(),
  expiresAt: z.string(),
});
export type PairingCodeResponse = z.infer<typeof pairingCodeResponseSchema>;

export const pairCompleteRequestSchema = z.object({
  code: pairingCodeSchema,
  device: deviceInfoSchema,
});
export type PairCompleteRequest = z.infer<typeof pairCompleteRequestSchema>;

export const pairCompleteResponseSchema = z.object({
  deviceId: uuidSchema,
  deviceName: z.string(),
  credential: z.string(),
  account: z.object({ email: z.string() }),
});

export const metricsQuerySchema = z.object({
  range: z.enum(["1h", "6h", "24h", "7d"]).default("1h"),
});
export type MetricsRange = z.infer<typeof metricsQuerySchema>["range"];

export const metricsResponseSchema = z.object({
  range: z.string(),
  bucketSec: z.number(),
  points: z.array(deviceMetricsPointSchema),
});

export const connectionEventSchema = z.object({
  id: z.string(),
  deviceId: z.string(),
  deviceName: z.string().optional(),
  sessionId: z.string().nullable(),
  event: z.string(),
  ip: z.string().nullable(),
  detail: z.string().nullable(),
  createdAt: z.string(),
});
export type ConnectionEvent = z.infer<typeof connectionEventSchema>;

export const historyQuerySchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export const historyResponseSchema = z.object({
  events: z.array(connectionEventSchema),
  nextCursor: z.string().nullable(),
});

// ---------------------------------------------------------------- sessions

export const createSessionRequestSchema = z.object({
  deviceId: uuidSchema,
  kind: sessionKindSchema,
});

export const deviceSessionSchema = z.object({
  id: uuidSchema,
  deviceId: uuidSchema,
  kind: sessionKindSchema,
  status: z.enum(["pending", "active", "denied", "ended", "expired"]),
  createdAt: z.string(),
  expiresAt: z.string(),
  acceptedAt: z.string().nullable(),
  endedAt: z.string().nullable(),
  endReason: z.string().nullable(),
});
export type DeviceSession = z.infer<typeof deviceSessionSchema>;

export const createSessionResponseSchema = z.object({
  session: deviceSessionSchema,
  iceServers: z.array(iceServerSchema),
});

// ---------------------------------------------------------------- files

const fileSessionBase = { deviceId: uuidSchema, sessionId: uuidSchema };

export const fileEntrySchema = z.object({
  name: z.string(),
  type: z.enum(["file", "dir"]),
  size: z.number().nullable(),
  modifiedAt: z.string().nullable(),
});
export type FileEntry = z.infer<typeof fileEntrySchema>;

export const filesListRequestSchema = z.object({
  ...fileSessionBase,
  path: z.union([virtualPathSchema, z.literal("")]),
});
export const filesListResponseSchema = z.object({
  path: z.string(),
  roots: z.array(z.object({ id: z.string(), name: z.string() })).optional(),
  entries: z.array(fileEntrySchema),
});
export type FilesListResponse = z.infer<typeof filesListResponseSchema>;

export const filesMkdirRequestSchema = z.object({ ...fileSessionBase, path: virtualPathSchema });
export const filesRenameRequestSchema = z.object({
  ...fileSessionBase,
  path: virtualPathSchema,
  newName: fileNameSchema,
});
export const filesDeleteRequestSchema = z.object({
  ...fileSessionBase,
  path: virtualPathSchema,
  recursive: z.boolean().default(false),
});
export const filesDownloadRequestSchema = z.object({ ...fileSessionBase, path: virtualPathSchema });
export const filesUploadRequestSchema = z.object({
  ...fileSessionBase,
  path: virtualPathSchema,
  name: fileNameSchema,
  size: z.number().int().nonnegative(),
});

export const transferSchema = z.object({
  id: uuidSchema,
  direction: z.enum(["download", "upload"]),
  name: z.string(),
  path: z.string(),
  size: z.number().nullable(),
  status: z.enum(["pending", "transferring", "ready", "completed", "failed", "cancelled"]),
  bytesTransferred: z.number(),
  partSize: z.number(),
  partsCompleted: z.array(z.number()),
  error: z.string().nullable(),
  downloadUrl: z.string().nullable(),
  createdAt: z.string(),
});
export type Transfer = z.infer<typeof transferSchema>;

// ---------------------------------------------------------------- errors

export const errorResponseSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    issues: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
  }),
});
export type ErrorResponse = z.infer<typeof errorResponseSchema>;
