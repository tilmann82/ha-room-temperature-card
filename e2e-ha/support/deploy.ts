import { execFile } from "node:child_process";

/** Repo-Wurzel dieses Kartenpakets. */
export const PACKAGE_DIR = new URL("../../", import.meta.url);
/** Ergebnis von `pnpm run deploy:dev`. */
export const BUILD_FILE = new URL("dist/room-temperature-card.js", PACKAGE_DIR);

export interface DeployOptions {
  command?: string;
  args?: string[];
  env?: NodeJS.ProcessEnv;
}

const OUTPUT_LIMIT = 4000;
const BUFFER_LIMIT = 16 * 1024 * 1024;

function maskToken(text: string, token: string | undefined): string {
  return token ? text.replaceAll(token, "***") : text;
}

/**
 * Baut den Deploy-Lauf: schlägt mit Exit-Code und dem Ende der Ausgabe (höchstens 4000 Zeichen,
 * Token maskiert) fehl.
 */
export function createDeploy({
  command = "pnpm",
  args = ["run", "deploy:dev"],
  env = process.env,
}: DeployOptions = {}): () => Promise<void> {
  return () =>
    new Promise((resolve, reject) => {
      execFile(
        command,
        args,
        { cwd: PACKAGE_DIR, env, maxBuffer: BUFFER_LIMIT },
        (error, stdout, stderr) => {
          if (!error) {
            resolve();
            return;
          }
          const output = maskToken(`${stdout}${stderr}`, env.HA_E2E_TOKEN).slice(-OUTPUT_LIMIT);
          const reason =
            error.code === undefined || error.code === null
              ? `Signal ${String(error.signal)}`
              : `Exit-Code ${String(error.code)}`;
          reject(new Error(`${command} ${args.join(" ")} fehlgeschlagen (${reason}).\n${output}`));
        },
      );
    });
}

export const deploy = createDeploy();
