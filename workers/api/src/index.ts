import { Hono } from "hono";
import { API_PREFIX, buildOpenApiSpec } from "@vanta/contracts";
import type { AppEnv } from "./env.ts";
import { csrfOriginMiddleware, jsonError, securityHeadersMiddleware } from "./lib/http.ts";
import { agentRoutes } from "./routes/agent.ts";
import { authRoutes } from "./routes/auth.ts";
import { deviceRoutes } from "./routes/devices.ts";
import { fileRoutes } from "./routes/files.ts";
import { sessionRoutes } from "./routes/sessions.ts";
import { wsRoutes } from "./routes/ws.ts";

export { DeviceHub, UserHub } from "@vanta/realtime";

export function createApp() {
  const app = new Hono<AppEnv>();

  app.use("*", securityHeadersMiddleware);
  app.use(`${API_PREFIX}/*`, csrfOriginMiddleware);

  app.get(`${API_PREFIX}/health`, (c) =>
    c.json({
      status: "ok",
      service: "vanta",
      version: "1.0.0",
      time: new Date().toISOString(),
    }),
  );

  app.get(`${API_PREFIX}/openapi.json`, (c) => {
    const origin = new URL(c.req.url).origin;
    return c.json(buildOpenApiSpec(origin));
  });

  app.route(API_PREFIX, authRoutes);
  app.route(API_PREFIX, deviceRoutes);
  app.route(API_PREFIX, sessionRoutes);
  app.route(API_PREFIX, fileRoutes);
  app.route(API_PREFIX, agentRoutes);
  app.route("/", wsRoutes);

  app.notFound((c) => jsonError(c, 404, "not_found", "Endpoint not found"));
  app.onError((err, c) => {
    console.error("Unhandled API error:", err);
    return jsonError(c, 500, "internal_error", "An unexpected error occurred");
  });

  return app;
}

const app = createApp();

export default {
  fetch: app.fetch,
};
