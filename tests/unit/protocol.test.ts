import { describe, expect, it } from "vitest";
import {
  agentMessageSchema,
  backoffDelayMs,
  browserSignalSchema,
  metricsSchema,
} from "@vanta/protocol";
import {
  normalizePairingCode,
  pairingCodeSchema,
  virtualPathSchema,
  buildOpenApiSpec,
} from "@vanta/contracts";
import {
  base64UrlDecode,
  base64UrlEncode,
  computeDiskTotals,
  constantTimeEqual,
  formatBytes,
  formatDuration,
  formatPairingCode,
  formatPercent,
} from "@vanta/shared";

describe("@vanta/protocol & @vanta/shared", () => {
  it("validates real metrics and agent hello frames", () => {
    const sample = {
      cpuPercent: 18.4,
      memoryUsedBytes: 8_000_000_000,
      memoryTotalBytes: 16_000_000_000,
      disks: [{ name: "C:", label: "OS", totalBytes: 500_000_000_000, freeBytes: 250_000_000_000 }],
      network: {
        online: true,
        interfaces: [{ name: "Wi-Fi", type: "Wireless80211", speedMbps: 866 }],
      },
      uptimeSec: 7200,
      collectedAt: new Date().toISOString(),
    };
    expect(metricsSchema.safeParse(sample).success).toBe(true);
    expect(agentMessageSchema.safeParse({ t: "heartbeat", d: sample }).success).toBe(true);
    expect(browserSignalSchema.safeParse({ t: "ping", d: { ts: Date.now() } }).success).toBe(true);
  });

  it("computes exponential backoff with jitter bounded by maxMs", () => {
    expect(backoffDelayMs(0, 1000, 60_000, () => 0)).toBe(500);
    expect(backoffDelayMs(0, 1000, 60_000, () => 1)).toBe(1000);
    expect(backoffDelayMs(10, 1000, 60_000, () => 1)).toBe(60_000);
  });

  it("normalizes and validates pairing codes and virtual paths", () => {
    expect(normalizePairingCode(" abcd - ef23 ")).toBe("ABCDEF23");
    expect(pairingCodeSchema.safeParse("abcd-ef23").success).toBe(true);
    expect(pairingCodeSchema.safeParse("0000-1111").success).toBe(false); // 0 and 1 excluded
    expect(virtualPathSchema.safeParse("docs/reports/q1.pdf").success).toBe(true);
    expect(virtualPathSchema.safeParse("docs/../Windows/System32").success).toBe(false);
  });

  it("round-trips base64url and formats human-readable units", () => {
    const bytes = new Uint8Array([0, 1, 2, 250, 251, 252, 253, 254, 255]);
    const encoded = base64UrlEncode(bytes);
    expect(encoded).not.toMatch(/[+/=]/);
    expect(constantTimeEqual(base64UrlDecode(encoded), bytes)).toBe(true);

    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(1024 * 1024)).toBe("1.0 MB");
    expect(formatPercent(42.56)).toBe("42.6%");
    expect(formatDuration(90061)).toBe("1d 1h");
    expect(formatPairingCode("ABCDEF23")).toBe("ABCD-EF23");
    expect(computeDiskTotals([{ totalBytes: 100, freeBytes: 40 }])).toEqual({
      usedBytes: 60,
      totalBytes: 100,
    });
  });

  it("generates a valid OpenAPI 3.1 document", () => {
    const spec = buildOpenApiSpec("https://vanta.example.com");
    expect(spec.openapi).toBe("3.1.0");
    expect(Object.keys(spec.paths)).toContain("/api/v1/devices/pair");
    expect(Object.keys(spec.paths)).toContain("/api/v1/files/list");
  });
});
