import { expect, test } from "@playwright/test";
import { DEMO_TEMPERATURE_ID, TEST_ENTITY_ID, TEST_ENTITY_STATE } from "../support/desired-state";
import type { HaClient } from "../support/ha-client";
import type * as Restore from "../support/restore";
import { rejectionMessage } from "./fixtures";
import { type FakeProvisionHa, fakeProvisionHa } from "./provision-fakes";

// Harness tests for e2e-ha/support/restore.ts, the logic behind the fixture `restore`
// (ADR 0004, "Aufräumen", pro Test): AC-10, AC-12, AC-14.
//
// Contract the tests pin down:
//   snapshotState(client: Pick<HaClient, "rest">) -> Promise<StateSnapshot>
//     Reads (GET only) the state of input_boolean.demo_light; rejects naming the entity when
//     it cannot be read (404).
//   restoreState(client, snapshot) -> Promise<void>
//     Sets input_number.demo_temperature to 21, input_boolean.demo_light back to the snapshot
//     ("on" -> turn_on, "off" -> turn_off) and the test entity sensor.e2e_raumtemperatur to
//     TEST_ENTITY_STATE (creates it when missing). Afterwards each value is checked with
//     GET /api/states; a deviation rejects with a message naming the entity. Idempotent.
//   withRestore(client, body) -> Promise<T>
//     snapshotState, then body, then restoreState in a finally. Resolves with the result of body.
//     When body rejects, its error is rethrown (also when the restore ran). When only the
//     restore fails, that error is thrown.

const LIGHT = "input_boolean.demo_light";

let restore: typeof Restore;
test.beforeAll(async () => {
  restore = await import("../support/restore");
});

function instance(light: "on" | "off" = "on"): FakeProvisionHa {
  return fakeProvisionHa({
    states: {
      [DEMO_TEMPERATURE_ID]: { state: "21", attributes: {} },
      [LIGHT]: { state: light, attributes: {} },
      [TEST_ENTITY_ID]: structuredClone(TEST_ENTITY_STATE) as {
        state: string;
        attributes: Record<string, unknown>;
      },
    },
  });
}

/** Client whose service calls to the given path answer 200 but change nothing. */
function ignoringServices(ha: FakeProvisionHa, ignoredPath: string): Pick<HaClient, "rest"> {
  return {
    rest: async (method, path, body) =>
      method === "POST" && path === ignoredPath
        ? { status: 200, body: [], text: "[]" }
        : ha.client.rest(method, path, body),
  };
}

test.describe("AC-12: the light returns to its state from before the test", () => {
  test("AC-12: a light that was on is switched on again", async () => {
    const ha = instance("on");
    const snapshot = await restore.snapshotState(ha.client);
    await ha.client.rest("POST", "/api/services/input_boolean/turn_off", { entity_id: LIGHT });

    await restore.restoreState(ha.client, snapshot);

    expect(ha.states[LIGHT]?.state).toBe("on");
  });

  test("AC-12: a light that was off is switched off again", async () => {
    const ha = instance("off");
    const snapshot = await restore.snapshotState(ha.client);
    await ha.client.rest("POST", "/api/services/input_boolean/turn_on", { entity_id: LIGHT });

    await restore.restoreState(ha.client, snapshot);

    expect(ha.states[LIGHT]?.state).toBe("off");
  });

  test("AC-12: the snapshot only reads, it changes nothing", async () => {
    const ha = instance();

    await restore.snapshotState(ha.client);

    expect(ha.calls.filter((call) => !call.startsWith("rest GET "))).toEqual([]);
  });

  test("AC-12: a light that cannot be read fails the snapshot and names the entity", async () => {
    const ha = fakeProvisionHa();

    const message = await rejectionMessage(restore.snapshotState(ha.client));

    expect(message).toContain(LIGHT);
  });

  test("AC-12: a light that stays switched wrong is reported with the entity", async () => {
    const ha = instance("on");
    const snapshot = await restore.snapshotState(ha.client);
    await ha.client.rest("POST", "/api/services/input_boolean/turn_off", { entity_id: LIGHT });
    const stubborn = ignoringServices(ha, "/api/services/input_boolean/turn_on");

    const message = await rejectionMessage(restore.restoreState(stubborn, snapshot));

    expect(message).toContain(LIGHT);
  });
});

test.describe("AC-10: the demo temperature returns to 21", () => {
  test("AC-10: a changed demo temperature is set back to 21", async () => {
    const ha = instance();
    const snapshot = await restore.snapshotState(ha.client);
    await ha.client.rest("POST", "/api/services/input_number/set_value", {
      entity_id: DEMO_TEMPERATURE_ID,
      value: 30,
    });

    await restore.restoreState(ha.client, snapshot);

    expect(ha.states[DEMO_TEMPERATURE_ID]?.state).toBe("21");
  });

  test("AC-10: a demo temperature that stays changed is reported with the entity", async () => {
    const ha = instance();
    const snapshot = await restore.snapshotState(ha.client);
    await ha.client.rest("POST", "/api/services/input_number/set_value", {
      entity_id: DEMO_TEMPERATURE_ID,
      value: 30,
    });
    const stubborn = ignoringServices(ha, "/api/services/input_number/set_value");

    const message = await rejectionMessage(restore.restoreState(stubborn, snapshot));

    expect(message).toContain(DEMO_TEMPERATURE_ID);
  });

  test("AC-10: HA reporting 21.0 for the restored value counts as 21", async () => {
    const ha = instance();
    const snapshot = await restore.snapshotState(ha.client);
    const decimal: Pick<HaClient, "rest"> = {
      rest: async (method, path, body) => {
        const answer = await ha.client.rest(method, path, body);
        if (method === "GET" && path === `/api/states/${DEMO_TEMPERATURE_ID}`) {
          const state = answer.body as { state: string; attributes: object };
          const patched = { ...state, state: `${state.state}.0` };
          return { status: 200, body: patched, text: JSON.stringify(patched) };
        }
        return answer;
      },
    };

    await expect(restore.restoreState(decimal, snapshot)).resolves.toBeUndefined();
  });
});

test.describe("AC-14: every test starts with the same test entity", () => {
  test("AC-14: a changed test entity is reset to its baseline", async () => {
    const ha = instance();
    const snapshot = await restore.snapshotState(ha.client);
    ha.states[TEST_ENTITY_ID] = { state: "17", attributes: { friendly_name: "changed" } };

    await restore.restoreState(ha.client, snapshot);

    expect(ha.states[TEST_ENTITY_ID]).toEqual(TEST_ENTITY_STATE);
  });

  test("AC-14: a test entity that a test deleted is created again", async () => {
    const ha = instance();
    const snapshot = await restore.snapshotState(ha.client);
    delete ha.states[TEST_ENTITY_ID];

    await restore.restoreState(ha.client, snapshot);

    expect(ha.states[TEST_ENTITY_ID]).toEqual(TEST_ENTITY_STATE);
  });

  test("AC-14: restoring twice leaves the same state", async () => {
    const ha = instance();
    const snapshot = await restore.snapshotState(ha.client);
    await restore.restoreState(ha.client, snapshot);
    const once = structuredClone(ha.states);

    await restore.restoreState(ha.client, snapshot);

    expect(ha.states).toEqual(once);
  });
});

test.describe("AC-10/AC-12: withRestore restores also when the test fails", () => {
  async function disturb(ha: FakeProvisionHa): Promise<void> {
    await ha.client.rest("POST", "/api/services/input_number/set_value", {
      entity_id: DEMO_TEMPERATURE_ID,
      value: 30,
    });
    await ha.client.rest("POST", "/api/services/input_boolean/turn_off", { entity_id: LIGHT });
  }

  test("AC-10: after a passing body the demo temperature is 21", async () => {
    const ha = instance("on");

    await restore.withRestore(ha.client, () => disturb(ha));

    expect(ha.states[DEMO_TEMPERATURE_ID]?.state).toBe("21");
  });

  test("AC-12: after a passing body the light has its state from before the body", async () => {
    const ha = instance("on");

    await restore.withRestore(ha.client, () => disturb(ha));

    expect(ha.states[LIGHT]?.state).toBe("on");
  });

  test("AC-10: after a failing body the demo temperature is 21", async () => {
    const ha = instance("on");

    await rejectionMessage(
      restore.withRestore(ha.client, async () => {
        await disturb(ha);
        throw new Error("assertion failed in the test");
      }),
    );

    expect(ha.states[DEMO_TEMPERATURE_ID]?.state).toBe("21");
  });

  test("AC-12: after a failing body the light has its state from before the body", async () => {
    const ha = instance("off");

    await rejectionMessage(
      restore.withRestore(ha.client, async () => {
        await ha.client.rest("POST", "/api/services/input_boolean/turn_on", { entity_id: LIGHT });
        throw new Error("assertion failed in the test");
      }),
    );

    expect(ha.states[LIGHT]?.state).toBe("off");
  });

  test("AC-10: the error of a failing body is rethrown", async () => {
    const ha = instance();

    const message = await rejectionMessage(
      restore.withRestore(ha.client, async () => {
        throw new Error("assertion failed in the test");
      }),
    );

    expect(message).toBe("assertion failed in the test");
  });

  test("AC-10: the result of a passing body is returned", async () => {
    const ha = instance();

    const result = await restore.withRestore(ha.client, async () => "result of the test");

    expect(result).toBe("result of the test");
  });

  test("AC-12: when body and restore both fail, the body error stays the leading one", async () => {
    const ha = instance("on");
    const stubborn = ignoringServices(ha, "/api/services/input_boolean/turn_on");

    const message = await rejectionMessage(
      restore.withRestore(stubborn, async () => {
        await ha.client.rest("POST", "/api/services/input_boolean/turn_off", { entity_id: LIGHT });
        throw new Error("assertion failed in the test");
      }),
    );

    expect(message).toBe("assertion failed in the test");
  });

  test("AC-12: when body and restore both fail, the restore failure is reported too", async () => {
    const ha = instance("on");
    const stubborn = ignoringServices(ha, "/api/services/input_boolean/turn_on");
    let thrown: unknown;

    try {
      await restore.withRestore(stubborn, async () => {
        await ha.client.rest("POST", "/api/services/input_boolean/turn_off", { entity_id: LIGHT });
        throw new Error("assertion failed in the test");
      });
    } catch (error) {
      thrown = error;
    }

    const err = thrown as { cause?: unknown; errors?: unknown[] };
    const related = [err.cause, ...(err.errors ?? [])].map((e) =>
      e instanceof Error ? e.message : String(e),
    );
    expect(related.join("\n")).toContain(LIGHT);
  });

  test("AC-12: a failing restore after a passing body is thrown with the entity", async () => {
    const ha = instance("on");
    const stubborn = ignoringServices(ha, "/api/services/input_boolean/turn_on");

    const message = await rejectionMessage(
      restore.withRestore(stubborn, async () => {
        await ha.client.rest("POST", "/api/services/input_boolean/turn_off", { entity_id: LIGHT });
      }),
    );

    expect(message).toContain(LIGHT);
  });
});

test.describe("AC-12: withRestore keeps the restore failure when the body throws a non-Error", () => {
  async function thrownBy(body: () => Promise<never>): Promise<unknown> {
    const ha = instance("on");
    const stubborn = ignoringServices(ha, "/api/services/input_boolean/turn_on");
    try {
      await restore.withRestore(stubborn, async () => {
        await ha.client.rest("POST", "/api/services/input_boolean/turn_off", { entity_id: LIGHT });
        return body();
      });
    } catch (error) {
      return error;
    }
    return undefined;
  }

  function relatedMessages(thrown: unknown): string {
    const err = thrown as { cause?: unknown; errors?: unknown[] };
    return [err.cause, ...(err.errors ?? [])]
      .map((e) => (e instanceof Error ? e.message : String(e)))
      .join("\n");
  }

  test("AC-12: a thrown string with a failing restore still reports the entity", async () => {
    const thrown = await thrownBy(async () => {
      throw "plain string failure";
    });

    expect(relatedMessages(thrown)).toContain(LIGHT);
  });

  test("AC-12: a thrown string with a failing restore still reports the original value", async () => {
    const thrown = await thrownBy(async () => {
      throw "plain string failure";
    });

    expect(relatedMessages(thrown)).toContain("plain string failure");
  });

  test("AC-12: a thrown non-Error object with a failing restore still reports the entity", async () => {
    const thrown = await thrownBy(async () => {
      throw { reason: "not an error instance" };
    });

    expect(relatedMessages(thrown)).toContain(LIGHT);
  });

  test("AC-12: a thrown string without a restore failure is rethrown unchanged", async () => {
    const ha = instance("on");
    let thrown: unknown;

    try {
      await restore.withRestore(ha.client, async () => {
        throw "plain string failure";
      });
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBe("plain string failure");
  });
});
