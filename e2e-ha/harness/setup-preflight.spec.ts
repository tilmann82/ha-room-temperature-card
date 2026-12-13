import { expect, test } from "@playwright/test";
import type * as SetupPreflight from "../support/setup-preflight";
import { FAKE_TOKEN, FAKE_URL, rejectionMessage } from "./fixtures";
import { type FakeClientOptions, fakeClient, type PreflightClient } from "./ha-fakes";

// Harness tests for e2e-ha/support/setup-preflight.ts (ADR 0004, setup project `ha-setup`).
//
// Contract the tests pin down:
//   runSetupPreflight({ env, createClient, warn }) -> Promise<void>
//     env: process environment (read with readHaEnv first, so the runner check comes before anything else)
//     createClient({ url, token }) -> client with `rest` and `currentUser`
//     warn(message): called exactly once with the version warning when the version differs,
//       never otherwise. Errors of the preflight are rethrown unchanged.

let setupPreflight: typeof SetupPreflight;
test.beforeAll(async () => {
  setupPreflight = await import("../support/setup-preflight");
});
const runSetupPreflight: typeof SetupPreflight.runSetupPreflight = (options) =>
  setupPreflight.runSetupPreflight(options);

const ENV = { HA_E2E_RUNNER: "1", HA_E2E_URL: FAKE_URL, HA_E2E_TOKEN: FAKE_TOKEN };

interface Harness {
  warnings: string[];
  created: Array<{ url: string; token: string }>;
  run: (env?: NodeJS.ProcessEnv) => Promise<void>;
}

function harness(clientOptions: FakeClientOptions = {}): Harness {
  const warnings: string[] = [];
  const created: Array<{ url: string; token: string }> = [];
  const { client } = fakeClient(clientOptions);
  return {
    warnings,
    created,
    run: (env = ENV) =>
      runSetupPreflight({
        env,
        createClient: (options): PreflightClient => {
          created.push(options);
          return client;
        },
        warn: (message) => warnings.push(message),
      }),
  };
}

test.describe("AC-5: console output of the setup preflight", () => {
  test("AC-5: a different version warns exactly once", async () => {
    const setup = harness({ version: "2026.11.0" });

    await setup.run();

    expect(setup.warnings).toHaveLength(1);
  });

  test("AC-5: the warning names the found and the expected version", async () => {
    const setup = harness({ version: "2026.11.0" });

    await setup.run();

    expect(setup.warnings[0]).toContain("2026.11.0");
    expect(setup.warnings[0]).toContain("2026.12.2");
  });

  test("AC-5: a different version does not abort the setup", async () => {
    const setup = harness({ version: "2026.11.0" });

    await expect(setup.run()).resolves.toBeUndefined();
  });

  test("AC-5: the expected version does not warn", async () => {
    const setup = harness({ version: "2026.12.2" });

    await setup.run();

    expect(setup.warnings).toEqual([]);
  });
});

test.describe("AC-5: default warn is console.warn", () => {
  // Contract extension: `warn` is optional and defaults to console.warn (used by setup/ha.setup.ts).
  async function withConsoleWarn(run: () => Promise<void>): Promise<string[]> {
    const original = console.warn;
    const lines: string[] = [];
    console.warn = (...args: unknown[]) => {
      lines.push(args.map(String).join(" "));
    };
    try {
      await run();
    } finally {
      console.warn = original;
    }
    return lines;
  }

  const runWithoutWarn = (version: string) => () => {
    const { client } = fakeClient({ version });
    return runSetupPreflight({ env: ENV, createClient: () => client });
  };

  test("AC-5: without a warn option a different version goes to console.warn", async () => {
    const lines = await withConsoleWarn(runWithoutWarn("2026.11.0"));

    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("2026.11.0");
    expect(lines[0]).toContain("2026.12.2");
  });

  test("AC-5: without a warn option the expected version prints nothing", async () => {
    const lines = await withConsoleWarn(runWithoutWarn("2026.12.2"));

    expect(lines).toEqual([]);
  });
});

test.describe("AC-4: errors of the setup preflight", () => {
  test("AC-4: an invalid token is rethrown as Token ungültig", async () => {
    const setup = harness({ apiStatus: 401 });

    const message = await rejectionMessage(setup.run());

    expect(message).toContain("Token ungültig");
  });

  test("AC-4: an invalid token does not produce a warning", async () => {
    const setup = harness({ apiStatus: 401 });

    await rejectionMessage(setup.run());

    expect(setup.warnings).toEqual([]);
  });

  test("AC-2: the client is created with url and token from the environment", async () => {
    const setup = harness();

    await setup.run();

    expect(setup.created).toEqual([{ url: FAKE_URL, token: FAKE_TOKEN }]);
  });
});

test.describe("AC-1: the runner check comes first", () => {
  test("AC-1: without HA_E2E_RUNNER the setup rejects and points to test:ha", async () => {
    const setup = harness();

    const message = await rejectionMessage(
      setup.run({ HA_E2E_URL: FAKE_URL, HA_E2E_TOKEN: FAKE_TOKEN }),
    );

    expect(message).toContain("test:ha");
  });

  test("AC-1: without HA_E2E_RUNNER no client is created", async () => {
    const setup = harness();

    await rejectionMessage(setup.run({ HA_E2E_URL: FAKE_URL, HA_E2E_TOKEN: FAKE_TOKEN }));

    expect(setup.created).toEqual([]);
  });
});
