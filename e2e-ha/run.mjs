import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createRedactor, pipeThroughRedactor } from "./redact.mjs";

// Einstieg für `pnpm test:ha` (ADR 0004). Lädt .env.local aus dem Repo-Root, prüft die
// Variablen und startet erst dann Playwright. Die eigenen Meldungen von run.mjs nennen nie
// Werte, nur Variablennamen. stdout/stderr des Kindprozesses laufen durch redact.mjs; wurde
// das Token dabei maskiert, schlägt der Lauf fehl. SIGINT/SIGTERM/SIGHUP werden ans Kind
// weitergereicht, die restliche Ausgabe wird weiter maskiert und der Lauf endet mit Fehlercode.
//
// Das Kind läuft in einer eigenen Prozessgruppe (detached) und ohne stdin. Grund: Strg+C schickt
// SIGINT an die ganze Vordergrundgruppe, das Kind bekäme es sonst doppelt (direkt vom Terminal
// und vom Wrapper), und Playwright bricht beim zweiten SIGINT hart ab. So kommt jedes Signal
// genau einmal an, und zwar vom Wrapper an die Gruppe des Kindes (inklusive dessen Kindprozessen).
// Konsequenz: Wird der Wrapper selbst mit SIGKILL beendet, kann das Kind verwaist weiterlaufen.
// Das fängt Inkrement 5 mit dem Teardown-Lauf 4a ab.

const PACKAGE_DIR = fileURLToPath(new URL("../", import.meta.url));
const REPO_ROOT = fileURLToPath(new URL("../", import.meta.url));
const TOKEN_SCAN_DIRS = [
  fileURLToPath(new URL("../ha-e2e-results/", import.meta.url)),
  fileURLToPath(new URL("../dist/", import.meta.url)),
  fileURLToPath(new URL("../dev/homeassistant/config/www/cards/", import.meta.url)),
  fileURLToPath(new URL("../test-results/", import.meta.url)),
];
const ENV_FILE = fileURLToPath(new URL("../.env.local", import.meta.url));
const REQUIRED = ["HA_E2E_URL", "HA_E2E_TOKEN"];
/** @type {NodeJS.Signals[]} */
const FORWARDED_SIGNALS = ["SIGINT", "SIGTERM", "SIGHUP"];

/**
 * @param {unknown} error
 * @returns {string}
 */
function describeError(error) {
  const code = error instanceof Error && "code" in error ? String(error.code) : "unbekannt";
  const message = error instanceof Error ? error.message : String(error);
  return `${code}: ${message}`;
}

/**
 * Sendet das Signal an die Prozessgruppe des Kindes, sonst nur ans Kind.
 * @param {import("node:child_process").ChildProcess | null} child
 * @param {NodeJS.Signals} signal
 */
function signalChild(child, signal) {
  if (!child) return;
  try {
    if (child.pid === undefined) throw new Error("kein pid");
    process.kill(-child.pid, signal);
  } catch {
    child.kill(signal);
  }
}

/**
 * @returns {string | null} Ausgabe von `git status --porcelain`; null, wenn git nicht lesbar ist
 * (z. B. nicht im PATH). Der Lauf gilt dann als fehlgeschlagen, weil Änderungen nicht prüfbar sind.
 */
function readGitStatus() {
  const result = spawnSync("git", ["status", "--porcelain", "-uall"], {
    cwd: REPO_ROOT,
    encoding: "utf8",
  });
  return result.status === 0 ? result.stdout : null;
}

/** @returns {Promise<number>} Exit-Code des Runners. */
async function main() {
  try {
    // Werte aus der Shell haben Vorrang vor der Datei.
    process.loadEnvFile(ENV_FILE);
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
  }

  const missing = REQUIRED.filter((name) => !process.env[name]?.trim());
  if (missing.length > 0) {
    console.error(
      `Fehlende Variable(n): ${missing.join(", ")}. Bitte in .env.local im Repo-Root setzen (Vorlage: .env.example).`,
    );
    return 1;
  }

  // Erst nach der Variablenprüfung geladen: Die Startup-Tests kopieren run.mjs samt redact.mjs
  // in ein Scratch-Verzeichnis, dort fehlt guard.mjs, und der Lauf endet vorher.
  const { filterArgs, findForbiddenArtifacts, findTokenInFiles, newStatusEntries } = await import(
    "./guard.mjs"
  );
  const filtered = filterArgs(process.argv.slice(2));
  if (!filtered.ok) {
    console.error(filtered.message);
    return 1;
  }

  const token = process.env.HA_E2E_TOKEN ?? "";

  /** @type {string[]} */
  const findings = [];
  /** @type {NodeJS.Signals | null} */
  let forwardedSignal = null;
  /** @type {import("node:child_process").ChildProcess | null} */
  let child = null;

  /** @type {Map<NodeJS.Signals, () => void>} */
  const handlers = new Map();
  for (const signal of FORWARDED_SIGNALS) {
    const handler = () => {
      forwardedSignal ??= signal;
      signalChild(child, signal);
    };
    handlers.set(signal, handler);
    process.on(signal, handler);
  }

  let masked = false;

  /**
   * Startet `pnpm exec playwright test -c playwright.ha.config.ts ...extraArgs` mit maskierter Ausgabe.
   * @param {string[]} extraArgs
   * @returns {Promise<{ error?: Error, status?: number | null, signal?: NodeJS.Signals | null }>}
   */
  async function runPlaywright(extraArgs) {
    // DEBUG_FILE würde Playwright-Debug-Logs samt Request-Headern (Token) auf die Platte schreiben.
    const { DEBUG_FILE: _debugFile, ...childEnv } = process.env;
    const running = spawn(
      "pnpm",
      ["exec", "playwright", "test", "-c", "playwright.ha.config.ts", ...extraArgs],
      {
        cwd: PACKAGE_DIR,
        env: { ...childEnv, HA_E2E_RUNNER: "1" },
        stdio: ["ignore", "pipe", "pipe"],
        detached: true,
      },
    );
    child = running;

    // Ein Maskierer je Stream, damit sich halbe Zeilen von stdout und stderr nicht vermischen.
    const stdoutRedactor = createRedactor(token);
    const stderrRedactor = createRedactor(token);

    /** @param {Promise<void>} pipe */
    const guard = (pipe) =>
      pipe.catch((error) => {
        findings.push(
          `Die Ausgabe von pnpm konnte nicht weitergeleitet werden (${describeError(error)}).`,
        );
        running.kill("SIGTERM");
      });
    const { stdout, stderr } = running;
    if (!stdout || !stderr) throw new Error("Kindprozess ohne stdout/stderr-Pipe gestartet.");
    const piping = Promise.all([
      guard(pipeThroughRedactor(stdout, process.stdout, stdoutRedactor)),
      guard(pipeThroughRedactor(stderr, process.stderr, stderrRedactor)),
    ]);

    const result = await new Promise((resolve) => {
      running.once("error", (error) => resolve({ error }));
      running.once("close", (status, signal) => resolve({ status, signal }));
    });
    await piping;
    masked ||= stdoutRedactor.count > 0 || stderrRedactor.count > 0;
    return result;
  }

  const statusBefore = readGitStatus();
  const outcome = await runPlaywright(filtered.args);

  // Schritt 4a: Nach einem Abbruch per Signal räumt ein eigener Lauf des Teardown-Projekts auf,
  // genau einmal und ohne Abhängigkeiten (kein Setup, kein Deploy).
  const abortedBySignal = outcome.signal ?? forwardedSignal;
  /** @type {Awaited<ReturnType<typeof runPlaywright>> | null} */
  const cleanup = abortedBySignal
    ? await runPlaywright(["--project=ha-teardown", "--no-deps"])
    : null;
  for (const [signal, handler] of handlers) process.off(signal, handler);

  if (cleanup && (cleanup.error || cleanup.signal || cleanup.status !== 0)) {
    findings.push(
      "Aufräumen nach dem Abbruch fehlgeschlagen (falls die Vorbereitung lief): Testentität und Demo-Temperatur auf der Instanz prüfen (pnpm test:ha erneut starten räumt beim nächsten Setup auf).",
    );
  }
  if (outcome.error) {
    findings.push(
      `pnpm konnte nicht gestartet werden (${describeError(outcome.error)}). Ist pnpm installiert und im PATH?`,
    );
  }
  if (abortedBySignal) {
    findings.push(
      outcome.signal
        ? `pnpm wurde durch das Signal ${outcome.signal} beendet.`
        : `Der Lauf wurde durch das Signal ${abortedBySignal} abgebrochen.`,
    );
  }
  if (masked) {
    findings.push(
      "Die Ausgabe enthielt das HA-Token und wurde maskiert. Der Lauf gilt deshalb als fehlgeschlagen.",
    );
  }

  // Nachkontrolle (AC-16 bis AC-18): nur Pfade und Statuszeilen melden, nie Inhalte.
  for (const path of await findForbiddenArtifacts(PACKAGE_DIR)) {
    findings.push(`Verbotenes Artefakt gefunden: ${path}`);
  }
  for (const path of await findTokenInFiles(TOKEN_SCAN_DIRS, token)) {
    findings.push(`Das HA-Token steht in der Datei: ${path}`);
  }
  const statusAfter = readGitStatus();
  if (statusBefore === null || statusAfter === null) {
    findings.push("git status nicht lesbar, Änderungen im Repo konnten nicht geprüft werden.");
  } else {
    for (const entry of newStatusEntries(statusBefore, statusAfter)) {
      findings.push(`Neue oder geänderte Datei im Repo während des Laufs: ${entry}`);
    }
  }

  for (const finding of findings) console.error(finding);
  if (findings.length > 0) return 1;
  return outcome.status ?? 1;
}

process.exitCode = await main();
