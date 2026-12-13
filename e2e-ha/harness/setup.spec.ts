import { expect, test } from "@playwright/test";
import type * as Setup from "../support/setup";
import { FAKE_TOKEN, FAKE_URL, rejectionMessage } from "./fixtures";
import { fakeProvisionHa, RESOURCE } from "./provision-fakes";

// Harness tests for e2e-ha/support/setup.ts, the glue of the project `ha-setup` (ADR 0004,
// steps 1 to 8; review note H4). setup/ha.setup.ts only calls this function.
//
// Contract the tests pin down:
//   runSetup({ env, createClient, deploy, readBuild, warn? }) -> Promise<void>
//     1. runSetupPreflight with the given env (runner check first, then token, admin, version)
//     2. provision({ client, deploy, readBuild }) with exactly the client that createClient
//        returned during the preflight; createClient is called once
//   An error of the preflight is rethrown unchanged and deploy is not called.

let setupModule: typeof Setup;
test.beforeAll(async () => {
  setupModule = await import("../support/setup");
});

const ENV = { HA_E2E_RUNNER: "1", HA_E2E_URL: FAKE_URL, HA_E2E_TOKEN: FAKE_TOKEN };
const BUILD = "export const card = 'current build';";

function harness(options: { apiStatus?: number } = {}) {
  const ha = fakeProvisionHa({ served: BUILD });
  const created: Array<{ url: string; token: string }> = [];
  const calls: string[] = [];
  const client = {
    ...ha.client,
    rest: async (method: string, path: string, body?: unknown) => {
      if (path === "/api/") {
        return { status: options.apiStatus ?? 200, body: { message: "API running." }, text: "" };
      }
      if (path === "/api/config") {
        return { status: 200, body: { version: "2026.12.2" }, text: "" };
      }
      return ha.client.rest(method, path, body);
    },
    currentUser: async () => ({ id: "u", name: "e2e", is_owner: false, is_admin: true }),
  };
  const run = (env: NodeJS.ProcessEnv = ENV) =>
    setupModule.runSetup({
      env,
      createClient: (clientOptions) => {
        created.push(clientOptions);
        return client;
      },
      deploy: async () => {
        calls.push("deploy");
      },
      readBuild: async () => BUILD,
      warn: () => undefined,
    });
  return { ha, created, calls, run };
}

test.describe("AC-3 to AC-9: the glue of the setup project", () => {
  test("AC-9: provision works with the client created for the preflight", async () => {
    const { ha, run } = harness();

    await run();

    expect(ha.resources.map((entry) => entry.url)).toEqual([RESOURCE]);
  });

  test("AC-3: the client is created exactly once, with url and token of the environment", async () => {
    const { created, run } = harness();

    await run();

    expect(created).toEqual([{ url: FAKE_URL, token: FAKE_TOKEN }]);
  });

  test("AC-4: a failing preflight rejects and nothing is built", async () => {
    const { calls, run } = harness({ apiStatus: 401 });

    const message = await rejectionMessage(run());

    expect(message).toContain("Token ungültig");
    expect(calls).toEqual([]);
  });

  test("AC-15: without the runner marker nothing is created and nothing is built", async () => {
    const { created, calls, run } = harness();

    const message = await rejectionMessage(run({ HA_E2E_URL: FAKE_URL, HA_E2E_TOKEN: FAKE_TOKEN }));

    expect(message).toContain("test:ha");
    expect(created).toEqual([]);
    expect(calls).toEqual([]);
  });
});
