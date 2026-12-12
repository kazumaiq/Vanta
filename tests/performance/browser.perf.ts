import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test, expect } from "@playwright/test";

test("measure landing and dashboard load performance", async ({ page }, testInfo) => {
  const t0 = performance.now();
  await page.goto("/", { waitUntil: "load" });
  const landingLoadMs = Math.round(performance.now() - t0);

  const navTiming = await page.evaluate(() => {
    const nav = performance.getEntriesByType("navigation")[0] as
      PerformanceNavigationTiming | undefined;
    const fcp = performance.getEntriesByName("first-contentful-paint")[0];
    return {
      domContentLoadedMs: nav ? Math.round(nav.domContentLoadedEventEnd) : null,
      loadEventMs: nav ? Math.round(nav.loadEventEnd) : null,
      fcpMs: fcp ? Math.round(fcp.startTime) : null,
    };
  });

  // Register and measure dashboard first render
  const email = `perf-${testInfo.project.name}-${Date.now()}@vanta.test`;
  await page.goto("/register");
  await page.getByLabel("Full name").fill("Perf User");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("Password123!");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/dashboard/);

  const d0 = performance.now();
  await page.goto("/dashboard", { waitUntil: "networkidle" });
  const dashboardLoadMs = Math.round(performance.now() - d0);

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(overflow).toBe(false);

  const outDir = join(import.meta.dirname, "results");
  mkdirSync(outDir, { recursive: true });
  const result = {
    project: testInfo.project.name,
    measuredAt: new Date().toISOString(),
    landingLoadMs,
    dashboardLoadMs,
    ...navTiming,
    horizontalOverflow: overflow,
  };
  writeFileSync(join(outDir, `${testInfo.project.name}.json`), JSON.stringify(result, null, 2));
  console.log("PERF_RESULT:", JSON.stringify(result));
});
