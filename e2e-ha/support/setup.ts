import type { HaClient } from "./ha-client";
import { provision } from "./provision";
import { runSetupPreflight } from "./setup-preflight";

export interface SetupOptions {
  env: NodeJS.ProcessEnv;
  createClient: (options: { url: string; token: string }) => HaClient;
  deploy: () => Promise<void>;
  readBuild: () => Promise<string>;
  warn?: (message: string) => void;
}

/** Klebecode des Setup-Projekts: Läuferprüfung und Preflight, dann Sollzustand herstellen. */
export async function runSetup({
  env,
  createClient,
  deploy,
  readBuild,
  warn,
}: SetupOptions): Promise<void> {
  let client: HaClient | undefined;
  await runSetupPreflight({
    env,
    warn,
    createClient: (options) => {
      client = createClient(options);
      return client;
    },
  });
  if (!client) throw new Error("Interner Fehler: Kein HA-Client erzeugt.");
  await provision({ client, deploy, readBuild });
}
