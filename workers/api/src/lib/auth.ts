import type { Context, MiddlewareHandler } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { AppEnv, AuthDevice, AuthUser } from "../env.ts";
import { generateSessionToken, parseDeviceCredential, sha256Hex } from "./crypto.ts";
import { getClientIp, getUserAgent, isHttpsRequest, jsonError } from "./http.ts";
import { constantTimeEqual } from "@vanta/shared";

export const SESSION_COOKIE_NAME = "vanta_session";

function sessionTtlMs(env: AppEnv["Bindings"]): number {
  const days = Number(env.SESSION_TTL_DAYS ?? "14");
  const safeDays = Number.isFinite(days) && days >= 1 && days <= 90 ? days : 14;
  return safeDays * 86_400_000;
}

export async function createAuthSession(
  c: Context<AppEnv>,
  userId: string,
): Promise<{ sessionId: string; expiresAt: number }> {
  const token = generateSessionToken();
  const sessionId = await sha256Hex(token);
  const now = Date.now();
  const expiresAt = now + sessionTtlMs(c.env);

  await c.env.DB.prepare(
    "INSERT INTO auth_sessions (id, user_id, created_at, updated_at, expires_at, ip, user_agent) VALUES (?, ?, ?, ?, ?, ?, ?)",
  )
    .bind(sessionId, userId, now, now, expiresAt, getClientIp(c), getUserAgent(c))
    .run();

  setCookie(c, SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "Lax",
    secure: isHttpsRequest(c),
    path: "/",
    maxAge: Math.floor((expiresAt - now) / 1000),
  });

  return { sessionId, expiresAt };
}

export function clearAuthCookie(c: Context<AppEnv>): void {
  deleteCookie(c, SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: "Lax",
    secure: isHttpsRequest(c),
    path: "/",
  });
}

export async function resolveAuthUser(c: Context<AppEnv>): Promise<AuthUser | null> {
  const token = getCookie(c, SESSION_COOKIE_NAME);
  if (!token || token.length < 32) return null;

  const sessionId = await sha256Hex(token);
  const now = Date.now();
  const row = await c.env.DB.prepare(
    `SELECT s.id AS session_id, s.expires_at, u.id, u.email, u.name, u.created_at
       FROM auth_sessions s
       JOIN users u ON u.id = s.user_id
      WHERE s.id = ? AND s.expires_at > ?`,
  )
    .bind(sessionId, now)
    .first<{
      session_id: string;
      expires_at: number;
      id: string;
      email: string;
      name: string;
      created_at: number;
    }>();

  if (!row) return null;

  return {
    id: row.id,
    email: row.email,
    name: row.name,
    createdAt: row.created_at,
    sessionId: row.session_id,
  };
}

export const requireUser: MiddlewareHandler<AppEnv> = async (c, next) => {
  const user = await resolveAuthUser(c);
  if (!user) {
    return jsonError(c, 401, "unauthenticated", "Sign in to continue");
  }
  c.set("user", user);
  await next();
};

export async function resolveAuthDevice(c: Context<AppEnv>): Promise<AuthDevice | null> {
  const auth = c.req.header("Authorization");
  if (!auth?.startsWith("Bearer ")) return null;
  const parsed = parseDeviceCredential(auth.slice(7).trim());
  if (!parsed) return null;

  const row = await c.env.DB.prepare(
    `SELECT dc.id, dc.device_id, dc.secret_hash, dc.revoked_at, d.user_id
       FROM device_credentials dc
       JOIN devices d ON d.id = dc.device_id
      WHERE dc.id = ?`,
  )
    .bind(parsed.credentialId)
    .first<{
      id: string;
      device_id: string;
      secret_hash: string;
      revoked_at: number | null;
      user_id: string;
    }>();

  if (!row || row.revoked_at !== null) return null;

  const providedHash = await sha256Hex(parsed.secret);
  const enc = new TextEncoder();
  if (!constantTimeEqual(enc.encode(providedHash), enc.encode(row.secret_hash))) {
    return null;
  }

  await c.env.DB.prepare("UPDATE device_credentials SET last_used_at = ? WHERE id = ?")
    .bind(Date.now(), row.id)
    .run();

  return { deviceId: row.device_id, userId: row.user_id, credentialId: row.id };
}

export const requireDevice: MiddlewareHandler<AppEnv> = async (c, next) => {
  const device = await resolveAuthDevice(c);
  if (!device) {
    return jsonError(c, 401, "invalid_credential", "Device credential is invalid or revoked");
  }
  c.set("device", device);
  await next();
};

export async function writeAuditLog(
  db: D1Database,
  opts: {
    userId: string | null;
    deviceId?: string | null;
    action: string;
    ip?: string | null;
    userAgent?: string | null;
    metadata?: Record<string, unknown>;
  },
): Promise<void> {
  await db
    .prepare(
      "INSERT INTO audit_logs (id, user_id, device_id, action, ip, user_agent, metadata_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(
      crypto.randomUUID(),
      opts.userId,
      opts.deviceId ?? null,
      opts.action,
      opts.ip ?? null,
      opts.userAgent ?? null,
      JSON.stringify(opts.metadata ?? {}),
      Date.now(),
    )
    .run();
}

export async function writeConnectionEvent(
  db: D1Database,
  opts: {
    deviceId: string;
    userId: string;
    sessionId?: string | null;
    event: string;
    ip?: string | null;
    detail?: string | null;
  },
): Promise<void> {
  await db
    .prepare(
      "INSERT INTO connection_events (id, device_id, user_id, session_id, event, ip, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(
      crypto.randomUUID(),
      opts.deviceId,
      opts.userId,
      opts.sessionId ?? null,
      opts.event,
      opts.ip ?? null,
      opts.detail ?? null,
      Date.now(),
    )
    .run();
}
