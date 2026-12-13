import { spawn } from "node:child_process";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { FAKE_TOKEN, FAKE_URL } from "./fixtures";
import { closedPortUrl, withFakeHa } from "./ha-fakes";
import { PACKAGE_DIR } from "./paths";

// Harness tests for the wiring of increment 3 (ADR 0004, option 8B): project chain
// harness -> ha-setup -> ha, runner check as first step of the setup test, and the setup test
// running the preflight. The setup project is started as a child process with `--no-deps`, so no
// instance is needed: the local fake server or a closed port stands in for Home Assistant.

interface SetupRun {
  status: number | null;
  output: string;
}

// The child is killed after 20 s, well below the 30 s Playwright test timeout, so no process
// outlives a test that gave up.
const CHILD_TIMEOUT_MS = 20_000;

// Asynchronous on purpose: the fake HA server lives in this process, so the event loop must stay
// free while the child runs (a blocking spawnSync would starve the server and hang the child's fetch).
function runPlaywright(args: string[], env: Record<string, string>): Promise<SetupRun> {
  const inherited = Object.fromEntries(
    Object.entries(process.env).filter(
      ([key]) =>
        !key.startsWith("PW_") && !key.startsWith("PLAYWRIGHT_") && !key.startsWith("HA_E2E_"),
    ),
  );
  return new Promise((resolve, reject) => {
    const child = spawn(
      join(PACKAGE_DIR, "node_modules", ".bin", "playwright"),
      ["test", "-c", "playwright.ha.config.ts", ...args],
      { cwd: PACKAGE_DIR, env: { ...inherited, ...env }, timeout: CHILD_TIMEOUT_MS },
    );
    let output = "";
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
      output += chunk;
    });
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
      output += chunk;
    });
    child.on("error", reject);
    child.on("close", (status) => resolve({ status, output }));
  });
}

function runSetupProject(env: Record<string, string>): Promise<SetupRun> {
  return runPlaywright(["--project=ha-setup", "--no-deps"], env);
}

test.describe("AC-3: the project chain stops the instance tests when the preflight fails", () => {
  test("AC-3: listing the project ha shows harness, then ha-setup, then ha", async () => {
    const { output } = await runPlaywright(["--project=ha", "--list"], {});

    const order = ["[harness] ›", "[ha-setup] › setup/ha.setup.ts", "[ha] › preflight.spec.ts"].map(
      (marker) => output.indexOf(marker),
    );
    expect(
      order.every((position) => position >= 0),
      `positions ${order.join(", ")}`,
    ).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });
});

test.describe("AC-1: the setup test checks the runner marker first", () => {
  test("AC-1: without HA_E2E_RUNNER the setup test fails and points to test:ha", async () => {
    const { status, output } = await runSetupProject({
      HA_E2E_URL: FAKE_URL,
      HA_E2E_TOKEN: FAKE_TOKEN,
    });

    expect(output).toContain("test:ha");
    expect(status).not.toBe(0);
  });

  test("AC-1: without HA_E2E_RUNNER the setup test does not contact the instance", async () => {
    await withFakeHa(
      () => ({ status: 200, json: { message: "API running." } }),
      async (fake) => {
        const { output } = await runSetupProject({
          HA_E2E_URL: fake.url,
          HA_E2E_TOKEN: FAKE_TOKEN,
        });

        expect(output).toContain("test:ha");
        expect(fake.requests).toHaveLength(0);
      },
    );
  });

  test("AC-1: without HA_E2E_RUNNER the output contains neither token nor url", async () => {
    const { output } = await runSetupProject({ HA_E2E_URL: FAKE_URL, HA_E2E_TOKEN: FAKE_TOKEN });

    expect(output).toContain("test:ha");
    expect(output.includes(FAKE_TOKEN), "output contains the token").toBe(false);
    expect(output).not.toContain(FAKE_URL);
  });
});

test.describe("AC-3/AC-4: the setup test runs the preflight and reports its message", () => {
  test("AC-3: an unreachable instance fails the setup with url and pnpm ha:up", async () => {
    const url = await closedPortUrl();

    const { status, output } = await runSetupProject({
      HA_E2E_RUNNER: "1",
      HA_E2E_URL: url,
      HA_E2E_TOKEN: FAKE_TOKEN,
    });

    expect(output).toContain(url);
    expect(output).toContain("pnpm ha:up");
    expect(status).not.toBe(0);
  });

  test("AC-3: an unreachable instance does not print the token", async () => {
    const url = await closedPortUrl();

    const { output } = await runSetupProject({
      HA_E2E_RUNNER: "1",
      HA_E2E_URL: url,
      HA_E2E_TOKEN: FAKE_TOKEN,
    });

    expect(output).toContain("pnpm ha:up");
    expect(output.includes(FAKE_TOKEN), "output contains the token").toBe(false);
  });

  test("AC-9: a failing step aborts the setup with exit code not 0 and names the step", async () => {
    // The plain HTTP server answers /api/ but does not speak the WebSocket protocol: step "Admin" fails.
    await withFakeHa(
      () => ({ status: 200, json: { message: "API running." } }),
      async (fake) => {
        const { status, output } = await runSetupProject({
          HA_E2E_RUNNER: "1",
          HA_E2E_URL: fake.url,
          HA_E2E_TOKEN: FAKE_TOKEN,
        });

        expect(output).toContain("Admin");
        expect(output).toContain("pnpm ha:up");
        expect(output.includes(FAKE_TOKEN), "output contains the token").toBe(false);
        expect(status).not.toBe(0);
      },
    );
  });

  test("AC-4: a rejected token fails the setup with Token ungültig and without the token", async () => {
    await withFakeHa(
      () => ({ status: 401, json: { message: "401: Unauthorized" } }),
      async (fake) => {
        const { status, output } = await runSetupProject({
          HA_E2E_RUNNER: "1",
          HA_E2E_URL: fake.url,
          HA_E2E_TOKEN: FAKE_TOKEN,
        });

        expect(output).toContain("Token ungültig");
        expect(output.includes(FAKE_TOKEN), "output contains the token").toBe(false);
        expect(status).not.toBe(0);
      },
    );
  });
});
