import { expect, test } from "@playwright/test";
import type * as Cleanup from "../support/cleanup";
import { rejectionMessage } from "./fixtures";
import { DEMO_TEMPERATURE, fakeProvisionHa, TEST_ENTITY } from "./provision-fakes";

// Harness tests for e2e-ha/support/cleanup.ts (ADR 0004, "Aufräumen"): the self-cleanup of the
// setup after a failed step (AC-9), idempotent so that the teardown project can run it again.
//
// Contract the tests pin down:
//   cleanupTestState(client: Pick<HaClient, "rest">) -> Promise<void>
//     DELETE /api/states/sensor.e2e_raumtemperatur (404 counts as already gone) and
//     POST /api/services/input_number/set_value { entity_id, value: 21 }.
//     Never touches input_boolean.demo_light, resources or dashboards.
//     Other errors are thrown (the caller decides whether they may hide anything).

let cleanup: typeof Cleanup;
test.beforeAll(async () => {
  cleanup = await import("../support/cleanup");
});

test.describe("AC-9: cleanupTestState", () => {
  test("AC-9: deletes the test entity", async () => {
    const ha = fakeProvisionHa({ states: { [TEST_ENTITY]: { state: "21.5", attributes: {} } } });

    await cleanup.cleanupTestState(ha.client);

    expect(TEST_ENTITY in ha.states).toBe(false);
  });

  test("AC-9: sets the demo temperature back to 21", async () => {
    const ha = fakeProvisionHa({ states: { [DEMO_TEMPERATURE]: { state: "30", attributes: {} } } });

    await cleanup.cleanupTestState(ha.client);

    expect(ha.states[DEMO_TEMPERATURE]?.state).toBe("21");
  });

  test("AC-9: a test entity that does not exist is not an error", async () => {
    const ha = fakeProvisionHa();

    await expect(cleanup.cleanupTestState(ha.client)).resolves.toBeUndefined();
  });

  test("AC-9: running it twice leaves the same state", async () => {
    const ha = fakeProvisionHa({ states: { [TEST_ENTITY]: { state: "21.5", attributes: {} } } });
    await cleanup.cleanupTestState(ha.client);
    const once = structuredClone(ha.states);

    await cleanup.cleanupTestState(ha.client);

    expect(ha.states).toEqual(once);
  });

  test("AC-9: touches neither input_boolean.demo_light nor resources nor dashboards", async () => {
    const ha = fakeProvisionHa();

    await cleanup.cleanupTestState(ha.client);

    expect(
      ha.calls.filter((call) => call.includes("input_boolean") || call.startsWith("ws ")),
    ).toEqual([]);
  });

  test("AC-9: an error other than 404 is thrown", async () => {
    const ha = fakeProvisionHa({ failOn: [`rest DELETE /api/states/${TEST_ENTITY}`] });

    const message = await rejectionMessage(cleanup.cleanupTestState(ha.client));

    expect(message).not.toBe("");
  });

  test("AC-9: a DELETE answered with status 500 is thrown", async () => {
    const ha = fakeProvisionHa({ statusOn: { [`rest DELETE /api/states/${TEST_ENTITY}`]: 500 } });

    const message = await rejectionMessage(cleanup.cleanupTestState(ha.client));

    expect(message).toContain("500");
  });

  test("AC-9: a set_value answered with a status other than 200 is thrown", async () => {
    const ha = fakeProvisionHa({
      statusOn: { "rest POST /api/services/input_number/set_value": 500 },
    });

    const message = await rejectionMessage(cleanup.setDemoTemperatureBaseline(ha.client));

    expect(message).toContain("500");
  });
});
