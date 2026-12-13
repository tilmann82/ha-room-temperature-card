import { spawn } from "node:child_process";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import config from "../../playwright.ha.config";
import { FAKE_TOKEN, FAKE_URL } from "./fixtures";
import { closedPortUrl, type RecordedRequest, withFakeHa } from "./ha-fakes";
import { PACKAGE_DIR } from "./paths";

// Harness tests for the wiring of increment 5 (ADR 0004, option 8B): project `ha-teardown`
// attached to `ha-setup` as its teardown, and the teardown test cleaning up and verifying.
// The teardown project is started as a child process with `--no-deps`; a local fake server or a
// closed port stands in for Home Assistant.

interface ProjectRun {
  status: number | null;
  output: string;
}

const CHILD_TIMEOUT_MS = 20_000;
const TEST_ENTITY_PATH = "/api/states/sensor.e2e_raumtemperatur";
const DEMO_PATH = "/api/states/input_number.demo_temperature";

function runPlaywright(args: string[], env: Record<string, string>): Promise<ProjectRun> {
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

const runTeardownProject = (env: Record<string, string>) =>
  runPlaywright(["--project=ha-teardown", "--no-deps"], env);

/** Answers like an instance after the cleanup; `entityLeft` keeps the test entity alive. */
function respondLikeHa(options: { entityLeft?: boolean; demoState?: string } = {}) {
  return (request: RecordedRequest) => {
    if (request.method === "GET" && request.path === TEST_ENTITY_PATH) {
      return options.entityLeft ? { status: 200, json: { state: "21.5" } } : { status: 404 };
    }
    if (request.method === "GET" && request.path === DEMO_PATH) {
      return { status: 200, json: { state: options.demoState ?? "21.0", attributes: {} } };
    }
    if (request.method === "DELETE" && request.path === TEST_ENTITY_PATH) return { status: 404 };
    return { status: 200, json: [] };
  };
}

const RUNNER_ENV = { HA_E2E_RUNNER: "1", HA_E2E_TOKEN: FAKE_TOKEN };

test.describe("AC-11: the project chain runs the teardown after the instance tests", () => {
  test("AC-11: ha-setup names ha-teardown as its teardown", () => {
    const setup = config.projects?.find((project) => project.name === "ha-setup");

    expect(setup?.teardown).toBe("ha-teardown");
  });

  test("AC-11: the project ha-teardown exists and has no dependencies of its own", () => {
    const project = config.projects?.find((entry) => entry.name === "ha-teardown");

    expect(project).toBeDefined();
    expect(project?.dependencies ?? []).toEqual([]);
  });

  test("AC-11: listing shows ha-setup, then ha, then ha-teardown", async () => {
    const { output } = await runPlaywright(["--list"], {});

    const order = [
      "[ha-setup] › setup/ha.setup.ts",
      "[ha] › preflight.spec.ts",
      "[ha-teardown] › setup/ha.teardown.ts",
    ].map((marker) => output.indexOf(marker));
    expect(
      order.every((position) => position >= 0),
      `positions ${order.join(", ")}`,
    ).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  test("AC-13: the ha project still runs with one worker", () => {
    expect(config.workers).toBe(1);
  });

  test("AC-19: the ha project uses the browser locale de-DE", () => {
    const project = config.projects?.find((entry) => entry.name === "ha");
    expect(project?.use?.locale).toBe("de-DE");
  });
});

test.describe("AC-11: the teardown test checks the runner marker first", () => {
  test("AC-11: without HA_E2E_RUNNER the teardown test fails and points to test:ha", async () => {
    const { status, output } = await runTeardownProject({
      HA_E2E_URL: FAKE_URL,
      HA_E2E_TOKEN: FAKE_TOKEN,
    });

    expect(output).toContain("test:ha");
    expect(status).not.toBe(0);
  });

  test("AC-11: without HA_E2E_RUNNER the teardown test does not contact the instance", async () => {
    await withFakeHa(respondLikeHa(), async (fake) => {
      const { output } = await runTeardownProject({
        HA_E2E_URL: fake.url,
        HA_E2E_TOKEN: FAKE_TOKEN,
      });

      expect(output).toContain("test:ha");
      expect(fake.requests).toHaveLength(0);
    });
  });
});

test.describe("AC-11: the teardown test cleans up and verifies", () => {
  test("AC-11: a cleaned instance gives exit code 0", async () => {
    await withFakeHa(respondLikeHa(), async (fake) => {
      const { status, output } = await runTeardownProject({ ...RUNNER_ENV, HA_E2E_URL: fake.url });

      expect(output).toContain("1 passed");
      expect(status).toBe(0);
    });
  });

  test("AC-11: the teardown deletes the test entity", async () => {
    await withFakeHa(respondLikeHa(), async (fake) => {
      await runTeardownProject({ ...RUNNER_ENV, HA_E2E_URL: fake.url });

      expect(fake.requests.some((r) => r.method === "DELETE" && r.path === TEST_ENTITY_PATH)).toBe(
        true,
      );
    });
  });

  test("AC-10: the teardown sets the demo temperature to 21", async () => {
    await withFakeHa(respondLikeHa(), async (fake) => {
      await runTeardownProject({ ...RUNNER_ENV, HA_E2E_URL: fake.url });

      const call = fake.requests.find(
        (r) => r.method === "POST" && r.path === "/api/services/input_number/set_value",
      );
      expect(JSON.parse(call?.body ?? "null")).toEqual({
        entity_id: "input_number.demo_temperature",
        value: 21,
      });
    });
  });

  test("AC-11: a surviving test entity makes the run fail and names the entity", async () => {
    await withFakeHa(respondLikeHa({ entityLeft: true }), async (fake) => {
      const { status, output } = await runTeardownProject({ ...RUNNER_ENV, HA_E2E_URL: fake.url });

      expect(output).toContain("sensor.e2e_raumtemperatur");
      expect(output.includes(FAKE_TOKEN), "output contains the token").toBe(false);
      expect(status).not.toBe(0);
    });
  });

  test("AC-10: a demo temperature that is not 21 makes the run fail", async () => {
    await withFakeHa(respondLikeHa({ demoState: "30.0" }), async (fake) => {
      const { status, output } = await runTeardownProject({ ...RUNNER_ENV, HA_E2E_URL: fake.url });

      expect(output).toContain("input_number.demo_temperature");
      expect(status).not.toBe(0);
    });
  });

  test("AC-11: an unreachable instance makes the run fail without printing the token", async () => {
    const url = await closedPortUrl();

    const { status, output } = await runTeardownProject({ ...RUNNER_ENV, HA_E2E_URL: url });

    expect(output).toContain("[ha-teardown] ›");
    expect(output.includes(FAKE_TOKEN), "output contains the token").toBe(false);
    expect(status).not.toBe(0);
  });
});
