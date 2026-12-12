/**
 * Generates an OpenAPI 3.1.0 specification for VANTA HTTP API v1.
 */
export function buildOpenApiSpec(serverUrl = "https://vanta.example.com") {
  const errRef = { $ref: "#/components/schemas/ErrorResponse" };
  const json = (schema: Record<string, unknown>) => ({
    content: { "application/json": { schema } },
  });
  const bearerOrCookie = [{ cookieAuth: [] }];
  const agentAuth = [{ agentBearer: [] }];

  return {
    openapi: "3.1.0",
    info: {
      title: "VANTA API",
      version: "1.0.0",
      description:
        "VANTA Remote Access & Device Management Platform API v1. Control plane, device pairing, system telemetry, WebRTC session signaling, and authorized file management.",
    },
    servers: [{ url: serverUrl, description: "VANTA Control Plane" }],
    tags: [
      { name: "Auth", description: "Account registration, login, sessions, and security" },
      { name: "Devices", description: "Paired Windows devices, metrics, and connection history" },
      { name: "Sessions", description: "Consent-gated remote desktop and file sessions" },
      { name: "Files", description: "Authorized remote file operations and chunked transfers" },
      { name: "Agent", description: "Authenticated Windows Agent control endpoints" },
    ],
    components: {
      securitySchemes: {
        cookieAuth: {
          type: "apiKey",
          in: "cookie",
          name: "vanta_session",
          description: "HttpOnly, SameSite=Lax, Secure session cookie.",
        },
        agentBearer: {
          type: "http",
          scheme: "bearer",
          description: "Revocable per-device credential (vnt_<id>_<secret>).",
        },
      },
      schemas: {
        ErrorResponse: {
          type: "object",
          required: ["error"],
          properties: {
            error: {
              type: "object",
              required: ["code", "message"],
              properties: {
                code: { type: "string" },
                message: { type: "string" },
                issues: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: { path: { type: "string" }, message: { type: "string" } },
                  },
                },
              },
            },
          },
        },
        User: {
          type: "object",
          required: ["id", "email", "name", "createdAt"],
          properties: {
            id: { type: "string", format: "uuid" },
            email: { type: "string", format: "email" },
            name: { type: "string" },
            createdAt: { type: "string", format: "date-time" },
          },
        },
        Device: {
          type: "object",
          required: ["id", "name", "hostname", "osName", "osVersion", "status", "agentVersion"],
          properties: {
            id: { type: "string", format: "uuid" },
            name: { type: "string" },
            hostname: { type: "string" },
            osName: { type: "string" },
            osVersion: { type: "string" },
            osBuild: { type: ["string", "null"] },
            architecture: { type: "string" },
            cpuModel: { type: "string" },
            cpuCores: { type: "integer" },
            cpuLogicalProcessors: { type: "integer" },
            memoryTotalBytes: { type: "integer" },
            agentVersion: { type: "string" },
            status: { type: "string", enum: ["online", "offline"] },
            capabilities: {
              type: "object",
              properties: {
                remoteDesktop: { type: "boolean" },
                files: { type: "boolean" },
              },
            },
            lastSeenAt: { type: ["string", "null"], format: "date-time" },
            pairedAt: { type: "string", format: "date-time" },
          },
        },
        DeviceSession: {
          type: "object",
          required: ["id", "deviceId", "kind", "status", "createdAt", "expiresAt"],
          properties: {
            id: { type: "string", format: "uuid" },
            deviceId: { type: "string", format: "uuid" },
            kind: { type: "string", enum: ["desktop", "files"] },
            status: { type: "string", enum: ["pending", "active", "denied", "ended", "expired"] },
            createdAt: { type: "string", format: "date-time" },
            expiresAt: { type: "string", format: "date-time" },
            acceptedAt: { type: ["string", "null"], format: "date-time" },
            endedAt: { type: ["string", "null"], format: "date-time" },
            endReason: { type: ["string", "null"] },
          },
        },
        Transfer: {
          type: "object",
          required: ["id", "direction", "name", "path", "status"],
          properties: {
            id: { type: "string", format: "uuid" },
            direction: { type: "string", enum: ["download", "upload"] },
            name: { type: "string" },
            path: { type: "string" },
            size: { type: ["integer", "null"] },
            status: {
              type: "string",
              enum: ["pending", "transferring", "ready", "completed", "failed", "cancelled"],
            },
            bytesTransferred: { type: "integer" },
            partSize: { type: "integer" },
            partsCompleted: { type: "array", items: { type: "integer" } },
            error: { type: ["string", "null"] },
            downloadUrl: { type: ["string", "null"] },
            createdAt: { type: "string", format: "date-time" },
          },
        },
      },
    },
    paths: {
      "/api/v1/health": {
        get: {
          summary: "Health check",
          responses: { "200": { description: "Healthy" } },
        },
      },
      "/api/v1/auth/register": {
        post: {
          tags: ["Auth"],
          summary: "Register a new account",
          requestBody: {
            required: true,
            ...json({
              type: "object",
              required: ["email", "name", "password"],
              properties: {
                email: { type: "string", format: "email" },
                name: { type: "string" },
                password: { type: "string", minLength: 10 },
              },
            }),
          },
          responses: {
            "201": {
              description: "Account created",
              ...json({
                type: "object",
                properties: { user: { $ref: "#/components/schemas/User" } },
              }),
            },
            "400": { description: "Validation error", ...json(errRef) },
            "409": { description: "Email already registered", ...json(errRef) },
            "429": { description: "Rate limited", ...json(errRef) },
          },
        },
      },
      "/api/v1/auth/login": {
        post: {
          tags: ["Auth"],
          summary: "Log in with email and password",
          requestBody: {
            required: true,
            ...json({
              type: "object",
              required: ["email", "password"],
              properties: {
                email: { type: "string", format: "email" },
                password: { type: "string" },
              },
            }),
          },
          responses: {
            "200": {
              description: "Authenticated",
              ...json({
                type: "object",
                properties: { user: { $ref: "#/components/schemas/User" } },
              }),
            },
            "401": { description: "Invalid credentials", ...json(errRef) },
            "423": { description: "Account temporarily locked", ...json(errRef) },
            "429": { description: "Rate limited", ...json(errRef) },
          },
        },
      },
      "/api/v1/auth/logout": {
        post: {
          tags: ["Auth"],
          summary: "Log out current browser session",
          security: bearerOrCookie,
          responses: { "204": { description: "Signed out" } },
        },
      },
      "/api/v1/auth/me": {
        get: {
          tags: ["Auth"],
          summary: "Get current authenticated user",
          security: bearerOrCookie,
          responses: {
            "200": {
              description: "Current user",
              ...json({
                type: "object",
                properties: { user: { $ref: "#/components/schemas/User" } },
              }),
            },
            "401": { description: "Unauthenticated", ...json(errRef) },
          },
        },
      },
      "/api/v1/devices": {
        get: {
          tags: ["Devices"],
          summary: "List devices owned by the authenticated user",
          security: bearerOrCookie,
          responses: {
            "200": {
              description: "Device list",
              ...json({
                type: "object",
                properties: {
                  devices: { type: "array", items: { $ref: "#/components/schemas/Device" } },
                },
              }),
            },
          },
        },
      },
      "/api/v1/devices/pair": {
        post: {
          tags: ["Devices"],
          summary: "Generate a single-use device pairing code",
          security: bearerOrCookie,
          responses: {
            "201": {
              description: "Pairing code generated",
              ...json({
                type: "object",
                properties: {
                  code: { type: "string", example: "ABCD-EF23" },
                  expiresAt: { type: "string", format: "date-time" },
                },
              }),
            },
            "429": { description: "Rate limited", ...json(errRef) },
          },
        },
      },
      "/api/v1/devices/pair/complete": {
        post: {
          tags: ["Devices", "Agent"],
          summary: "Complete device pairing using a pairing code (called by Windows Agent)",
          requestBody: {
            required: true,
            ...json({
              type: "object",
              required: ["code", "device"],
              properties: {
                code: { type: "string" },
                device: { type: "object" },
              },
            }),
          },
          responses: {
            "201": { description: "Device paired and credential issued" },
            "400": { description: "Invalid, used, or expired pairing code", ...json(errRef) },
            "429": { description: "Rate limited", ...json(errRef) },
          },
        },
      },
      "/api/v1/devices/{id}": {
        get: {
          tags: ["Devices"],
          summary: "Get device details",
          security: bearerOrCookie,
          parameters: [
            { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
          ],
          responses: {
            "200": {
              description: "Device details",
              ...json({
                type: "object",
                properties: { device: { $ref: "#/components/schemas/Device" } },
              }),
            },
            "404": { description: "Device not found", ...json(errRef) },
          },
        },
        patch: {
          tags: ["Devices"],
          summary: "Rename a device",
          security: bearerOrCookie,
          parameters: [
            { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
          ],
          responses: { "200": { description: "Renamed" } },
        },
        delete: {
          tags: ["Devices"],
          summary: "Unpair and remove a device, revoking its credentials",
          security: bearerOrCookie,
          parameters: [
            { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
          ],
          responses: {
            "204": { description: "Device unpaired" },
            "404": { description: "Not found", ...json(errRef) },
          },
        },
      },
      "/api/v1/devices/{id}/metrics": {
        get: {
          tags: ["Devices"],
          summary: "Get historical device telemetry",
          security: bearerOrCookie,
          parameters: [
            { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
            {
              name: "range",
              in: "query",
              schema: { type: "string", enum: ["1h", "6h", "24h", "7d"], default: "1h" },
            },
          ],
          responses: { "200": { description: "Time-series metrics" } },
        },
      },
      "/api/v1/devices/{id}/history": {
        get: {
          tags: ["Devices"],
          summary: "Get connection history for a device",
          security: bearerOrCookie,
          parameters: [
            { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
          ],
          responses: { "200": { description: "Connection events" } },
        },
      },
      "/api/v1/sessions": {
        post: {
          tags: ["Sessions"],
          summary: "Request a consent-gated remote desktop or file session",
          security: bearerOrCookie,
          responses: {
            "201": { description: "Session requested (pending device consent)" },
            "409": { description: "Device offline or capability disabled", ...json(errRef) },
          },
        },
      },
      "/api/v1/sessions/{id}": {
        delete: {
          tags: ["Sessions"],
          summary: "End or cancel a remote session",
          security: bearerOrCookie,
          parameters: [
            { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
          ],
          responses: { "204": { description: "Session ended" } },
        },
      },
      "/api/v1/files/list": {
        post: {
          tags: ["Files"],
          summary: "List approved folders or directory contents on a device",
          security: bearerOrCookie,
          responses: { "200": { description: "Directory listing" } },
        },
      },
      "/api/v1/files/download": {
        post: {
          tags: ["Files"],
          summary: "Start a chunked file download from a device via private R2",
          security: bearerOrCookie,
          responses: { "201": { description: "Download transfer started" } },
        },
      },
      "/api/v1/files/upload": {
        post: {
          tags: ["Files"],
          summary: "Start a chunked file upload to a device via private R2",
          security: bearerOrCookie,
          responses: { "201": { description: "Upload transfer initialized" } },
        },
      },
      "/api/v1/agent/credentials/rotate": {
        post: {
          tags: ["Agent"],
          summary: "Rotate the active device credential",
          security: agentAuth,
          responses: { "200": { description: "New credential issued; previous revoked" } },
        },
      },
      "/api/v1/agent/unpair": {
        post: {
          tags: ["Agent"],
          summary: "Unpair the device from the agent side",
          security: agentAuth,
          responses: { "204": { description: "Unpaired" } },
        },
      },
    },
  };
}
