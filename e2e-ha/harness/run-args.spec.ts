import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { expect, test } from "@playwright/test";
import { FAKE_TOKEN, FAKE_URL, GIT_DIR } from "./fixtures";
import { PACKAGE_DIR } from "./paths";

// Harness tests for the argument filter wiring in run.mjs (ADR 0004, increment 6). A fake `pnpm`
// records its argv in a file; if it is never started, no file exists. No HA, no real Playwright.

const RUNNER = join(PACKAGE_DIR, "e2e-ha", "run.mjs");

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

interface Outcome {
  status: number | null;
  output: string;
  /** argv of every fake pnpm start, one array per start; empty when it never started. */
  starts: string[][];
}

function runWithArgs(args: string[]): Outcome {
  const dir = mkdtempSync(join(tmpdir(), "ha-e2e-args-"));
  scratchDirs.push(dir);
  const record = join(dir, "argv.jsonl");
  const pnpm = join(dir, "pnpm");
  writeFileSync(
    pnpm,
    [
      `#!${process.execPath}`,
      'import { appendFileSync } from "node:fs";',
      `appendFileSync(${JSON.stringify(record)}, JSON.stringify(process.argv.slice(2)) + "\\n");`,
      "",
    ].join("\n"),
  );
  chmodSync(pnpm, 0o755);
  const result = spawnSync(process.execPath, [RUNNER, ...args], {
    cwd: PACKAGE_DIR,
    env: {
      ...baseEnv(),
      PATH: `${dir}:${dirname(process.execPath)}:${GIT_DIR}`,
      HA_E2E_URL: FAKE_URL,
      HA_E2E_TOKEN: FAKE_TOKEN,
    },
    encoding: "utf8",
    timeout: 30_000,
  });
  const starts = existsSync(record)
    ? readFileSync(record, "utf8")
        .split("\n")
        .filter((line) => line !== "")
        .map((line) => JSON.parse(line) as string[])
    : [];
  return { status: result.status, output: `${result.stdout}${result.stderr}`, starts };
}

test.describe("AC-15: run.mjs filters its arguments before starting Playwright", () => {
  test("AC-15: --no-deps makes the runner exit with a non-zero code", () => {
    const { status } = runWithArgs(["--no-deps"]);

    expect(status).not.toBe(0);
  });

  test("AC-15: --no-deps prevents Playwright from being started", () => {
    const { starts } = runWithArgs(["--no-deps"]);

    expect(starts).toEqual([]);
  });

  test("AC-15: the rejection message names the argument and not the token", () => {
    const { output } = runWithArgs(["--no-deps"]);

    expect(output).toContain("--no-deps");
    expect(output.includes(FAKE_TOKEN), "output contains the token").toBe(false);
  });

  test("AC-16: --trace=on is rejected without starting Playwright", () => {
    const { status, starts } = runWithArgs(["--trace=on"]);

    expect(status).not.toBe(0);
    expect(starts).toEqual([]);
  });

  test("AC-15: --project=harness is passed on to Playwright", () => {
    const { starts } = runWithArgs(["--project=harness"]);

    expect(starts).toHaveLength(1);
    expect(starts[0]).toContain("--project=harness");
  });
});
