import { expect, test } from "@playwright/test";
import { DEMO_TEMPERATURE_ID, TEST_ENTITY_ID, TEST_ENTITY_STATE } from "../support/desired-state";
import type { HaClient } from "../support/ha-client";
import type * as Teardown from "../support/teardown";
import { FAKE_TOKEN, FAKE_URL, rejectionMessage } from "./fixtures";
import { type FakeProvisionHa, fakeProvisionHa } from "./provision-fakes";

// Harness tests for e2e-ha/support/teardown.ts, the glue of the project `ha-teardown`
// (ADR 0004, "Aufräumen", Projekt ha-teardown): AC-11 (and AC-10 for the demo temperature).
//
// Contract the tests pin down:
//   runTeardown({ env, createClient }) -> Promise<void>
//     1. readHaEnv(env): without HA_E2E_RUNNER it rejects (message names `test:ha`) and
//        createClient is not called.
//     2. createClient({ url, token }) once, then cleanupTestState (delete the test entity,
//        demo temperature to 21); errors are thrown unchanged.
//     3. Verification with GET /api/states: sensor.e2e_raumtemperatur must answer 404 and
//        input_number.demo_temperature must be 21 (21.0 counts); otherwise it rejects with a
//        message naming the entity. Never the token in a message.
//     Reads nothing from the setup and is idempotent.

let teardown: typeof Teardown;
test.beforeAll(async () => {
  teardown = await import("../support/teardown");
});

const ENV = { HA_E2E_RUNNER: "1", HA_E2E_URL: FAKE_URL, HA_E2E_TOKEN: FAKE_TOKEN };

function instance(): FakeProvisionHa {
  return fakeProvisionHa({
    states: {
      [DEMO_TEMPERATURE_ID]: { state: "30", attributes: {} },
      [TEST_ENTITY_ID]: structuredClone(TEST_ENTITY_STATE) as {
        state: string;
        attributes: Record<string, unknown>;
      },
    },
  });
}

function run(client: Pick<HaClient, "rest">, env: NodeJS.ProcessEnv = ENV) {
  const created: Array<{ url: string; token: string }> = [];
  const promise = teardown.runTeardown({
    env,
    createClient: (options) => {
      created.push(options);
      return client as HaClient;
    },
  });
  return { promise, created };
}

test.describe("AC-11: the teardown removes the test entity", () => {
  test("AC-11: the test entity does not exist afterwards", async () => {
    const ha = instance();

    await run(ha.client).promise;

    expect(TEST_ENTITY_ID in ha.states).toBe(false);
  });

  test("AC-10: the demo temperature is 21 afterwards", async () => {
    const ha = instance();

    await run(ha.client).promise;

    expect(ha.states[DEMO_TEMPERATURE_ID]?.state).toBe("21");
  });

  test("AC-11: the client is created with url and token from the environment", async () => {
    const ha = instance();
    const { promise, created } = run(ha.client);
    await promise;

    expect(created).toEqual([{ url: FAKE_URL, token: FAKE_TOKEN }]);
  });

  test("AC-11: without an entity to remove (aborted before the setup created it) it passes", async () => {
    const ha = fakeProvisionHa();

    await expect(run(ha.client).promise).resolves.toBeUndefined();
  });

  test("AC-11: running it twice passes both times", async () => {
    const ha = instance();
    await run(ha.client).promise;

    await expect(run(ha.client).promise).resolves.toBeUndefined();
  });
});

test.describe("AC-11: the teardown fails when the cleanup did not work", () => {
  test("AC-11: a test entity that survives the deletion fails the teardown and names it", async () => {
    const ha = instance();
    const survivor: Pick<HaClient, "rest"> = {
      rest: async (method, path, body) =>
        method === "DELETE"
          ? { status: 200, body: null, text: "" }
          : ha.client.rest(method, path, body),
    };

    const message = await rejectionMessage(run(survivor).promise);

    expect(message).toContain(TEST_ENTITY_ID);
  });

  test("AC-10: a demo temperature that is not 21 afterwards fails the teardown and names it", async () => {
    const ha = instance();
    const stubborn: Pick<HaClient, "rest"> = {
      rest: async (method, path, body) =>
        path === "/api/services/input_number/set_value"
          ? { status: 200, body: [], text: "[]" }
          : ha.client.rest(method, path, body),
    };

    const message = await rejectionMessage(run(stubborn).promise);

    expect(message).toContain(DEMO_TEMPERATURE_ID);
  });

  test("AC-11: an error of the cleanup is thrown", async () => {
    const ha = fakeProvisionHa({ failOn: [`rest DELETE /api/states/${TEST_ENTITY_ID}`] });

    const message = await rejectionMessage(run(ha.client).promise);

    expect(message).toContain("simulated failure");
  });

  test("AC-11: a failing teardown never prints the token", async () => {
    const ha = instance();
    const survivor: Pick<HaClient, "rest"> = {
      rest: async (method, path, body) =>
        method === "DELETE"
          ? { status: 200, body: null, text: "" }
          : ha.client.rest(method, path, body),
    };

    const message = await rejectionMessage(run(survivor).promise);

    expect(message).not.toBe("");
    expect(message.includes(FAKE_TOKEN), "message contains the token").toBe(false);
  });
});

test.describe("AC-11: the teardown only runs through the runner", () => {
  test("AC-11: without HA_E2E_RUNNER it rejects and points to test:ha", async () => {
    const ha = instance();
    const { HA_E2E_RUNNER: _runner, ...withoutMarker } = ENV;

    const message = await rejectionMessage(run(ha.client, withoutMarker).promise);

    expect(message).toContain("test:ha");
  });

  test("AC-11: without HA_E2E_RUNNER no client is created and nothing is requested", async () => {
    const ha = instance();
    const { HA_E2E_RUNNER: _runner, ...withoutMarker } = ENV;
    const { promise, created } = run(ha.client, withoutMarker);
    await rejectionMessage(promise);

    expect(created).toEqual([]);
    expect(ha.calls).toEqual([]);
  });
});
