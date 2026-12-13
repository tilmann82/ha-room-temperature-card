import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { FAKE_TOKEN, FAKE_URL } from "./fixtures";
import { PACKAGE_DIR } from "./paths";

// Harness tests for AC-2 (ADR 0004, "Start und Ablauf", step 1 and 2).
// Values set in the shell take precedence over .env.local, so setting a variable to an empty
// string in the child process keeps the real file from filling it in. The runner never talks to
// an instance in these tests: it must stop before starting Playwright.

const RUNNER = join(PACKAGE_DIR, "e2e-ha", "run.mjs");

interface RunnerResult {
  status: number | null;
  output: string;
}

function runRunner(url: string, token: string): RunnerResult {
  const inherited = Object.fromEntries(
    Object.entries(process.env).filter(
      ([key]) =>
        !key.startsWith("PW_") && !key.startsWith("PLAYWRIGHT_") && !key.startsWith("HA_E2E_"),
    ),
  );
  const result = spawnSync(process.execPath, [RUNNER], {
    cwd: PACKAGE_DIR,
    env: { ...inherited, HA_E2E_URL: url, HA_E2E_TOKEN: token },
    encoding: "utf8",
    timeout: 30_000,
  });
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
}

test.describe("AC-2: runner aborts when a variable is missing", () => {
  test("AC-2: runner script exists", () => {
    expect(existsSync(RUNNER)).toBe(true);
  });

  test("AC-2: empty token exits with a non-zero code and names HA_E2E_TOKEN", () => {
    const { status, output } = runRunner(FAKE_URL, "");

    expect(output).toContain("HA_E2E_TOKEN");
    expect(status).not.toBe(0);
  });

  test("AC-2: empty token does not name HA_E2E_URL", () => {
    const { output } = runRunner(FAKE_URL, "");

    expect(output).toContain("HA_E2E_TOKEN");
    expect(output).not.toContain("HA_E2E_URL");
  });

  test("AC-2: empty url exits with a non-zero code and names HA_E2E_URL", () => {
    const { status, output } = runRunner("", FAKE_TOKEN);

    expect(output).toContain("HA_E2E_URL");
    expect(status).not.toBe(0);
  });

  test("AC-2: empty url does not name HA_E2E_TOKEN", () => {
    const { output } = runRunner("", FAKE_TOKEN);

    expect(output).toContain("HA_E2E_URL");
    expect(output).not.toContain("HA_E2E_TOKEN");
  });

  test("AC-2: both empty names both variables", () => {
    const { output } = runRunner("", "");

    expect(output).toContain("HA_E2E_URL");
    expect(output).toContain("HA_E2E_TOKEN");
  });

  test("AC-2: message points to .env.local", () => {
    const { output } = runRunner(FAKE_URL, "");

    expect(output).toContain(".env.local");
  });

  test("AC-2: message never contains the token value", () => {
    const { output } = runRunner(FAKE_URL, "");

    expect(output).toContain("HA_E2E_TOKEN");
    expect(output.includes(FAKE_TOKEN), "output contains the token").toBe(false);
  });

  test("AC-2: message never contains the url value", () => {
    const { output } = runRunner("", FAKE_TOKEN);

    expect(output).toContain("HA_E2E_URL");
    expect(output).not.toContain(FAKE_URL);
    expect(output.includes(FAKE_TOKEN), "output contains the token").toBe(false);
  });

  test("AC-2: Playwright is not started", () => {
    const { output } = runRunner(FAKE_URL, "");

    expect(output).toContain("HA_E2E_TOKEN");
    expect(output).not.toMatch(/Running \d+ tests?|playwright test/i);
  });
});
