import { PAIRING_ALPHABET, PAIRING_CODE_LENGTH } from "@vanta/contracts";
import { base64UrlDecode, base64UrlEncode, constantTimeEqual, hexEncode } from "@vanta/shared";

const enc = new TextEncoder();

/** Cloudflare Workers Web Crypto supports up to 100,000 PBKDF2 iterations. */
export const PASSWORD_ITERATIONS = 100_000;

export function randomBytes(len: number): Uint8Array {
  const buf = new Uint8Array(len);
  crypto.getRandomValues(buf);
  return buf;
}

export async function sha256Hex(input: string | Uint8Array): Promise<string> {
  const data = typeof input === "string" ? enc.encode(input) : input;
  const digest = await crypto.subtle.digest("SHA-256", data);
  return hexEncode(new Uint8Array(digest));
}

export async function hashPassword(
  password: string,
  saltBytes: Uint8Array = randomBytes(16),
  iterations = PASSWORD_ITERATIONS,
): Promise<{ hash: string; salt: string; iterations: number }> {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, [
    "deriveBits",
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: saltBytes, iterations },
    key,
    256,
  );
  return {
    hash: base64UrlEncode(new Uint8Array(bits)),
    salt: base64UrlEncode(saltBytes),
    iterations,
  };
}

export async function verifyPassword(
  password: string,
  storedHash: string,
  storedSalt: string,
  iterations: number,
): Promise<boolean> {
  const derived = await hashPassword(password, base64UrlDecode(storedSalt), iterations);
  return constantTimeEqual(base64UrlDecode(derived.hash), base64UrlDecode(storedHash));
}

export function generateSessionToken(): string {
  return base64UrlEncode(randomBytes(32));
}

export function generateDeviceCredential(): {
  credentialId: string;
  secret: string;
  token: string;
} {
  const credentialId = hexEncode(randomBytes(16));
  const secret = base64UrlEncode(randomBytes(32));
  return { credentialId, secret, token: `vnt_${credentialId}_${secret}` };
}

export function parseDeviceCredential(
  token: string,
): { credentialId: string; secret: string } | null {
  if (!token.startsWith("vnt_") || token.length < 70) return null;
  if (token[36] !== "_") return null;
  const credentialId = token.slice(4, 36);
  const secret = token.slice(37);
  if (!/^[0-9a-f]{32}$/.test(credentialId)) return null;
  if (!secret || secret.length < 32 || secret.length > 128) return null;
  return { credentialId, secret };
}

export function generatePairingCode(): string {
  const alphabetLen = PAIRING_ALPHABET.length;
  const maxByte = Math.floor(256 / alphabetLen) * alphabetLen;
  let code = "";
  while (code.length < PAIRING_CODE_LENGTH) {
    const bytes = randomBytes(16);
    for (const b of bytes) {
      if (b < maxByte && code.length < PAIRING_CODE_LENGTH) {
        code += PAIRING_ALPHABET[b % alphabetLen]!;
      }
    }
  }
  return code;
}

export async function hmacSha256Base64Url(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return base64UrlEncode(new Uint8Array(sig));
}

export async function verifyHmacSha256Base64Url(
  secret: string,
  message: string,
  provided: string,
): Promise<boolean> {
  const expected = await hmacSha256Base64Url(secret, message);
  return constantTimeEqual(enc.encode(expected), enc.encode(provided));
}

export async function hmacSha1Base64(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  const bytes = new Uint8Array(sig);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}
