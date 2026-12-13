import { readFile } from "node:fs/promises";
import { test as setup } from "@playwright/test";
import { BUILD_FILE, deploy } from "../support/deploy";
import { createHaClient } from "../support/ha-client";
import { runSetup } from "../support/setup";

// Setup-Projekt `ha-setup` (ADR 0004): Läuferprüfung, Preflight, dann Sollzustand der Instanz herstellen.
setup("AC-3 to AC-9: preflight and desired state of the HA instance", async () => {
  await runSetup({
    env: process.env,
    createClient: createHaClient,
    deploy,
    readBuild: () => readFile(BUILD_FILE, "utf8"),
  });
});
