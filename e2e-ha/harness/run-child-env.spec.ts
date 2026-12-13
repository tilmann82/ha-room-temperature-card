import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { expect, test } from "@playwright/test";
import { FAKE_TOKEN, FAKE_URL, GIT_DIR } from "./fixtures";
import { PACKAGE_DIR } from "./paths";

// Harness tests for the child environment built by run.mjs (ADR 0004, AC-15..AC-18): Playwright
// writes DEBUG logs (including request headers) to the file named by DEBUG_FILE, which would put
// the token on disk. The runner must remove DEBUG_FILE from the child environment. A fake `pnpm`
// reports what it sees through its exit code (3 = DEBUG_FILE visible, 4 = token missing).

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
        !entry[0].startsWith("HA_E2E_") &&
        entry[0] !== "DEBUG_FILE",
    ),
  );
}

function runWithDebugFile(): number | null {
  const bin = mkdtempSync(join(tmpdir(), "ha-e2e-fake-pnpm-"));
  scratchDirs.push(bin);
  const pnpm = join(bin, "pnpm");
  writeFileSync(
    pnpm,
    [
      `#!${process.execPath}`,
      "if (process.env.DEBUG_FILE !== undefined) process.exitCode = 3;",
      `else if (process.env.HA_E2E_TOKEN !== ${JSON.stringify(FAKE_TOKEN)}) process.exitCode = 4;`,
      "else process.exitCode = 0;",
      "",
    ].join("\n"),
  );
  chmodSync(pnpm, 0o755);
  return spawnSync(process.execPath, [RUNNER], {
    cwd: PACKAGE_DIR,
    env: {
      ...baseEnv(),
      PATH: `${bin}:${dirname(process.execPath)}:${GIT_DIR}`,
      HA_E2E_URL: FAKE_URL,
      HA_E2E_TOKEN: FAKE_TOKEN,
      DEBUG_FILE: join(bin, "debug.log"),
    },
    encoding: "utf8",
    timeout: 30_000,
  }).status;
}

test.describe("AC-15..AC-18: DEBUG_FILE never reaches the child", () => {
  test("AC-17: the child does not see DEBUG_FILE although the caller set it", () => {
    expect(runWithDebugFile()).toBe(0);
  });

  test("AC-15: the child still receives the token and the run stays green", () => {
    expect(runWithDebugFile()).toBe(0);
  });
});
