import { bindings, defineConfig, defineWorker, exports } from "@cloudflare/config";

export default defineConfig({
  worker: defineWorker({
    name: "vanta",
    entrypoint: "../../workers/api/src/index.ts",
    compatibilityDate: "2025-11-01",
    compatibilityFlags: ["nodejs_compat"],
    assets: {
      notFoundHandling: "single-page-application",
      runWorkerFirst: ["/api/*", "/ws/*"],
    },
    env: {
      DB: bindings.d1({
        name: "vanta-db",
        id: "00000000-0000-0000-0000-000000000000",
      }),
      FILES: bindings.r2({ name: "vanta-transfers" }),
      DEVICE_HUB: bindings.durableObject({ worker: "vanta", exportName: "DeviceHub" }),
      USER_HUB: bindings.durableObject({ worker: "vanta", exportName: "UserHub" }),
      APP_ENV: bindings.text("development"),
      STUN_URLS: bindings.text("stun:stun.cloudflare.com:3478,stun:stun.l.google.com:19302"),
      TURN_URLS: bindings.text(""),
      SESSION_TTL_DAYS: bindings.text("14"),
    },
    exports: {
      DeviceHub: exports.durableObject({ storage: "sqlite" }),
      UserHub: exports.durableObject({ storage: "sqlite" }),
    },
  }),
});
