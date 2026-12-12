import { Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import {
  changePasswordRequestSchema,
  deleteAccountRequestSchema,
  loginRequestSchema,
  registerRequestSchema,
  updateAccountRequestSchema,
} from "@vanta/contracts";
import { base64UrlEncode, safeJsonParse, toIso } from "@vanta/shared";
import type { AppEnv } from "../env.ts";
import { clearAuthCookie, createAuthSession, requireUser, writeAuditLog } from "../lib/auth.ts";
import { hashPassword, randomBytes, verifyPassword } from "../lib/crypto.ts";
import {
  getClientIp,
  getUserAgent,
  isHttpsRequest,
  jsonError,
  parseJsonBody,
} from "../lib/http.ts";
import { enforceRateLimit } from "../lib/rate-limit.ts";

export const authRoutes = new Hono<AppEnv>();

const LOCKOUT_THRESHOLD = 10;
const LOCKOUT_MS = 15 * 60 * 1000;
const OAUTH_STATE_COOKIE = "vanta_oauth_state";

async function pkceChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return base64UrlEncode(new Uint8Array(digest));
}

authRoutes.get("/auth/providers", (c) => {
  return c.json({
    google: Boolean(c.env.GOOGLE_CLIENT_ID && c.env.GOOGLE_CLIENT_SECRET),
    email: true,
  });
});

authRoutes.get("/auth/google", async (c) => {
  const clientId = c.env.GOOGLE_CLIENT_ID;
  const clientSecret = c.env.GOOGLE_CLIENT_SECRET;
  const origin = c.env.APP_ORIGIN || new URL(c.req.url).origin;

  if (!clientId || !clientSecret) {
    return c.redirect(`${origin}/login?error=google_not_configured`, 302);
  }

  const state = base64UrlEncode(randomBytes(24));
  const verifier = base64UrlEncode(randomBytes(32));
  const challenge = await pkceChallenge(verifier);
  const redirectUri = `${origin}/api/v1/auth/google/callback`;

  setCookie(c, OAUTH_STATE_COOKIE, `${state}.${verifier}`, {
    httpOnly: true,
    sameSite: "Lax",
    secure: isHttpsRequest(c),
    path: "/",
    maxAge: 600,
  });

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
    prompt: "select_account",
  });

  return c.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`, 302);
});

authRoutes.get("/auth/google/callback", async (c) => {
  const clientId = c.env.GOOGLE_CLIENT_ID;
  const clientSecret = c.env.GOOGLE_CLIENT_SECRET;
  const origin = c.env.APP_ORIGIN || new URL(c.req.url).origin;

  if (!clientId || !clientSecret) {
    return c.redirect(`${origin}/login?error=google_not_configured`, 302);
  }

  const errorParam = c.req.query("error");
  if (errorParam) {
    return c.redirect(`${origin}/login?error=google_cancelled`, 302);
  }

  const code = c.req.query("code");
  const state = c.req.query("state");
  const saved = getCookie(c, OAUTH_STATE_COOKIE);
  deleteCookie(c, OAUTH_STATE_COOKIE, { path: "/" });

  if (!code || !state || !saved) {
    return c.redirect(`${origin}/login?error=google_invalid_state`, 302);
  }

  const [savedState, verifier] = saved.split(".");
  if (!savedState || !verifier || savedState !== state) {
    return c.redirect(`${origin}/login?error=google_invalid_state`, 302);
  }

  const redirectUri = `${origin}/api/v1/auth/google/callback`;
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
      code_verifier: verifier,
    }),
  });

  if (!tokenRes.ok) {
    return c.redirect(`${origin}/login?error=google_token_failed`, 302);
  }

  const tokenData = (await tokenRes.json()) as { access_token?: string };
  if (!tokenData.access_token) {
    return c.redirect(`${origin}/login?error=google_token_failed`, 302);
  }

  const userInfoRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });
  if (!userInfoRes.ok) {
    return c.redirect(`${origin}/login?error=google_profile_failed`, 302);
  }

  const profile = (await userInfoRes.json()) as {
    email?: string;
    email_verified?: boolean;
    name?: string;
  };
  if (!profile.email || !profile.email_verified) {
    return c.redirect(`${origin}/login?error=google_unverified_email`, 302);
  }

  const email = profile.email.trim().toLowerCase();
  const displayName = (profile.name?.trim() || email.split("@")[0] || "VANTA User").slice(0, 80);

  let userRow = await c.env.DB.prepare("SELECT id FROM users WHERE email = ?")
    .bind(email)
    .first<{ id: string }>();

  const now = Date.now();
  if (!userRow) {
    const userId = crypto.randomUUID();
    const randomPw = await hashPassword(base64UrlEncode(randomBytes(32)));
    await c.env.DB.prepare(
      "INSERT INTO users (id, email, name, password_hash, password_salt, password_iterations, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    )
      .bind(userId, email, displayName, randomPw.hash, randomPw.salt, randomPw.iterations, now, now)
      .run();
    userRow = { id: userId };
    await writeAuditLog(c.env.DB, {
      userId,
      action: "auth.google_register",
      ip: getClientIp(c),
      userAgent: getUserAgent(c),
    });
  } else {
    await writeAuditLog(c.env.DB, {
      userId: userRow.id,
      action: "auth.google_login",
      ip: getClientIp(c),
      userAgent: getUserAgent(c),
    });
  }

  await createAuthSession(c, userRow.id);
  return c.redirect(`${origin}/dashboard`, 302);
});

authRoutes.post("/auth/register", async (c) => {
  const ip = getClientIp(c) ?? "unknown";
  const limited = await enforceRateLimit(c, `register:${ip}`, 10, 3600);
  if (limited) return limited;

  const body = await parseJsonBody(c, registerRequestSchema);
  if (!body.ok) return body.response;

  const { email, name, password } = body.data;
  const existing = await c.env.DB.prepare("SELECT id FROM users WHERE email = ?")
    .bind(email)
    .first<{ id: string }>();
  if (existing) {
    return jsonError(c, 409, "email_exists", "An account with this email already exists");
  }

  const userId = crypto.randomUUID();
  const now = Date.now();
  const pw = await hashPassword(password);

  await c.env.DB.prepare(
    "INSERT INTO users (id, email, name, password_hash, password_salt, password_iterations, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
  )
    .bind(userId, email, name, pw.hash, pw.salt, pw.iterations, now, now)
    .run();

  await createAuthSession(c, userId);
  await writeAuditLog(c.env.DB, {
    userId,
    action: "auth.register",
    ip: getClientIp(c),
    userAgent: getUserAgent(c),
  });

  return c.json(
    {
      user: {
        id: userId,
        email,
        name,
        createdAt: new Date(now).toISOString(),
      },
    },
    201,
  );
});

authRoutes.post("/auth/login", async (c) => {
  const ip = getClientIp(c) ?? "unknown";
  const limited = await enforceRateLimit(c, `login:${ip}`, 30, 900);
  if (limited) return limited;

  const body = await parseJsonBody(c, loginRequestSchema);
  if (!body.ok) return body.response;

  const { email, password } = body.data;
  const user = await c.env.DB.prepare(
    "SELECT id, email, name, password_hash, password_salt, password_iterations, failed_logins, locked_until, created_at FROM users WHERE email = ?",
  )
    .bind(email)
    .first<{
      id: string;
      email: string;
      name: string;
      password_hash: string;
      password_salt: string;
      password_iterations: number;
      failed_logins: number;
      locked_until: number | null;
      created_at: number;
    }>();

  const now = Date.now();
  if (!user) {
    // Perform a dummy PBKDF2 hash to equalize timing.
    await hashPassword(password);
    return jsonError(c, 401, "invalid_credentials", "Invalid email or password");
  }

  if (user.locked_until && user.locked_until > now) {
    const retrySec = Math.ceil((user.locked_until - now) / 1000);
    c.header("Retry-After", String(retrySec));
    return jsonError(
      c,
      423,
      "account_locked",
      "Too many failed sign-in attempts. Try again later.",
    );
  }

  const valid = await verifyPassword(
    password,
    user.password_hash,
    user.password_salt,
    user.password_iterations,
  );

  if (!valid) {
    const nextFails = user.failed_logins + 1;
    const lockUntil = nextFails >= LOCKOUT_THRESHOLD ? now + LOCKOUT_MS : null;
    await c.env.DB.prepare(
      "UPDATE users SET failed_logins = ?, locked_until = ?, updated_at = ? WHERE id = ?",
    )
      .bind(nextFails, lockUntil, now, user.id)
      .run();
    await writeAuditLog(c.env.DB, {
      userId: user.id,
      action: "auth.login_failed",
      ip: getClientIp(c),
      userAgent: getUserAgent(c),
      metadata: { failedLogins: nextFails },
    });
    return jsonError(c, 401, "invalid_credentials", "Invalid email or password");
  }

  await c.env.DB.prepare(
    "UPDATE users SET failed_logins = 0, locked_until = NULL, updated_at = ? WHERE id = ?",
  )
    .bind(now, user.id)
    .run();

  await createAuthSession(c, user.id);
  await writeAuditLog(c.env.DB, {
    userId: user.id,
    action: "auth.login",
    ip: getClientIp(c),
    userAgent: getUserAgent(c),
  });

  return c.json({
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      createdAt: new Date(user.created_at).toISOString(),
    },
  });
});

authRoutes.post("/auth/logout", requireUser, async (c) => {
  const user = c.get("user")!;
  await c.env.DB.prepare("DELETE FROM auth_sessions WHERE id = ?").bind(user.sessionId).run();
  clearAuthCookie(c);
  await writeAuditLog(c.env.DB, {
    userId: user.id,
    action: "auth.logout",
    ip: getClientIp(c),
    userAgent: getUserAgent(c),
  });
  return c.body(null, 204);
});

authRoutes.get("/auth/me", requireUser, (c) => {
  const user = c.get("user")!;
  return c.json({
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      createdAt: new Date(user.createdAt).toISOString(),
    },
  });
});

authRoutes.patch("/account", requireUser, async (c) => {
  const user = c.get("user")!;
  const body = await parseJsonBody(c, updateAccountRequestSchema);
  if (!body.ok) return body.response;

  const now = Date.now();
  await c.env.DB.prepare("UPDATE users SET name = ?, updated_at = ? WHERE id = ?")
    .bind(body.data.name, now, user.id)
    .run();
  await writeAuditLog(c.env.DB, {
    userId: user.id,
    action: "account.updated",
    ip: getClientIp(c),
    userAgent: getUserAgent(c),
  });

  return c.json({
    user: {
      id: user.id,
      email: user.email,
      name: body.data.name,
      createdAt: new Date(user.createdAt).toISOString(),
    },
  });
});

authRoutes.post("/account/password", requireUser, async (c) => {
  const user = c.get("user")!;
  const body = await parseJsonBody(c, changePasswordRequestSchema);
  if (!body.ok) return body.response;

  const row = await c.env.DB.prepare(
    "SELECT password_hash, password_salt, password_iterations FROM users WHERE id = ?",
  )
    .bind(user.id)
    .first<{ password_hash: string; password_salt: string; password_iterations: number }>();

  if (!row) return jsonError(c, 404, "not_found", "Account not found");

  const ok = await verifyPassword(
    body.data.currentPassword,
    row.password_hash,
    row.password_salt,
    row.password_iterations,
  );
  if (!ok) {
    return jsonError(c, 401, "invalid_password", "Current password is incorrect");
  }

  const next = await hashPassword(body.data.newPassword);
  const now = Date.now();
  await c.env.DB.batch([
    c.env.DB.prepare(
      "UPDATE users SET password_hash = ?, password_salt = ?, password_iterations = ?, updated_at = ? WHERE id = ?",
    ).bind(next.hash, next.salt, next.iterations, now, user.id),
    // Revoke all other browser sessions on password change.
    c.env.DB.prepare("DELETE FROM auth_sessions WHERE user_id = ? AND id != ?").bind(
      user.id,
      user.sessionId,
    ),
  ]);

  await writeAuditLog(c.env.DB, {
    userId: user.id,
    action: "account.password_changed",
    ip: getClientIp(c),
    userAgent: getUserAgent(c),
  });

  return c.body(null, 204);
});

authRoutes.delete("/account", requireUser, async (c) => {
  const user = c.get("user")!;
  const body = await parseJsonBody(c, deleteAccountRequestSchema);
  if (!body.ok) return body.response;

  const row = await c.env.DB.prepare(
    "SELECT password_hash, password_salt, password_iterations FROM users WHERE id = ?",
  )
    .bind(user.id)
    .first<{ password_hash: string; password_salt: string; password_iterations: number }>();
  if (!row) return jsonError(c, 404, "not_found", "Account not found");

  const ok = await verifyPassword(
    body.data.password,
    row.password_hash,
    row.password_salt,
    row.password_iterations,
  );
  if (!ok) {
    return jsonError(c, 401, "invalid_password", "Password is incorrect");
  }

  // Notify all paired devices to wipe credentials before deleting user (cascades).
  const devs = await c.env.DB.prepare("SELECT id FROM devices WHERE user_id = ?")
    .bind(user.id)
    .all<{ id: string }>();
  for (const d of devs.results) {
    const stub = c.env.DEVICE_HUB.get(c.env.DEVICE_HUB.idFromName(d.id));
    await stub
      .fetch("https://device-hub/internal/revoke", {
        method: "POST",
        body: JSON.stringify({ reason: "account_deleted" }),
      })
      .catch(() => {});
  }

  await c.env.DB.prepare("DELETE FROM users WHERE id = ?").bind(user.id).run();
  clearAuthCookie(c);
  return c.body(null, 204);
});

authRoutes.get("/security/sessions", requireUser, async (c) => {
  const user = c.get("user")!;
  const now = Date.now();
  const rows = await c.env.DB.prepare(
    "SELECT id, created_at, updated_at, expires_at, ip, user_agent FROM auth_sessions WHERE user_id = ? AND expires_at > ? ORDER BY created_at DESC",
  )
    .bind(user.id, now)
    .all<{
      id: string;
      created_at: number;
      updated_at: number;
      expires_at: number;
      ip: string | null;
      user_agent: string | null;
    }>();

  return c.json({
    sessions: rows.results.map((r) => ({
      id: r.id.slice(0, 16),
      current: r.id === user.sessionId,
      createdAt: new Date(r.created_at).toISOString(),
      lastActiveAt: new Date(r.updated_at).toISOString(),
      expiresAt: new Date(r.expires_at).toISOString(),
      ip: r.ip,
      userAgent: r.user_agent,
    })),
  });
});

authRoutes.delete("/security/sessions/:id", requireUser, async (c) => {
  const user = c.get("user")!;
  const prefix = c.req.param("id");
  const rows = await c.env.DB.prepare("SELECT id FROM auth_sessions WHERE user_id = ?")
    .bind(user.id)
    .all<{ id: string }>();
  const target = rows.results.find((r) => r.id.startsWith(prefix));
  if (!target) return jsonError(c, 404, "not_found", "Session not found");

  await c.env.DB.prepare("DELETE FROM auth_sessions WHERE id = ? AND user_id = ?")
    .bind(target.id, user.id)
    .run();
  if (target.id === user.sessionId) clearAuthCookie(c);

  await writeAuditLog(c.env.DB, {
    userId: user.id,
    action: "security.session_revoked",
    ip: getClientIp(c),
    userAgent: getUserAgent(c),
  });
  return c.body(null, 204);
});

authRoutes.get("/security/audit", requireUser, async (c) => {
  const user = c.get("user")!;
  const limit = Math.min(200, Math.max(1, Number(c.req.query("limit") ?? "50") || 50));
  const rows = await c.env.DB.prepare(
    "SELECT id, action, device_id, ip, user_agent, metadata_json, created_at FROM audit_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT ?",
  )
    .bind(user.id, limit)
    .all<{
      id: string;
      action: string;
      device_id: string | null;
      ip: string | null;
      user_agent: string | null;
      metadata_json: string;
      created_at: number;
    }>();

  return c.json({
    logs: rows.results.map((r) => ({
      id: r.id,
      action: r.action,
      deviceId: r.device_id,
      ip: r.ip,
      userAgent: r.user_agent,
      metadata: safeJsonParse<Record<string, unknown>>(r.metadata_json, {}),
      createdAt: toIso(r.created_at)!,
    })),
  });
});
