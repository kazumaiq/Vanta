import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";

function extractCookie(res: Response): string {
  const raw = res.headers.get("set-cookie") ?? "";
  return raw.split(";")[0] ?? "";
}

const SAMPLE_DEVICE = {
  hostname: "WORKSTATION-01",
  osName: "Windows 11 Pro",
  osVersion: "10.0.26100",
  osBuild: "26100",
  architecture: "X64",
  cpuModel: "AMD Ryzen 9 7950X",
  cpuCores: 16,
  cpuLogicalProcessors: 32,
  memoryTotalBytes: 34_359_738_368,
  disks: [{ name: "C:", label: "OS", totalBytes: 1_000_000_000_000, freeBytes: 400_000_000_000 }],
  agentVersion: "1.0.0",
};

async function registerUser(email: string, name = "Test Owner") {
  const res = await SELF.fetch("https://vanta.test/api/v1/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, name, password: "Password123!" }),
  });
  return { res, cookie: extractCookie(res) };
}

describe("VANTA Workers API", () => {
  it("returns health and OpenAPI specification", async () => {
    const h = await SELF.fetch("https://vanta.test/api/v1/health");
    expect(h.status).toBe(200);
    const body = (await h.json()) as { status: string; service: string };
    expect(body.status).toBe("ok");
    expect(body.service).toBe("vanta");
    expect(h.headers.get("x-content-type-options")).toBe("nosniff");
    expect(h.headers.get("x-frame-options")).toBe("DENY");

    const spec = await SELF.fetch("https://vanta.test/api/v1/openapi.json");
    expect(spec.status).toBe(200);
    const doc = (await spec.json()) as { openapi: string };
    expect(doc.openapi).toBe("3.1.0");

    const providers = await SELF.fetch("https://vanta.test/api/v1/auth/providers");
    expect(providers.status).toBe(200);
    const provBody = (await providers.json()) as { google: boolean; email: boolean };
    expect(provBody.email).toBe(true);
    expect(typeof provBody.google).toBe("boolean");
  });

  it("handles auth lifecycle, CSRF origin check, and ownership isolation", async () => {
    const { res: r1, cookie: c1 } = await registerUser("alice@vanta.test", "Alice");
    expect(r1.status).toBe(201);
    expect(c1).toContain("vanta_session=");

    // Reject duplicate email
    const dup = await registerUser("alice@vanta.test", "Alice Dup");
    expect(dup.res.status).toBe(409);

    // CSRF origin mismatch rejected
    const csrf = await SELF.fetch("https://vanta.test/api/v1/devices/pair", {
      method: "POST",
      headers: { Cookie: c1, Origin: "https://evil.example" },
    });
    expect(csrf.status).toBe(403);

    // Pair a device as Alice
    const pairRes = await SELF.fetch("https://vanta.test/api/v1/devices/pair", {
      method: "POST",
      headers: { Cookie: c1 },
    });
    expect(pairRes.status).toBe(201);
    const { code } = (await pairRes.json()) as { code: string; expiresAt: string };

    const completeRes = await SELF.fetch("https://vanta.test/api/v1/devices/pair/complete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, device: SAMPLE_DEVICE }),
    });
    expect(completeRes.status).toBe(201);
    const paired = (await completeRes.json()) as {
      deviceId: string;
      credential: string;
      account: { email: string };
    };
    expect(paired.credential.startsWith("vnt_")).toBe(true);
    expect(paired.account.email).toBe("alice@vanta.test");

    // Replay of same pairing code must fail
    const replayRes = await SELF.fetch("https://vanta.test/api/v1/devices/pair/complete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, device: SAMPLE_DEVICE }),
    });
    expect(replayRes.status).toBe(400);

    // Bob cannot access Alice's device or open a session/signaling on it
    const { cookie: c2 } = await registerUser("bob@vanta.test", "Bob");
    const bobGet = await SELF.fetch(`https://vanta.test/api/v1/devices/${paired.deviceId}`, {
      headers: { Cookie: c2 },
    });
    expect(bobGet.status).toBe(404);

    const bobSession = await SELF.fetch("https://vanta.test/api/v1/sessions", {
      method: "POST",
      headers: { Cookie: c2, "Content-Type": "application/json" },
      body: JSON.stringify({ deviceId: paired.deviceId, kind: "desktop" }),
    });
    expect(bobSession.status).toBe(404);

    const bobDelete = await SELF.fetch(`https://vanta.test/api/v1/devices/${paired.deviceId}`, {
      method: "DELETE",
      headers: { Cookie: c2 },
    });
    expect(bobDelete.status).toBe(404);

    // Logout clears session
    const out = await SELF.fetch("https://vanta.test/api/v1/auth/logout", {
      method: "POST",
      headers: { Cookie: c1 },
    });
    expect(out.status).toBe(204);

    const afterOut = await SELF.fetch("https://vanta.test/api/v1/auth/me", {
      headers: { Cookie: c1 },
    });
    expect(afterOut.status).toBe(401);
  });

  it("rotates device credentials and revokes old credential", async () => {
    const { cookie } = await registerUser("rotate@vanta.test", "Rotate");
    const pairRes = await SELF.fetch("https://vanta.test/api/v1/devices/pair", {
      method: "POST",
      headers: { Cookie: cookie },
    });
    const { code } = (await pairRes.json()) as { code: string };
    const comp = await SELF.fetch("https://vanta.test/api/v1/devices/pair/complete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, device: SAMPLE_DEVICE }),
    });
    const { credential: oldCred } = (await comp.json()) as { credential: string };

    const rot = await SELF.fetch("https://vanta.test/api/v1/agent/credentials/rotate", {
      method: "POST",
      headers: { Authorization: `Bearer ${oldCred}` },
    });
    expect(rot.status).toBe(200);
    const { credential: newCred } = (await rot.json()) as { credential: string };
    expect(newCred).not.toBe(oldCred);

    // Old credential must now be rejected
    const retryOld = await SELF.fetch("https://vanta.test/api/v1/agent/credentials/rotate", {
      method: "POST",
      headers: { Authorization: `Bearer ${oldCred}` },
    });
    expect(retryOld.status).toBe(401);
  });

  it("enforces rate limiting on pairing code generation", async () => {
    const { cookie } = await registerUser("ratelimit@vanta.test", "RL");
    let saw429 = false;
    for (let i = 0; i < 12; i++) {
      const r = await SELF.fetch("https://vanta.test/api/v1/devices/pair", {
        method: "POST",
        headers: { Cookie: cookie },
      });
      if (r.status === 429) {
        saw429 = true;
        expect(Number(r.headers.get("retry-after"))).toBeGreaterThan(0);
        break;
      }
    }
    expect(saw429).toBe(true);
  });

  it("connects agent WebSocket, records real heartbeat metrics, gates sessions, and unpairs", async () => {
    const { cookie } = await registerUser("ws@vanta.test", "WS Owner");
    const pairRes = await SELF.fetch("https://vanta.test/api/v1/devices/pair", {
      method: "POST",
      headers: { Cookie: cookie },
    });
    const { code } = (await pairRes.json()) as { code: string };
    const comp = await SELF.fetch("https://vanta.test/api/v1/devices/pair/complete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, device: SAMPLE_DEVICE }),
    });
    const { deviceId, credential } = (await comp.json()) as {
      deviceId: string;
      credential: string;
    };

    // Connect agent over WebSocket
    const wsRes = await SELF.fetch("https://vanta.test/ws/agent", {
      headers: { Upgrade: "websocket", Authorization: `Bearer ${credential}` },
    });
    expect(wsRes.status).toBe(101);
    const agentWs = wsRes.webSocket!;
    agentWs.accept();

    const received: Array<{ t: string; d?: Record<string, unknown> }> = [];
    agentWs.addEventListener("message", (ev: MessageEvent) => {
      if (typeof ev.data === "string" && ev.data.startsWith("{")) {
        received.push(JSON.parse(ev.data) as { t: string; d?: Record<string, unknown> });
      }
    });

    // Send hello with capabilities disabled by default
    agentWs.send(
      JSON.stringify({
        t: "hello",
        d: {
          protocol: 1,
          device: SAMPLE_DEVICE,
          capabilities: { remoteDesktop: false, files: false },
        },
      }),
    );

    // Send real heartbeat metrics
    agentWs.send(
      JSON.stringify({
        t: "heartbeat",
        d: {
          cpuPercent: 27.5,
          memoryUsedBytes: 12_000_000_000,
          memoryTotalBytes: 34_359_738_368,
          disks: SAMPLE_DEVICE.disks,
          network: {
            online: true,
            interfaces: [{ name: "Ethernet", type: "Ethernet", speedMbps: 1000 }],
          },
          uptimeSec: 3600,
          collectedAt: new Date().toISOString(),
        },
      }),
    );

    await new Promise((r) => setTimeout(r, 150));

    // Verify device is online and metrics are persisted
    const devRes = await SELF.fetch(`https://vanta.test/api/v1/devices/${deviceId}`, {
      headers: { Cookie: cookie },
    });
    const { device } = (await devRes.json()) as {
      device: { status: string; latestMetrics: { cpuPercent: number } | null };
    };
    expect(device.status).toBe("online");
    expect(device.latestMetrics?.cpuPercent).toBe(27.5);

    // Session must be blocked while capability is disabled
    const blockedSess = await SELF.fetch("https://vanta.test/api/v1/sessions", {
      method: "POST",
      headers: { Cookie: cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ deviceId, kind: "desktop" }),
    });
    expect(blockedSess.status).toBe(409);

    // Enable remoteDesktop from agent side
    agentWs.send(JSON.stringify({ t: "capabilities", d: { remoteDesktop: true, files: true } }));
    await new Promise((r) => setTimeout(r, 80));

    const sessRes = await SELF.fetch("https://vanta.test/api/v1/sessions", {
      method: "POST",
      headers: { Cookie: cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ deviceId, kind: "desktop" }),
    });
    expect(sessRes.status).toBe(201);
    const { session, iceServers } = (await sessRes.json()) as {
      session: { id: string; status: string };
      iceServers: unknown[];
    };
    expect(session.status).toBe("pending");
    expect(iceServers.length).toBeGreaterThan(0);

    // Agent accepts consent
    agentWs.send(
      JSON.stringify({ t: "session.response", d: { sessionId: session.id, accepted: true } }),
    );
    await new Promise((r) => setTimeout(r, 80));

    const activeSess = await SELF.fetch(`https://vanta.test/api/v1/sessions/${session.id}`, {
      headers: { Cookie: cookie },
    });
    const { session: updatedSess } = (await activeSess.json()) as { session: { status: string } };
    expect(updatedSess.status).toBe("active");

    // Unpair device
    const del = await SELF.fetch(`https://vanta.test/api/v1/devices/${deviceId}`, {
      method: "DELETE",
      headers: { Cookie: cookie },
    });
    expect(del.status).toBe(204);
    agentWs.close();
  });
});
