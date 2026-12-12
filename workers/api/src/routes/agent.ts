import { Hono } from "hono";
import { TRANSFER_PART_SIZE } from "@vanta/protocol";
import { safeJsonParse } from "@vanta/shared";
import type { AppEnv } from "../env.ts";
import { requireDevice, writeAuditLog } from "../lib/auth.ts";
import { generateDeviceCredential, sha256Hex } from "../lib/crypto.ts";
import { getClientIp, jsonError } from "../lib/http.ts";

export const agentRoutes = new Hono<AppEnv>();

interface TransferRow {
  id: string;
  device_id: string;
  user_id: string;
  direction: "download" | "upload";
  status: string;
  r2_key: string;
  upload_id: string | null;
  parts_json: string;
  bytes_transferred: number;
}

interface StoredPart {
  partNumber: number;
  etag: string;
  size: number;
}

agentRoutes.post("/agent/credentials/rotate", requireDevice, async (c) => {
  const dev = c.get("device")!;
  const next = generateDeviceCredential();
  const nextHash = await sha256Hex(next.secret);
  const now = Date.now();

  await c.env.DB.batch([
    c.env.DB.prepare(
      "UPDATE device_credentials SET revoked_at = ?, updated_at = ? WHERE id = ?",
    ).bind(now, now, dev.credentialId),
    c.env.DB.prepare(
      "INSERT INTO device_credentials (id, device_id, secret_hash, created_at, updated_at, rotated_from) VALUES (?, ?, ?, ?, ?, ?)",
    ).bind(next.credentialId, dev.deviceId, nextHash, now, now, dev.credentialId),
  ]);

  await writeAuditLog(c.env.DB, {
    userId: dev.userId,
    deviceId: dev.deviceId,
    action: "device.credential_rotated",
    ip: getClientIp(c),
  });

  return c.json({ credential: next.token });
});

agentRoutes.post("/agent/unpair", requireDevice, async (c) => {
  const dev = c.get("device")!;
  const hub = c.env.DEVICE_HUB.get(c.env.DEVICE_HUB.idFromName(dev.deviceId));
  await hub
    .fetch("https://device-hub/internal/revoke", {
      method: "POST",
      body: JSON.stringify({ reason: "unpaired_by_agent" }),
    })
    .catch(() => {});

  await c.env.DB.prepare("DELETE FROM devices WHERE id = ?").bind(dev.deviceId).run();

  const userHub = c.env.USER_HUB.get(c.env.USER_HUB.idFromName(dev.userId));
  await userHub
    .fetch("https://user-hub/broadcast", {
      method: "POST",
      body: JSON.stringify({ t: "device.removed", d: { deviceId: dev.deviceId } }),
    })
    .catch(() => {});

  await writeAuditLog(c.env.DB, {
    userId: dev.userId,
    action: "device.unpaired_from_agent",
    ip: getClientIp(c),
    metadata: { deviceId: dev.deviceId },
  });

  return c.body(null, 204);
});

agentRoutes.put("/agent/transfers/:id/parts/:partNumber", requireDevice, async (c) => {
  const dev = c.get("device")!;
  const id = c.req.param("id");
  const partNumber = Number(c.req.param("partNumber"));
  if (!Number.isInteger(partNumber) || partNumber < 1) {
    return jsonError(c, 400, "invalid_part", "Invalid part number");
  }

  const row = await c.env.DB.prepare(
    "SELECT * FROM file_transfers WHERE id = ? AND device_id = ? AND direction = 'download'",
  )
    .bind(id, dev.deviceId)
    .first<TransferRow>();
  if (!row || row.status !== "transferring") {
    return jsonError(c, 404, "not_found", "Active download transfer not found");
  }

  const bytes = await c.req.arrayBuffer();
  if (bytes.byteLength > TRANSFER_PART_SIZE) {
    return jsonError(c, 413, "part_too_large", "Part exceeds maximum size");
  }

  const parts = safeJsonParse<StoredPart[]>(row.parts_json, []);
  let total = bytes.byteLength;
  if (row.upload_id) {
    const mp = c.env.FILES.resumeMultipartUpload(row.r2_key, row.upload_id);
    const up = await mp.uploadPart(partNumber, bytes);
    const filtered = parts.filter((p) => p.partNumber !== partNumber);
    filtered.push({ partNumber, etag: up.etag, size: bytes.byteLength });
    total = filtered.reduce((acc, p) => acc + p.size, 0);
    await c.env.DB.prepare(
      "UPDATE file_transfers SET parts_json = ?, bytes_transferred = ?, updated_at = ? WHERE id = ?",
    )
      .bind(JSON.stringify(filtered), total, Date.now(), id)
      .run();
  } else {
    const obj = await c.env.FILES.put(row.r2_key, bytes);
    await c.env.DB.prepare(
      "UPDATE file_transfers SET parts_json = ?, bytes_transferred = ?, updated_at = ? WHERE id = ?",
    )
      .bind(
        JSON.stringify([{ partNumber: 1, etag: obj?.etag ?? "", size: bytes.byteLength }]),
        total,
        Date.now(),
        id,
      )
      .run();
  }

  const userHub = c.env.USER_HUB.get(c.env.USER_HUB.idFromName(dev.userId));
  await userHub
    .fetch("https://user-hub/broadcast", {
      method: "POST",
      body: JSON.stringify({
        t: "transfer.state",
        d: { transferId: id, status: "transferring", bytes: total },
      }),
    })
    .catch(() => {});

  return c.json({ partNumber, received: bytes.byteLength });
});

agentRoutes.post("/agent/transfers/:id/complete", requireDevice, async (c) => {
  const dev = c.get("device")!;
  const id = c.req.param("id");
  const row = await c.env.DB.prepare("SELECT * FROM file_transfers WHERE id = ? AND device_id = ?")
    .bind(id, dev.deviceId)
    .first<TransferRow>();
  if (!row) return jsonError(c, 404, "not_found", "Transfer not found");

  if (row.direction === "download" && row.upload_id) {
    const parts = safeJsonParse<StoredPart[]>(row.parts_json, []).sort(
      (a, b) => a.partNumber - b.partNumber,
    );
    const mp = c.env.FILES.resumeMultipartUpload(row.r2_key, row.upload_id);
    await mp.complete(parts.map((p) => ({ partNumber: p.partNumber, etag: p.etag })));
  }

  const nextStatus = row.direction === "download" ? "ready" : "completed";
  await c.env.DB.prepare("UPDATE file_transfers SET status = ?, updated_at = ? WHERE id = ?")
    .bind(nextStatus, Date.now(), id)
    .run();

  // For uploads, delete the temporary R2 object once the agent confirms write.
  if (row.direction === "upload") {
    await c.env.FILES.delete(row.r2_key).catch(() => {});
  }

  const userHub = c.env.USER_HUB.get(c.env.USER_HUB.idFromName(dev.userId));
  await userHub
    .fetch("https://user-hub/broadcast", {
      method: "POST",
      body: JSON.stringify({
        t: "transfer.state",
        d: { transferId: id, status: nextStatus, bytes: row.bytes_transferred },
      }),
    })
    .catch(() => {});

  return c.json({ status: nextStatus });
});

agentRoutes.post("/agent/transfers/:id/fail", requireDevice, async (c) => {
  const dev = c.get("device")!;
  const id = c.req.param("id");
  const body = (await c.req.json().catch(() => ({ error: "Transfer failed" }))) as {
    error?: string;
  };
  const row = await c.env.DB.prepare("SELECT * FROM file_transfers WHERE id = ? AND device_id = ?")
    .bind(id, dev.deviceId)
    .first<TransferRow>();
  if (!row) return jsonError(c, 404, "not_found", "Transfer not found");

  if (row.upload_id) {
    const mp = c.env.FILES.resumeMultipartUpload(row.r2_key, row.upload_id);
    await mp.abort().catch(() => {});
  }
  await c.env.FILES.delete(row.r2_key).catch(() => {});

  await c.env.DB.prepare(
    "UPDATE file_transfers SET status = 'failed', error = ?, updated_at = ? WHERE id = ?",
  )
    .bind(String(body.error ?? "Transfer failed").slice(0, 500), Date.now(), id)
    .run();

  return c.json({ status: "failed" });
});

agentRoutes.get("/agent/transfers/:id/content", requireDevice, async (c) => {
  const dev = c.get("device")!;
  const id = c.req.param("id");
  const row = await c.env.DB.prepare(
    "SELECT * FROM file_transfers WHERE id = ? AND device_id = ? AND direction = 'upload'",
  )
    .bind(id, dev.deviceId)
    .first<TransferRow>();
  if (!row) return jsonError(c, 404, "not_found", "Upload transfer not found");

  const rangeHeader = c.req.header("Range");
  let offset = 0;
  if (rangeHeader) {
    const m = /^bytes=(\d+)-$/.exec(rangeHeader);
    if (m) offset = Number(m[1]);
  }

  const obj =
    offset > 0
      ? await c.env.FILES.get(row.r2_key, { range: { offset } })
      : await c.env.FILES.get(row.r2_key);
  if (!obj) return jsonError(c, 404, "not_found", "Upload payload missing");

  return new Response(obj.body, {
    status: offset > 0 ? 206 : 200,
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Length": String(obj.size - offset),
      "Accept-Ranges": "bytes",
    },
  });
});
