import type { Context } from "hono";
import type { AppEnv } from "../env.ts";
import { jsonError } from "./http.ts";

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

/**
 * Fixed-window rate limiter backed by D1.
 */
export async function checkRateLimit(
  db: D1Database,
  key: string,
  limit: number,
  windowSec: number,
  nowMs = Date.now(),
): Promise<RateLimitResult> {
  const windowMs = windowSec * 1000;
  const windowStart = Math.floor(nowMs / windowMs) * windowMs;
  const retryAfterSec = Math.max(1, Math.ceil((windowStart + windowMs - nowMs) / 1000));

  const row = await db
    .prepare(
      `INSERT INTO rate_limits (key, window_start, count)
       VALUES (?, ?, 1)
       ON CONFLICT(key) DO UPDATE SET
         count = CASE WHEN window_start = excluded.window_start THEN count + 1 ELSE 1 END,
         window_start = excluded.window_start
       RETURNING count`,
    )
    .bind(key, windowStart)
    .first<{ count: number }>();

  const count = row?.count ?? 1;
  return {
    allowed: count <= limit,
    remaining: Math.max(0, limit - count),
    retryAfterSec,
  };
}

export async function enforceRateLimit(
  c: Context<AppEnv>,
  key: string,
  limit: number,
  windowSec: number,
): Promise<Response | null> {
  const res = await checkRateLimit(c.env.DB, key, limit, windowSec);
  if (!res.allowed) {
    c.header("Retry-After", String(res.retryAfterSec));
    return jsonError(c, 429, "rate_limited", "Too many requests. Please try again shortly.");
  }
  return null;
}
