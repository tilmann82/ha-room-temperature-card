import { defineConfig } from "@playwright/test";

// E2E-Tests gegen die HA-Dev-Instanz (ADR 0004). Eigener Einstieg über `pnpm test:ha`,
// nie Teil von test, test:e2e oder CI. Sequenziell, ohne Trace, Video oder HTML-Report,
// damit keine Artefakte mit Zugangsdaten entstehen.
export default defineConfig({
  testDir: "e2e-ha",
  workers: 1,
  fullyParallel: false,
  retries: 0,
  reporter: "list",
  outputDir: "ha-e2e-results/artifacts",
  use: { trace: "off", video: "off" },
  projects: [
    { name: "harness", testMatch: "harness/**/*.spec.ts" },
    {
      name: "ha-setup",
      testMatch: "setup/**/*.setup.ts",
      dependencies: ["harness"],
      // `pnpm run deploy:dev` baut mit vite und passt nicht in das 30-s-Standardlimit.
      timeout: 180_000,
      teardown: "ha-teardown",
    },
    {
      name: "ha",
      testMatch: "*.spec.ts",
      testIgnore: "harness/**",
      dependencies: ["ha-setup"],
      // HA nimmt ohne serverseitige Profilsprache die Browsersprache; Zahlenformate sind deutsch.
      use: { locale: "de-DE" },
    },
    { name: "ha-teardown", testMatch: "setup/**/*.teardown.ts" },
  ],
});
