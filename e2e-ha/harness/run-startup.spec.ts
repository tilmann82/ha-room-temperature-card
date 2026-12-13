import { spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { expect, test } from "@playwright/test";
import { FAKE_TOKEN, FAKE_URL } from "./fixtures";
import { PACKAGE_DIR } from "./paths";

// Harness tests for the runner's startup paths (ADR 0004, "Start und Ablauf"):
// no .env.local and no variables at all, and a child process that cannot be started.
// Playwright must never be started in these tests.

const RUNNER = join(PACKAGE_DIR, "e2e-ha", "run.mjs");

interface RunnerResult {
  status: number | null;
  output: string;
}

const scratchDirs: string[] = [];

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

// The runner resolves .env.local one level above its own directory. A copy placed one
// level deep in a fresh temp directory therefore finds no .env.local.
function copyRunnerToScratch(): string {
  const root = mkdtempSync(join(tmpdir(), "ha-e2e-runner-"));
  scratchDirs.push(root);
  const dir = join(root, "a");
  mkdirSync(dir, { recursive: true });
  const copy = join(dir, "run.mjs");
  copyFileSync(RUNNER, copy);
  copyFileSync(join(dirname(RUNNER), "redact.mjs"), join(dir, "redact.mjs"));
  return copy;
}

function run(script: string, env: Record<string, string>): RunnerResult {
  const result = spawnSync(process.execPath, [script], {
    cwd: PACKAGE_DIR,
    env,
    encoding: "utf8",
    timeout: 30_000,
  });
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
}

test.describe("AC-2: runner without .env.local and without variables", () => {
  test("AC-2: exits with a non-zero code", () => {
    const { status } = run(copyRunnerToScratch(), baseEnv());

    expect(status).not.toBe(0);
    expect(status).not.toBeNull();
  });

  test("AC-2: names both variables and points to .env.local", () => {
    const { output } = run(copyRunnerToScratch(), baseEnv());

    expect(output).toContain("HA_E2E_URL");
    expect(output).toContain("HA_E2E_TOKEN");
    expect(output).toContain(".env.local");
  });

  test("AC-2: prints no stack trace", () => {
    const { output } = run(copyRunnerToScratch(), baseEnv());

    expect(output).toContain("HA_E2E_URL");
    expect(output).not.toMatch(/\n\s+at |Error:/);
  });

  test("AC-2: Playwright is not started", () => {
    const { output } = run(copyRunnerToScratch(), baseEnv());

    expect(output).toContain("HA_E2E_URL");
    expect(output).not.toMatch(/Running \d+ tests?|playwright test/i);
  });
});

test.describe("AC-2: runner with a whitespace-only token", () => {
  // A fake pnpm that announces itself, so a wrongly started child is visible in the output.
  function runWithBlankToken(): RunnerResult {
    const bin = mkdtempSync(join(tmpdir(), "ha-e2e-fake-pnpm-blank-"));
    scratchDirs.push(bin);
    const file = join(bin, "pnpm");
    writeFileSync(file, `#!${process.execPath}\nconsole.log("child-started");\n`);
    chmodSync(file, 0o755);
    return run(RUNNER, {
      ...baseEnv(),
      PATH: `${bin}:${dirname(process.execPath)}`,
      HA_E2E_URL: FAKE_URL,
      HA_E2E_TOKEN: "  \t  ",
    });
  }

  test("AC-2: exits with a non-zero code", () => {
    const { status } = runWithBlankToken();

    expect(status).not.toBe(0);
    expect(status).not.toBeNull();
  });

  test("AC-2: names the missing HA_E2E_TOKEN variable", () => {
    const { output } = runWithBlankToken();

    expect(output).toContain("HA_E2E_TOKEN");
  });

  test("AC-2: points to .env.local", () => {
    const { output } = runWithBlankToken();

    expect(output).toContain(".env.local");
  });

  test("AC-2: does not start the child process", () => {
    const { output } = runWithBlankToken();

    expect(output).not.toContain("child-started");
  });
});

test.describe("AC-2: runner when the child process cannot be started", () => {
  function runWithoutPnpm(): RunnerResult {
    const emptyBin = mkdtempSync(join(tmpdir(), "ha-e2e-empty-path-"));
    scratchDirs.push(emptyBin);
    return run(RUNNER, {
      ...baseEnv(),
      PATH: emptyBin,
      HA_E2E_URL: FAKE_URL,
      HA_E2E_TOKEN: FAKE_TOKEN,
    });
  }

  test("AC-2: exits with a non-zero code", () => {
    const { status } = runWithoutPnpm();

    expect(status).not.toBe(0);
    expect(status).not.toBeNull();
  });

  test("AC-2: prints a message that names pnpm", () => {
    const { output } = runWithoutPnpm();

    expect(output).toContain("pnpm");
  });

  test("AC-2: message never contains the token or url value", () => {
    const { output } = runWithoutPnpm();

    expect(output.includes(FAKE_TOKEN), "output contains the token").toBe(false);
    expect(output).not.toContain(FAKE_URL);
  });
});
