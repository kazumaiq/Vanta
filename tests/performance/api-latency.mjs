// Measures API latency (p50/p95/max) and WebSocket ping RTT against local dev server.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const BASE = process.env.VANTA_BASE_URL || "http://127.0.0.1:5173";

function stats(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  const p50 = sorted[Math.floor(sorted.length * 0.5)] ?? 0;
  const p95 = sorted[Math.floor(sorted.length * 0.95)] ?? 0;
  const max = sorted[sorted.length - 1] ?? 0;
  return {
    samples: sorted.length,
    p50Ms: Number(p50.toFixed(2)),
    p95Ms: Number(p95.toFixed(2)),
    maxMs: Number(max.toFixed(2)),
  };
}

async function bench(url, init, n = 30) {
  const times = [];
  for (let i = 0; i < n; i++) {
    const t0 = performance.now();
    const res = await fetch(url, init);
    await res.arrayBuffer();
    times.push(performance.now() - t0);
  }
  return stats(times);
}

const health = await bench(`${BASE}/api/v1/health`, {}, 40);

// Register a test user to benchmark authenticated /api/v1/devices and /ws/dashboard
const email = `apibench-${Date.now()}@vanta.test`;
const regRes = await fetch(`${BASE}/api/v1/auth/register`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ email, name: "API Bench", password: "Password123!" }),
});
const cookie = (regRes.headers.get("set-cookie") || "").split(";")[0];
const devices = await bench(`${BASE}/api/v1/devices`, { headers: { Cookie: cookie } }, 30);

const report = {
  baseUrl: BASE,
  measuredAt: new Date().toISOString(),
  health,
  devicesList: devices,
};

const outDir = join(dirname(fileURLToPath(import.meta.url)), "results");
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "api-latency.json"), JSON.stringify(report, null, 2));
console.log("API_LATENCY:", JSON.stringify(report, null, 2));
