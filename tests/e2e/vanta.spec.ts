import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const ROOT = join(import.meta.dirname, "../..");

function findAgentCli(): string {
  const candidates = [
    join(ROOT, "dist/windows/vanta-agent.exe"),
    join(
      ROOT,
      "apps/windows-agent/src/Vanta.Agent.Cli/bin/Release/net10.0-windows/vanta-agent.exe",
    ),
  ];
  for (const p of candidates) {
    if (existsSync(p)) return p;
  }
  throw new Error("vanta-agent.exe not found; build Windows agent first");
}

test.describe("VANTA End-to-End Platform", () => {
  test("landing page accessibility & zero horizontal overflow", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("УДАЛЁННЫЙ ДОСТУП.");

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);

    const a11y = await new AxeBuilder({ page }).analyze();
    const serious = a11y.violations.filter(
      (v) => v.impact === "critical" || v.impact === "serious",
    );
    expect(serious).toEqual([]);
  });

  test("full lifecycle: register, pair real Windows agent, live heartbeat metrics, unpair", async ({
    page,
  }, testInfo) => {
    // Run the full agent lifecycle once on desktop project; mobile project tests responsive flows separately.
    if (testInfo.project.name !== "desktop") {
      await page.goto("/register");
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(overflow).toBe(false);
      await page.goto("/login");
      const overflowLogin = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(overflowLogin).toBe(false);
      return;
    }

    const email = `e2e-${Date.now()}@vanta.test`;
    const dataDir = mkdtempSync(join(tmpdir(), "vanta-e2e-"));
    const agentExe = findAgentCli();
    let agentProc: ReturnType<typeof spawn> | null = null;

    try {
      // 1. Register account
      await page.goto("/register");
      await page.getByLabel("Full name").fill("E2E Owner");
      await page.getByLabel("Email").fill(email);
      await page.getByLabel("Password").fill("Password123!");
      await page.getByRole("button", { name: "Create account" }).click();
      await expect(page).toHaveURL(/\/dashboard/);

      // 2. Generate real pairing code
      await page
        .getByRole("button", { name: /Generate Pairing Code|Pair Device/i })
        .first()
        .click();
      const codeEl = page.getByTestId("pairing-code");
      await expect(codeEl).toBeVisible();
      const pairingCode = (await codeEl.textContent())!.trim();
      expect(pairingCode).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/);

      // 3. Pair REAL Windows Agent CLI against local Worker
      const pairOut = execFileSync(
        agentExe,
        ["pair", "--server", "http://127.0.0.1:5173", "--code", pairingCode, "--data-dir", dataDir],
        { encoding: "utf8" },
      );
      const pairEvent = JSON.parse(pairOut.trim()) as {
        event: string;
        deviceId: string;
        deviceName: string;
      };
      expect(pairEvent.event).toBe("paired");

      // 4. Start REAL Windows Agent sending live Win32 telemetry heartbeats
      agentProc = spawn(agentExe, ["run", "--data-dir", dataDir, "--heartbeat-sec", "5"], {
        stdio: ["ignore", "pipe", "pipe"],
      });

      const sawHeartbeat = new Promise<void>((resolve, reject) => {
        const timer = setTimeout(
          () => reject(new Error("Timed out waiting for agent heartbeat")),
          20_000,
        );
        agentProc!.stdout?.on("data", (chunk: Buffer) => {
          const text = chunk.toString("utf8");
          if (text.includes('"event":"heartbeat"')) {
            clearTimeout(timer);
            resolve();
          }
        });
      });
      await sawHeartbeat;

      // 5. Close pairing modal, refresh, verify device appears Online with real metrics
      await page.getByRole("button", { name: "Close dialog" }).click();
      await page.getByRole("button", { name: "Refresh" }).click();
      await expect(page.getByText(pairEvent.deviceName)).toBeVisible({ timeout: 10_000 });
      await expect(page.getByText("Online", { exact: true })).toBeVisible();
      await expect(page.getByText("CPU")).toBeVisible();
      await expect(page.getByText("Memory")).toBeVisible();

      // 6. Navigate to Device Details, Monitoring, History, Security, Account
      await page.getByText(pairEvent.deviceName).click();
      await expect(page).toHaveURL(new RegExp(`/devices/${pairEvent.deviceId}`));
      await expect(page.getByText("Hardware & System")).toBeVisible();

      await page.getByRole("link", { name: "Monitoring" }).click();
      await expect(page.getByRole("heading", { name: "System Monitoring" })).toBeVisible();

      await page.getByRole("link", { name: "History" }).click();
      await expect(page.getByRole("heading", { name: "Connection History" })).toBeVisible();

      await page.getByRole("link", { name: "Security" }).click();
      await expect(page.getByRole("heading", { name: "Security Settings" })).toBeVisible();

      await page.getByRole("link", { name: "Account" }).click();
      await expect(page.getByRole("heading", { name: "Account Settings" })).toBeVisible();

      // 7. Unpair device and confirm real Windows Agent receives revocation (exit code 3)
      const exitCodePromise = new Promise<number | null>((resolve) => {
        agentProc!.once("exit", (code) => resolve(code));
      });

      await page.goto(`/devices/${pairEvent.deviceId}`);
      await page.getByRole("button", { name: "Unpair" }).click();
      await page.getByRole("button", { name: "Unpair Device" }).click();
      await expect(page).toHaveURL(/\/dashboard/);

      const exitCode = await exitCodePromise;
      expect(exitCode).toBe(3);
    } finally {
      agentProc?.kill();
      rmSync(dataDir, { recursive: true, force: true });
    }
  });
});
