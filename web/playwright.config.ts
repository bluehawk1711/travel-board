import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  timeout: 90_000,
  workers: 1,
  outputDir: "../tmp/playwright",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: process.env.OUTCASTS_E2E_WEB_URL ?? "http://localhost:3000",
    launchOptions: { executablePath: process.env.OUTCASTS_E2E_CHROMIUM },
    trace: "retain-on-failure",
  },
});
