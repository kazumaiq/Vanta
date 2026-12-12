import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  testMatch: "**/*.perf.ts",
  timeout: 45_000,
  retries: 0,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: "http://127.0.0.1:5173",
    channel: "chrome",
    headless: true,
  },
  projects: [
    { name: "desktop-perf", use: { viewport: { width: 1280, height: 800 } } },
    {
      name: "mobile-perf",
      use: { ...devices["iPhone 14"], defaultBrowserType: "chromium", channel: "chrome" },
    },
  ],
});
