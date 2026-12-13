import { expect } from "@playwright/test";
import { test } from "./support/fixtures";

// Project `ha`, without browser (ADR 0004, test strategy, "Fixture-Wiederherstellung"):
// the fixture `restore` puts input_number.demo_temperature back to 21 and input_boolean.demo_light
// back to its state from before the test, also when the test fails.
//
// Contract of ./support/fixtures.ts that these tests pin down:
//   `ha`      an HaClient for HA_E2E_URL/HA_E2E_TOKEN (readHaEnv, so only through the runner)
//   `restore` fixture that takes the snapshot before the test and restores after it (fixture
//             teardown, so also after a failure) with the logic of support/restore.ts
//
// The first test fails on purpose (test.fail), the second one runs after it (one worker, file
// order) and sees what the fixture left behind. The light is switched to the opposite state.

const DEMO = "input_number.demo_temperature";
const LIGHT = "input_boolean.demo_light";

interface StateBody {
  state: string;
}

test.describe.configure({ mode: "serial" });

let lightBefore = "";
// Set only after the first test has verified (read back) that its changes took effect. Because
// test.fail() also turns an unintended early error into a "pass", the follow-up tests check it.
let changed = false;

test.describe("AC-10/AC-12: the fixture restore after a failing test", () => {
  test("AC-10/AC-12: a test changes the values and then fails on purpose", async ({
    ha,
    restore,
  }) => {
    test.fail();
    void restore;
    const light = (await ha.rest("GET", `/api/states/${LIGHT}`)).body as StateBody;
    lightBefore = light.state;
    const opposite = light.state === "on" ? "off" : "on";
    const temperatureSet = await ha.rest("POST", "/api/services/input_number/set_value", {
      entity_id: DEMO,
      value: 30,
    });
    const lightSet = await ha.rest(
      "POST",
      `/api/services/input_boolean/${opposite === "on" ? "turn_on" : "turn_off"}`,
      { entity_id: LIGHT },
    );
    const demoAfter = (await ha.rest("GET", `/api/states/${DEMO}`)).body as StateBody;
    const lightAfter = (await ha.rest("GET", `/api/states/${LIGHT}`)).body as StateBody;
    expect(temperatureSet.status, "setting the temperature").toBe(200);
    expect(lightSet.status, "switching the light").toBe(200);
    expect(Number(demoAfter.state), "temperature read back").toBe(30);
    expect(lightAfter.state, "light read back").toBe(opposite);
    changed = true;

    expect(light.state, "intentional failure").toBe("changed by the test");
  });

  test("AC-10: afterwards the demo temperature is 21", async ({ ha }) => {
    expect(changed, "the first test did not change the values").toBe(true);
    const demo = (await ha.rest("GET", `/api/states/${DEMO}`)).body as StateBody;

    expect(Number(demo.state)).toBe(21);
  });

  test("AC-12: afterwards the light has its state from before the failing test", async ({ ha }) => {
    expect(changed, "the first test did not change the values").toBe(true);
    const light = (await ha.rest("GET", `/api/states/${LIGHT}`)).body as StateBody;

    expect(light.state).toBe(lightBefore);
  });
});
