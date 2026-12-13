import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { expect, test } from "@playwright/test";
import { FAKE_TOKEN, FAKE_URL, GIT_DIR } from "./fixtures";
import { PACKAGE_DIR } from "./paths";

// Harness tests for the wiring of guard.mjs in run.mjs (ADR 0004, AC-16/AC-17): the post-run
// check must fail the run when the child left a forbidden artifact or the token in a scanned
// directory. A fake `pnpm` creates the files; they live in a dedicated, git-ignored folder
// below ha-e2e-results/ and are removed after each test.

const RUNNER = join(PACKAGE_DIR, "e2e-ha", "run.mjs");
const SCRATCH_RESULTS = join(PACKAGE_DIR, "ha-e2e-results", "guard-wiring-test");

// Further token-scan folders (ADR 0005, "Prüfkriterium"), all git-ignored.
const OTHER_SCAN_DIRS = {
  "dist/": join(PACKAGE_DIR, "dist", "guard-wiring-test"),
  "dev/homeassistant/config/www/cards/": join(
    PACKAGE_DIR,
    "dev",
    "homeassistant",
    "config",
    "www",
    "cards",
    "guard-wiring-test",
  ),
  "test-results/": join(PACKAGE_DIR, "test-results", "guard-wiring-test"),
};

const scratchDirs: string[] = [];

test.afterEach(() => {
  rmSync(SCRATCH_RESULTS, { recursive: true, force: true });
  for (const dir of Object.values(OTHER_SCAN_DIRS)) rmSync(dir, { recursive: true, force: true });
});

test.afterAll(() => {
  for (const dir of scratchDirs) rmSync(dir, { recursive: true, force: true });
});

function baseEnv(): Record<string, string> {
  return Object.fromEntries(
    Object.entries(process.env).filter(
      (entry): entry is [string, string] =>
        entry[1] !== undefined &&
        !entry[0].startsWith("PW_") &&
        !entry[0].startsWith("PLAYWRIGHT_") &&
        !entry[0].startsWith("HA_E2E_"),
    ),
  );
}

/** Runs the runner with a fake `pnpm` that writes `fileName` with `content` and exits 0. */
function runLeaving(
  fileName: string,
  content: string,
  targetDir: string = SCRATCH_RESULTS,
): { status: number | null; output: string } {
  const bin = mkdtempSync(join(tmpdir(), "ha-e2e-fake-pnpm-"));
  scratchDirs.push(bin);
  const pnpm = join(bin, "pnpm");
  writeFileSync(
    pnpm,
    [
      `#!${process.execPath}`,
      'import { mkdirSync, writeFileSync } from "node:fs";',
      'import { join } from "node:path";',
      `mkdirSync(${JSON.stringify(targetDir)}, { recursive: true });`,
      `writeFileSync(join(${JSON.stringify(targetDir)}, ${JSON.stringify(fileName)}), ${JSON.stringify(content)});`,
      "process.exitCode = 0;",
      "",
    ].join("\n"),
  );
  chmodSync(pnpm, 0o755);
  mkdirSync(targetDir, { recursive: true });
  const result = spawnSync(process.execPath, [RUNNER], {
    cwd: PACKAGE_DIR,
    env: {
      ...baseEnv(),
      PATH: `${bin}:${dirname(process.execPath)}:${GIT_DIR}`,
      HA_E2E_URL: FAKE_URL,
      HA_E2E_TOKEN: FAKE_TOKEN,
    },
    encoding: "utf8",
    timeout: 30_000,
  });
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
}

test.describe("AC-16: a forbidden artifact left by the child fails the run", () => {
  test("AC-16: a trace.zip makes the run exit non-zero", () => {
    const { status } = runLeaving("trace.zip", "not a real trace");

    expect(status).not.toBe(0);
  });

  test("AC-16: the message names the artifact path", () => {
    const { output } = runLeaving("trace.zip", "not a real trace");

    expect(output).toContain(join("guard-wiring-test", "trace.zip"));
  });
});

test.describe("AC-17: the token in a scanned file fails the run", () => {
  test("AC-17: a file containing the token makes the run exit non-zero", () => {
    const { status } = runLeaving("leak.txt", `Authorization: Bearer ${FAKE_TOKEN}`);

    expect(status).not.toBe(0);
  });

  test("AC-17: the message names the file", () => {
    const { output } = runLeaving("leak.txt", `Authorization: Bearer ${FAKE_TOKEN}`);

    expect(output).toContain(join("guard-wiring-test", "leak.txt"));
  });

  test("AC-17: the message never contains the token", () => {
    const { output } = runLeaving("leak.txt", `Authorization: Bearer ${FAKE_TOKEN}`);

    expect(output.includes(FAKE_TOKEN), "output contains the token").toBe(false);
  });

  for (const [label, dir] of Object.entries(OTHER_SCAN_DIRS)) {
    test(`AC-17: a file containing the token in ${label} makes the run exit non-zero`, () => {
      const { status, output } = runLeaving("leak.txt", `Bearer ${FAKE_TOKEN}`, dir);

      expect(status, output.replaceAll(FAKE_TOKEN, "<token>")).not.toBe(0);
      expect(output).toContain(join("guard-wiring-test", "leak.txt"));
    });
  }

  test("AC-17: a harmless file in the scanned folder keeps the run green", () => {
    const { status } = runLeaving("notes.txt", "nothing secret here");

    expect(status).toBe(0);
  });
});
