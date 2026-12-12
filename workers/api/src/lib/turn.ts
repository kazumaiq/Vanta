import type { IceServer } from "@vanta/protocol";
import type { Env } from "../env.ts";
import { hmacSha1Base64 } from "./crypto.ts";

/**
 * Builds ICE server configuration for WebRTC peers.
 * Supports coturn time-limited REST credentials (`use-auth-secret`) when
 * TURN_URLS + TURN_SHARED_SECRET are configured.
 */
export async function buildIceServers(env: Env, userId: string): Promise<IceServer[]> {
  const servers: IceServer[] = [];

  const stunUrls = (env.STUN_URLS ?? "stun:stun.cloudflare.com:3478")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (stunUrls.length > 0) {
    servers.push({ urls: stunUrls });
  }

  const turnUrls = (env.TURN_URLS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  if (turnUrls.length > 0) {
    if (env.TURN_SHARED_SECRET) {
      // RFC 5766 / coturn REST ephemeral credentials (12h TTL).
      const expiry = Math.floor(Date.now() / 1000) + 12 * 3600;
      const username = `${expiry}:${userId.slice(0, 8)}`;
      const credential = await hmacSha1Base64(env.TURN_SHARED_SECRET, username);
      servers.push({ urls: turnUrls, username, credential });
    } else if (env.TURN_USERNAME && env.TURN_CREDENTIAL) {
      servers.push({
        urls: turnUrls,
        username: env.TURN_USERNAME,
        credential: env.TURN_CREDENTIAL,
      });
    }
  }

  return servers;
}
