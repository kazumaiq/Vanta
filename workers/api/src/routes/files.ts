import { Hono } from "hono";
import {
  filesDeleteRequestSchema,
  filesDownloadRequestSchema,
  filesListRequestSchema,
  filesMkdirRequestSchema,
  filesRenameRequestSchema,
  filesUploadRequestSchema,
  uuidSchema,
} from "@vanta/contracts";
import { TRANSFER_MAX_BYTES, TRANSFER_PART_SIZE, type RpcMethod } from "@vanta/protocol";
import { safeJsonParse } from "@vanta/shared";
import type { AppEnv, Env } from "../env.ts";
import { requireUser, resolveAuthUser, writeAuditLog } from "../lib/auth.ts";
import { hmacSha256Base64Url, verifyHmacSha256Base64Url } from "../lib/crypto.ts";
import { getClientIp, jsonError, parseJsonBody } from "../lib/http.ts";
import { enforceRateLimit } from "../lib/rate-limit.ts";

export const fileRoutes = new Hono<AppEnv>();

const TRANSFER_TTL_MS = 2 * 3_600_000;
const SIGNED_URL_TTL_SEC = 300;

interface TransferRow {
  id: string;
  session_id: string;
  device_id: string;
  user_id: string;
  direction: "download" | "upload";
  path: string;
  name: string;
  size: number | null;
  status: "pending" | "transferring" | "ready" | "completed" | "failed" | "cancelled";
  r2_key: string;
  upload_id: string | null;
  parts_json: string;
  bytes_transferred: number;
  error: string | null;
  expires_at: number;
  created_at: number;
}

interface StoredPart {
  partNumber: number;
  etag: string;
  size: number;
}

function signingSecret(env: Env): string {
  return env.TRANSFER_SIGNING_SECRET ?? "vanta-dev-signing-secret-change-in-prod";
}

async function signDownloadUrl(env: Env, transferId: string): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + SIGNED_URL_TTL_SEC;
  const sig = await hmacSha256Base64Url(signingSecret(env), `${transferId}:${exp}`);
  return `/api/v1/files/transfers/${transferId}/content?exp=${exp}&sig=${sig}`;
}

async function mapTransfer(env: Env, row: TransferRow) {
  const parts = safeJsonParse<StoredPart[]>(row.parts_json, []);
  const downloadUrl =
    row.direction === "download" && row.status === "ready"
      ? await signDownloadUrl(env, row.id)
      : null;
  return {
    id: row.id,
    direction: row.direction,
    name: row.name,
    path: row.path,
    size: row.size,
    status: row.status,
    bytesTransferred: row.bytes_transferred,
    partSize: TRANSFER_PART_SIZE,
    partsCompleted: parts.map((p) => p.partNumber),
    error: row.error,
    downloadUrl,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

async function assertActiveFileSession(
  env: Env,
  userId: string,
  deviceId: string,
  sessionId: string,
): Promise<boolean> {
  const row = await env.DB.prepare(
    "SELECT id FROM device_sessions WHERE id = ? AND device_id = ? AND user_id = ? AND kind = 'files' AND status = 'active'",
  )
    .bind(sessionId, deviceId, userId)
    .first<{ id: string }>();
  return row !== null;
}

async function callAgentRpc(
  env: Env,
  deviceId: string,
  sessionId: string,
  method: RpcMethod,
  params: Record<string, unknown>,
): Promise<
  { ok: true; result: unknown } | { ok: false; error: { code: string; message: string } }
> {
  const hub = env.DEVICE_HUB.get(env.DEVICE_HUB.idFromName(deviceId));
  const res = await hub.fetch("https://device-hub/internal/rpc", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ method, sessionId, params }),
  });
  return (await res.json()) as
    { ok: true; result: unknown } | { ok: false; error: { code: string; message: string } };
}

fileRoutes.post("/files/list", requireUser, async (c) => {
  const user = c.get("user")!;
  const body = await parseJsonBody(c, filesListRequestSchema);
  if (!body.ok) return body.response;

  const { deviceId, sessionId, path } = body.data;
  if (!(await assertActiveFileSession(c.env, user.id, deviceId, sessionId))) {
    return jsonError(c, 403, "no_active_session", "An approved file session is required");
  }

  if (path === "") {
    const res = await callAgentRpc(c.env, deviceId, sessionId, "files.roots", {});
    if (!res.ok) return jsonError(c, 400, res.error.code, res.error.message);
    const data = res.result as { roots: Array<{ id: string; name: string }> };
    return c.json({ path: "", roots: data.roots ?? [], entries: [] });
  }

  const res = await callAgentRpc(c.env, deviceId, sessionId, "files.list", { path });
  if (!res.ok) return jsonError(c, 400, res.error.code, res.error.message);
  return c.json(res.result);
});

fileRoutes.post("/files/mkdir", requireUser, async (c) => {
  const user = c.get("user")!;
  const body = await parseJsonBody(c, filesMkdirRequestSchema);
  if (!body.ok) return body.response;

  const { deviceId, sessionId, path } = body.data;
  if (!(await assertActiveFileSession(c.env, user.id, deviceId, sessionId))) {
    return jsonError(c, 403, "no_active_session", "An approved file session is required");
  }
  const res = await callAgentRpc(c.env, deviceId, sessionId, "files.mkdir", { path });
  if (!res.ok) return jsonError(c, 400, res.error.code, res.error.message);
  await writeAuditLog(c.env.DB, {
    userId: user.id,
    deviceId,
    action: "files.mkdir",
    ip: getClientIp(c),
    metadata: { path },
  });
  return c.json(res.result, 201);
});

fileRoutes.post("/files/rename", requireUser, async (c) => {
  const user = c.get("user")!;
  const body = await parseJsonBody(c, filesRenameRequestSchema);
  if (!body.ok) return body.response;

  const { deviceId, sessionId, path, newName } = body.data;
  if (!(await assertActiveFileSession(c.env, user.id, deviceId, sessionId))) {
    return jsonError(c, 403, "no_active_session", "An approved file session is required");
  }
  const res = await callAgentRpc(c.env, deviceId, sessionId, "files.rename", { path, newName });
  if (!res.ok) return jsonError(c, 400, res.error.code, res.error.message);
  await writeAuditLog(c.env.DB, {
    userId: user.id,
    deviceId,
    action: "files.rename",
    ip: getClientIp(c),
    metadata: { path, newName },
  });
  return c.json(res.result);
});

fileRoutes.post("/files/delete", requireUser, async (c) => {
  const user = c.get("user")!;
  const body = await parseJsonBody(c, filesDeleteRequestSchema);
  if (!body.ok) return body.response;

  const { deviceId, sessionId, path, recursive } = body.data;
  if (!(await assertActiveFileSession(c.env, user.id, deviceId, sessionId))) {
    return jsonError(c, 403, "no_active_session", "An approved file session is required");
  }
  const res = await callAgentRpc(c.env, deviceId, sessionId, "files.delete", { path, recursive });
  if (!res.ok) return jsonError(c, 400, res.error.code, res.error.message);
  await writeAuditLog(c.env.DB, {
    userId: user.id,
    deviceId,
    action: "files.delete",
    ip: getClientIp(c),
    metadata: { path },
  });
  return c.json(res.result);
});

fileRoutes.post("/files/download", requireUser, async (c) => {
  const user = c.get("user")!;
  const limited = await enforceRateLimit(c, `file-dl:${user.id}`, 60, 600);
  if (limited) return limited;

  const body = await parseJsonBody(c, filesDownloadRequestSchema);
  if (!body.ok) return body.response;

  const { deviceId, sessionId, path } = body.data;
  if (!(await assertActiveFileSession(c.env, user.id, deviceId, sessionId))) {
    return jsonError(c, 403, "no_active_session", "An approved file session is required");
  }

  const transferId = crypto.randomUUID();
  const r2Key = `transfers/${user.id}/${transferId}`;
  const fileName = path.split("/").pop() ?? "download";
  const now = Date.now();

  await c.env.DB.prepare(
    `INSERT INTO file_transfers
       (id, session_id, device_id, user_id, direction, path, name, size, status, r2_key, expires_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'download', ?, ?, NULL, 'pending', ?, ?, ?, ?)`,
  )
    .bind(
      transferId,
      sessionId,
      deviceId,
      user.id,
      path,
      fileName,
      r2Key,
      now + TRANSFER_TTL_MS,
      now,
      now,
    )
    .run();

  const res = await callAgentRpc(c.env, deviceId, sessionId, "files.download", {
    path,
    transferId,
    partSize: TRANSFER_PART_SIZE,
  });

  if (!res.ok) {
    await c.env.DB.prepare(
      "UPDATE file_transfers SET status = 'failed', error = ?, updated_at = ? WHERE id = ?",
    )
      .bind(res.error.message, Date.now(), transferId)
      .run();
    return jsonError(c, 400, res.error.code, res.error.message);
  }

  const meta = res.result as { name?: string; size?: number };
  const size = typeof meta.size === "number" ? meta.size : null;
  let uploadId: string | null = null;
  if (size !== null && size > TRANSFER_PART_SIZE) {
    const mp = await c.env.FILES.createMultipartUpload(r2Key);
    uploadId = mp.uploadId;
  }

  await c.env.DB.prepare(
    "UPDATE file_transfers SET name = ?, size = ?, upload_id = ?, status = 'transferring', updated_at = ? WHERE id = ?",
  )
    .bind(meta.name ?? fileName, size, uploadId, Date.now(), transferId)
    .run();

  const row = await c.env.DB.prepare("SELECT * FROM file_transfers WHERE id = ?")
    .bind(transferId)
    .first<TransferRow>();

  await writeAuditLog(c.env.DB, {
    userId: user.id,
    deviceId,
    action: "files.download_started",
    ip: getClientIp(c),
    metadata: { transferId, path, size },
  });

  return c.json({ transfer: await mapTransfer(c.env, row!) }, 201);
});

fileRoutes.post("/files/upload", requireUser, async (c) => {
  const user = c.get("user")!;
  const limited = await enforceRateLimit(c, `file-ul:${user.id}`, 60, 600);
  if (limited) return limited;

  const body = await parseJsonBody(c, filesUploadRequestSchema);
  if (!body.ok) return body.response;

  const { deviceId, sessionId, path, name, size } = body.data;
  if (size > TRANSFER_MAX_BYTES) {
    return jsonError(c, 413, "file_too_large", "File exceeds maximum transfer size");
  }
  if (!(await assertActiveFileSession(c.env, user.id, deviceId, sessionId))) {
    return jsonError(c, 403, "no_active_session", "An approved file session is required");
  }

  const transferId = crypto.randomUUID();
  const r2Key = `transfers/${user.id}/${transferId}`;
  const now = Date.now();
  let uploadId: string | null = null;
  if (size > TRANSFER_PART_SIZE) {
    const mp = await c.env.FILES.createMultipartUpload(r2Key);
    uploadId = mp.uploadId;
  }

  await c.env.DB.prepare(
    `INSERT INTO file_transfers
       (id, session_id, device_id, user_id, direction, path, name, size, status, r2_key, upload_id, expires_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'upload', ?, ?, ?, 'transferring', ?, ?, ?, ?, ?)`,
  )
    .bind(
      transferId,
      sessionId,
      deviceId,
      user.id,
      path,
      name,
      size,
      r2Key,
      uploadId,
      now + TRANSFER_TTL_MS,
      now,
      now,
    )
    .run();

  const row = await c.env.DB.prepare("SELECT * FROM file_transfers WHERE id = ?")
    .bind(transferId)
    .first<TransferRow>();

  return c.json({ transfer: await mapTransfer(c.env, row!) }, 201);
});

fileRoutes.put("/files/transfers/:id/parts/:partNumber", requireUser, async (c) => {
  const user = c.get("user")!;
  const id = c.req.param("id");
  const partNumber = Number(c.req.param("partNumber"));
  if (!uuidSchema.safeParse(id).success || !Number.isInteger(partNumber) || partNumber < 1) {
    return jsonError(c, 400, "invalid_request", "Invalid transfer or part number");
  }

  const row = await c.env.DB.prepare(
    "SELECT * FROM file_transfers WHERE id = ? AND user_id = ? AND direction = 'upload'",
  )
    .bind(id, user.id)
    .first<TransferRow>();
  if (!row || row.status !== "transferring") {
    return jsonError(c, 404, "not_found", "Active upload transfer not found");
  }

  const bytes = await c.req.arrayBuffer();
  if (bytes.byteLength > TRANSFER_PART_SIZE) {
    return jsonError(c, 413, "part_too_large", "Part exceeds maximum chunk size");
  }

  const parts = safeJsonParse<StoredPart[]>(row.parts_json, []);
  if (row.upload_id) {
    const mp = c.env.FILES.resumeMultipartUpload(row.r2_key, row.upload_id);
    const uploaded = await mp.uploadPart(partNumber, bytes);
    const filtered = parts.filter((p) => p.partNumber !== partNumber);
    filtered.push({ partNumber, etag: uploaded.etag, size: bytes.byteLength });
    const total = filtered.reduce((acc, p) => acc + p.size, 0);
    await c.env.DB.prepare(
      "UPDATE file_transfers SET parts_json = ?, bytes_transferred = ?, updated_at = ? WHERE id = ?",
    )
      .bind(JSON.stringify(filtered), total, Date.now(), id)
      .run();
  } else {
    const obj = await c.env.FILES.put(row.r2_key, bytes);
    const nextParts: StoredPart[] = [
      { partNumber: 1, etag: obj?.etag ?? "", size: bytes.byteLength },
    ];
    await c.env.DB.prepare(
      "UPDATE file_transfers SET parts_json = ?, bytes_transferred = ?, updated_at = ? WHERE id = ?",
    )
      .bind(JSON.stringify(nextParts), bytes.byteLength, Date.now(), id)
      .run();
  }

  return c.json({ partNumber, received: bytes.byteLength });
});

fileRoutes.post("/files/transfers/:id/complete", requireUser, async (c) => {
  const user = c.get("user")!;
  const id = c.req.param("id");
  const row = await c.env.DB.prepare(
    "SELECT * FROM file_transfers WHERE id = ? AND user_id = ? AND direction = 'upload'",
  )
    .bind(id, user.id)
    .first<TransferRow>();
  if (!row || row.status !== "transferring") {
    return jsonError(c, 404, "not_found", "Upload transfer not found");
  }

  if (row.upload_id) {
    const parts = safeJsonParse<StoredPart[]>(row.parts_json, []).sort(
      (a, b) => a.partNumber - b.partNumber,
    );
    const mp = c.env.FILES.resumeMultipartUpload(row.r2_key, row.upload_id);
    await mp.complete(parts.map((p) => ({ partNumber: p.partNumber, etag: p.etag })));
  }

  const res = await callAgentRpc(c.env, row.device_id, row.session_id, "files.upload", {
    path: row.path,
    name: row.name,
    transferId: row.id,
    size: row.bytes_transferred,
  });

  if (!res.ok) {
    await c.env.DB.prepare(
      "UPDATE file_transfers SET status = 'failed', error = ?, updated_at = ? WHERE id = ?",
    )
      .bind(res.error.message, Date.now(), id)
      .run();
    return jsonError(c, 400, res.error.code, res.error.message);
  }

  await c.env.DB.prepare("UPDATE file_transfers SET status = 'ready', updated_at = ? WHERE id = ?")
    .bind(Date.now(), id)
    .run();

  const updated = await c.env.DB.prepare("SELECT * FROM file_transfers WHERE id = ?")
    .bind(id)
    .first<TransferRow>();
  return c.json({ transfer: await mapTransfer(c.env, updated!) });
});

fileRoutes.get("/files/transfers/:id", requireUser, async (c) => {
  const user = c.get("user")!;
  const id = c.req.param("id");
  const row = await c.env.DB.prepare("SELECT * FROM file_transfers WHERE id = ? AND user_id = ?")
    .bind(id, user.id)
    .first<TransferRow>();
  if (!row) return jsonError(c, 404, "not_found", "Transfer not found");
  return c.json({ transfer: await mapTransfer(c.env, row) });
});

fileRoutes.get("/files/transfers/:id/content", async (c) => {
  const id = c.req.param("id");
  if (!uuidSchema.safeParse(id).success) {
    return jsonError(c, 400, "invalid_id", "Invalid transfer ID");
  }

  const exp = c.req.query("exp");
  const sig = c.req.query("sig");
  let authorizedUserId: string | null = null;

  if (exp && sig) {
    const expNum = Number(exp);
    if (!Number.isFinite(expNum) || expNum < Math.floor(Date.now() / 1000)) {
      return jsonError(c, 401, "expired_url", "Download link has expired");
    }
    const valid = await verifyHmacSha256Base64Url(signingSecret(c.env), `${id}:${exp}`, sig);
    if (!valid) return jsonError(c, 401, "invalid_signature", "Invalid download signature");
  } else {
    const user = await resolveAuthUser(c);
    if (!user) return jsonError(c, 401, "unauthenticated", "Sign in to download");
    authorizedUserId = user.id;
  }

  const row = await c.env.DB.prepare("SELECT * FROM file_transfers WHERE id = ?")
    .bind(id)
    .first<TransferRow>();
  if (!row || (authorizedUserId && row.user_id !== authorizedUserId)) {
    return jsonError(c, 404, "not_found", "Transfer not found");
  }
  if (row.status !== "ready" && row.status !== "completed") {
    return jsonError(c, 409, "not_ready", "Transfer is not ready yet");
  }

  const obj = await c.env.FILES.get(row.r2_key);
  if (!obj) return jsonError(c, 404, "not_found", "Transfer payload has expired");

  const safeName = row.name.replace(/["\\\r\n]/g, "_");
  return new Response(obj.body, {
    status: 200,
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": `attachment; filename="${safeName}"`,
      "Content-Length": String(obj.size),
      "Cache-Control": "private, no-store",
    },
  });
});

fileRoutes.delete("/files/transfers/:id", requireUser, async (c) => {
  const user = c.get("user")!;
  const id = c.req.param("id");
  const row = await c.env.DB.prepare("SELECT * FROM file_transfers WHERE id = ? AND user_id = ?")
    .bind(id, user.id)
    .first<TransferRow>();
  if (!row) return jsonError(c, 404, "not_found", "Transfer not found");

  if (row.upload_id) {
    const mp = c.env.FILES.resumeMultipartUpload(row.r2_key, row.upload_id);
    await mp.abort().catch(() => {});
  }
  await c.env.FILES.delete(row.r2_key).catch(() => {});
  await c.env.DB.prepare(
    "UPDATE file_transfers SET status = 'cancelled', updated_at = ? WHERE id = ?",
  )
    .bind(Date.now(), id)
    .run();

  await callAgentRpc(c.env, row.device_id, row.session_id, "transfer.cancel", {
    transferId: id,
  }).catch(() => {});

  return c.body(null, 204);
});
