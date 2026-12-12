# VANTA Deployment Guide (Cloudflare + TURN)

## 1. Authenticate with Cloudflare

```bash
npx wrangler login
npx wrangler whoami
```

## 2. Provision Cloudflare Resources (Production & Preview)

```bash
# D1 databases
npx wrangler d1 create vanta-db-production
npx wrangler d1 create vanta-db-preview

# Private R2 buckets (do NOT enable public access)
npx wrangler r2 bucket create vanta-transfers-production
npx wrangler r2 bucket create vanta-transfers-preview
```

Copy the returned `database_id` values into `workers/api/wrangler.jsonc` (replacing `REPLACE_WITH_PRODUCTION_D1_DATABASE_ID` and `REPLACE_WITH_PREVIEW_D1_DATABASE_ID`).

## 3. Configure Secrets

```bash
# Required: random 32+ byte secret for signed transfer URLs
npx wrangler secret put TRANSFER_SIGNING_SECRET --config workers/api/wrangler.jsonc --env production

# Optional: if deploying coturn TURN relay
npx wrangler secret put TURN_SHARED_SECRET --config workers/api/wrangler.jsonc --env production
```

Set `APP_ORIGIN` (e.g. `https://vanta.yourdomain.com`) and `TURN_URLS` in `workers/api/wrangler.jsonc` under `env.production.vars`.

## 4. Apply D1 Migrations & Deploy

```bash
npm run db:migrate:production
npm run build
npx wrangler deploy --config workers/api/wrangler.jsonc --env production
```

## 5. Deploy coturn TURN Relay (Optional, Recommended for Symmetric NAT)

1. Provision a small Linux VPS with a public IPv4 address and DNS record `turn.yourdomain.com`.
2. Open TCP/UDP `3478`, TCP `5349`, and UDP `49152-65535`.
3. Obtain TLS certificates (e.g. via Certbot) and edit `infrastructure/turn/turnserver.conf` with your public IP, realm, and `static-auth-secret` (matching `TURN_SHARED_SECRET`).
4. Start coturn:
   ```bash
   TURN_CERTS_DIR=/etc/letsencrypt/live/turn.yourdomain.com \
     docker compose -f infrastructure/docker/docker-compose.turn.yml up -d
   ```

## 6. Owner Deployment Checklist

- [ ] `wrangler login` completed
- [ ] D1 databases created and IDs updated in `workers/api/wrangler.jsonc`
- [ ] Private R2 buckets created (public access disabled)
- [ ] `TRANSFER_SIGNING_SECRET` set via `wrangler secret put`
- [ ] `npm run db:migrate:production` succeeded
- [ ] Custom domain / HTTPS route attached to the Worker
- [ ] GitHub Secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` added for `.github/workflows/deploy.yml`
- [ ] Optional: coturn TURN server deployed and `TURN_URLS` + `TURN_SHARED_SECRET` configured
- [ ] Optional: Windows Authenticode certificate configured (`VANTA_SIGN_CERT_PATH`, `VANTA_SIGN_CERT_PASSWORD`)
