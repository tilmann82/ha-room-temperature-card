import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { expect, test } from "@playwright/test";
import { FAKE_TOKEN, FAKE_URL, GIT_DIR } from "./fixtures";
import { PACKAGE_DIR } from "./paths";

// Harness tests for the runner's output filtering (ADR 0004, increment 2). A fake `pnpm`
// executable in a temp directory stands in for Playwright: it prints a scripted output
// (containing the fake token) and exits with a scripted code. No HA, no real Playwright.

const RUNNER = join(PACKAGE_DIR, "e2e-ha", "run.mjs");

interface RunnerResult {
  status: number | null;
  stdout: string;
  stderr: string;
}

interface FakeChild {
  /** Chunks written to stdout, each followed by a short pause so they arrive separately. */
  stdout?: string[];
  stderr?: string[];
  exitCode?: number;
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

function installFakePnpm(script: FakeChild): string {
  const bin = mkdtempSync(join(tmpdir(), "ha-e2e-fake-pnpm-"));
  scratchDirs.push(bin);
  const file = join(bin, "pnpm");
  const body = [
    `#!${process.execPath}`,
    `const script = ${JSON.stringify(script)};`,
    "const pause = () => new Promise((resolve) => setTimeout(resolve, 30));",
    "for (const chunk of script.stdout ?? []) { process.stdout.write(chunk); await pause(); }",
    "for (const chunk of script.stderr ?? []) { process.stderr.write(chunk); await pause(); }",
    "process.exitCode = script.exitCode ?? 0;",
    "",
  ].join("\n");
  writeFileSync(file, body);
  chmodSync(file, 0o755);
  return bin;
}

function runWithFakeChild(script: FakeChild): RunnerResult {
  const bin = installFakePnpm(script);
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
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

test.describe("AC-15: runner filters the child's console output", () => {
  test("AC-15: token printed by the child on stdout is masked", () => {
    const { stdout } = runWithFakeChild({ stdout: [`token=${FAKE_TOKEN}\n`] });

    expect(stdout).toContain("token=***");
  });

  test("AC-15: token printed by the child on stdout never reaches the runner's output", () => {
    const { stdout, stderr } = runWithFakeChild({ stdout: [`token=${FAKE_TOKEN}\n`] });

    expect(`${stdout}${stderr}`.includes(FAKE_TOKEN), "output contains the token").toBe(false);
  });

  test("AC-15: token printed by the child on stderr is masked", () => {
    const { stderr } = runWithFakeChild({ stderr: [`Error: bad ${FAKE_TOKEN}\n`] });

    expect(stderr).toContain("Error: bad ***");
  });

  test("AC-15: token printed by the child on stderr never reaches the runner's output", () => {
    const { stdout, stderr } = runWithFakeChild({ stderr: [`Error: bad ${FAKE_TOKEN}\n`] });

    expect(`${stdout}${stderr}`.includes(FAKE_TOKEN), "output contains the token").toBe(false);
  });

  test("AC-15: token split across two child writes is masked", () => {
    const half = Math.floor(FAKE_TOKEN.length / 2);

    const { stdout, stderr } = runWithFakeChild({
      stdout: [`value ${FAKE_TOKEN.slice(0, half)}`, `${FAKE_TOKEN.slice(half)} end\n`],
    });

    expect(`${stdout}${stderr}`.includes(FAKE_TOKEN), "output contains the token").toBe(false);
    expect(stdout).toContain("value *** end");
  });

  test("AC-15: token in the last line without newline is masked", () => {
    const { stdout, stderr } = runWithFakeChild({ stdout: [`final ${FAKE_TOKEN}`] });

    expect(`${stdout}${stderr}`.includes(FAKE_TOKEN), "output contains the token").toBe(false);
    expect(stdout).toContain("final ***");
  });

  test("AC-15: output without the token is passed through unchanged", () => {
    const { stdout, stderr } = runWithFakeChild({
      stdout: ["Running 3 tests using 1 worker\n", "  3 passed (1.2s)\n"],
      stderr: ["a warning line\n"],
    });

    expect(stdout).toContain("Running 3 tests using 1 worker\n  3 passed (1.2s)\n");
    expect(stderr).toContain("a warning line\n");
  });
});

test.describe("AC-15: runner fails the run when something was masked", () => {
  test("AC-15: exits non-zero although the child exited with 0", () => {
    const { status } = runWithFakeChild({ stdout: [`leak ${FAKE_TOKEN}\n`], exitCode: 0 });

    expect(status).not.toBe(0);
    expect(status).not.toBeNull();
  });

  test("AC-15: the message states that output was masked", () => {
    const { stdout, stderr } = runWithFakeChild({ stdout: [`leak ${FAKE_TOKEN}\n`] });

    expect(`${stdout}${stderr}`).toMatch(/maskiert/i);
  });

  test("AC-15: the message never contains the token", () => {
    const { stdout, stderr } = runWithFakeChild({ stdout: [`leak ${FAKE_TOKEN}\n`] });

    expect(`${stdout}${stderr}`.includes(FAKE_TOKEN), "output contains the token").toBe(false);
  });

  test("AC-15: a leak on stderr alone also fails the run", () => {
    const { status, stdout, stderr } = runWithFakeChild({
      stderr: [`leak ${FAKE_TOKEN}\n`],
      exitCode: 0,
    });

    expect(status).not.toBe(0);
    expect(`${stdout}${stderr}`).toMatch(/maskiert/i);
  });

  test("AC-15: a clean run with exit code 0 stays green", () => {
    const { status, stdout, stderr } = runWithFakeChild({
      stdout: ["  1 passed (0.5s)\n"],
      exitCode: 0,
    });

    expect(status).toBe(0);
    expect(`${stdout}${stderr}`).not.toMatch(/maskiert/i);
  });

  test("AC-15: a clean run passes the child's non-zero exit code through", () => {
    const { status } = runWithFakeChild({ stdout: ["  1 failed\n"], exitCode: 1 });

    expect(status).toBe(1);
  });
});
