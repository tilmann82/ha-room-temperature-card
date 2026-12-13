import { test as teardown } from "@playwright/test";
import { createHaClient } from "../support/ha-client";
import { runTeardown } from "../support/teardown";

// Teardown-Projekt `ha-teardown` (ADR 0004): Testentität löschen, Demo-Temperatur zurücksetzen, prüfen.
teardown("AC-10, AC-11: remove the test entity and reset the demo temperature", async () => {
  await runTeardown({ env: process.env, createClient: createHaClient });
});
