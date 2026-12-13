import { defineConfig, devices } from "@playwright/test";

// Browser-Tests laufen nur gegen die gebaute Karte (dist/) auf einer lokalen Testseite ohne
// Home Assistant (ADR 0003, Entscheidung 5A). Nur Chromium.
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: "list",
  use: { ...devices["Desktop Chrome"], trace: "on-first-retry" },
  projects: [{ name: "chromium" }],
});
