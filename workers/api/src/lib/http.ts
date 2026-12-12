import type { Context, MiddlewareHandler } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { z } from "zod";
import type { AppEnv } from "../env.ts";

export function jsonError(
  c: Context<AppEnv>,
  status: ContentfulStatusCode,
  code: string,
  message: string,
  issues?: Array<{ path: string; message: string }>,
) {
  return c.json({ error: { code, message, ...(issues ? { issues } : {}) } }, status);
}

export async function parseJsonBody<T extends z.ZodType>(
  c: Context<AppEnv>,
  schema: T,
): Promise<{ ok: true; data: z.infer<T> } | { ok: false; response: Response }> {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    return { ok: false, response: jsonError(c, 400, "invalid_json", "Invalid JSON request body") };
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => ({
      path: i.path.join("."),
      message: i.message,
    }));
    return {
      ok: false,
      response: jsonError(
        c,
        400,
        "validation_error",
        issues[0]?.message ?? "Validation failed",
        issues,
      ),
    };
  }
  return { ok: true, data: parsed.data };
}

export function getClientIp(c: Context<AppEnv>): string | null {
  return (
    c.req.header("CF-Connecting-IP") ??
    c.req.header("X-Forwarded-For")?.split(",")[0]?.trim() ??
    null
  );
}

export function getUserAgent(c: Context<AppEnv>): string | null {
  const ua = c.req.header("User-Agent");
  return ua ? ua.slice(0, 300) : null;
}

export function isHttpsRequest(c: Context<AppEnv>): boolean {
  const url = new URL(c.req.url);
  if (url.protocol === "https:") return true;
  return c.req.header("X-Forwarded-Proto") === "https";
}

export const securityHeadersMiddleware: MiddlewareHandler<AppEnv> = async (c, next) => {
  await next();
  c.header("X-Content-Type-Options", "nosniff");
  c.header("X-Frame-Options", "DENY");
  c.header("Referrer-Policy", "strict-origin-when-cross-origin");
  c.header("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()");
  c.header(
    "Content-Security-Policy",
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: blob: https://lh3.googleusercontent.com; font-src 'self' data: https://fonts.gstatic.com; connect-src 'self' ws: wss:; frame-ancestors 'none'; base-uri 'self'; form-action 'self' https://accounts.google.com",
  );
  if (isHttpsRequest(c)) {
    c.header("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
};

/**
 * Mitigates CSRF on state-changing cookie-authenticated endpoints by verifying
 * that the Origin header (when sent by browsers) matches the request host or
 * configured APP_ORIGIN.
 */
export const csrfOriginMiddleware: MiddlewareHandler<AppEnv> = async (c, next) => {
  const method = c.req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return next();
  }
  // Agent Bearer requests are not cookie-authenticated.
  if (c.req.header("Authorization")?.startsWith("Bearer ")) {
    return next();
  }
  const origin = c.req.header("Origin");
  if (!origin) {
    return next();
  }
  const reqOrigin = new URL(c.req.url).origin;
  const allowed = c.env.APP_ORIGIN ? [reqOrigin, c.env.APP_ORIGIN] : [reqOrigin];
  if (!allowed.includes(origin)) {
    return jsonError(
      c,
      403,
      "csrf_origin_mismatch",
      "Cross-origin state-changing request rejected",
    );
  }
  return next();
};
