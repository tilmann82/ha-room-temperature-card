import { readHaEnv } from "./env";
import type { HaClient } from "./ha-client";
import { runPreflight } from "./preflight";

export interface SetupPreflightOptions {
  env: NodeJS.ProcessEnv;
  createClient: (options: { url: string; token: string }) => Pick<HaClient, "rest" | "currentUser">;
  /** Standard: console.warn. */
  warn?: (message: string) => void;
}

/** Läuferprüfung zuerst, dann Preflight; eine Versionswarnung bricht nicht ab. */
export async function runSetupPreflight({
  env,
  createClient,
  warn = (message) => console.warn(message),
}: SetupPreflightOptions): Promise<void> {
  const { url, token } = readHaEnv(env);
  const { warning } = await runPreflight(createClient({ url, token }), url);
  if (warning) warn(warning);
}
