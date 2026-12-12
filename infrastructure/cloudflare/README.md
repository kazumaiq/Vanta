# Cloudflare Infrastructure

Configuration files:
- `workers/api/wrangler.jsonc` — Wrangler CLI configuration for `development`, `preview`, and `production` environments (D1 `vanta-db`, R2 `vanta-transfers`, SQLite Durable Objects `DeviceHub` & `UserHub`, Static Assets).
- `apps/web/cloudflare.config.ts` — Typed `@cloudflare/config` definition used by `@cloudflare/vite-plugin` v2 for unified full-stack Vite builds.

See `docs/DEPLOYMENT.md` for step-by-step provisioning, secret configuration, and deployment commands.
