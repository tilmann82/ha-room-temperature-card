import { expect, test } from "@playwright/test";
import type * as Env from "../support/env";
import { FAKE_TOKEN, FAKE_URL } from "./fixtures";

// The module is loaded in beforeAll, so a missing module fails these tests and not the whole run.
let env: typeof Env;
test.beforeAll(async () => {
  env = await import("../support/env");
});
const readHaEnv: typeof Env.readHaEnv = (source) => env.readHaEnv(source);

// Harness tests for e2e-ha/support/env.ts (ADR 0004, "Schutz vor Umgehung").
//
// Contract: readHaEnv(env = process.env) -> { url: string; token: string }
//   Throws an Error when HA_E2E_RUNNER is missing or empty (message names the command `test:ha`)
//   and when HA_E2E_URL or HA_E2E_TOKEN is missing or empty (message names the variable).
//   No message contains a value of a variable.

const withRunner = { HA_E2E_RUNNER: "1", HA_E2E_URL: FAKE_URL, HA_E2E_TOKEN: FAKE_TOKEN };

function messageOf(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  return "";
}

test.describe("AC-15: readHaEnv protects against running without the wrapper", () => {
  test("AC-15: returns url and token when the runner marker is set", () => {
    expect(readHaEnv(withRunner)).toEqual({ url: FAKE_URL, token: FAKE_TOKEN });
  });

  test("AC-15: throws when the runner marker is missing", () => {
    expect(() => readHaEnv({ HA_E2E_URL: FAKE_URL, HA_E2E_TOKEN: FAKE_TOKEN })).toThrow();
  });

  test("AC-15: throws when the runner marker is empty", () => {
    expect(() => readHaEnv({ ...withRunner, HA_E2E_RUNNER: "" })).toThrow();
  });

  test("AC-15: message points to the test:ha command", () => {
    const message = messageOf(() => readHaEnv({ HA_E2E_URL: FAKE_URL, HA_E2E_TOKEN: FAKE_TOKEN }));

    expect(message).toContain("test:ha");
  });

  test("AC-15: message never contains the token", () => {
    const message = messageOf(() => readHaEnv({ HA_E2E_URL: FAKE_URL, HA_E2E_TOKEN: FAKE_TOKEN }));

    expect(message).not.toBe("");
    expect(message.includes(FAKE_TOKEN), "message contains the token").toBe(false);
  });

  test("AC-15: message never contains the url", () => {
    const message = messageOf(() => readHaEnv({ HA_E2E_URL: FAKE_URL, HA_E2E_TOKEN: FAKE_TOKEN }));

    expect(message).not.toBe("");
    expect(message).not.toContain(FAKE_URL);
  });
});

test.describe("AC-2: readHaEnv names missing variables", () => {
  test("AC-2: missing token names HA_E2E_TOKEN", () => {
    const message = messageOf(() => readHaEnv({ HA_E2E_RUNNER: "1", HA_E2E_URL: FAKE_URL }));

    expect(message).toContain("HA_E2E_TOKEN");
  });

  test("AC-2: missing url names HA_E2E_URL", () => {
    const message = messageOf(() => readHaEnv({ HA_E2E_RUNNER: "1", HA_E2E_TOKEN: FAKE_TOKEN }));

    expect(message).toContain("HA_E2E_URL");
  });

  test("AC-2: missing url message does not contain the token", () => {
    const message = messageOf(() => readHaEnv({ HA_E2E_RUNNER: "1", HA_E2E_TOKEN: FAKE_TOKEN }));

    expect(message).not.toBe("");
    expect(message.includes(FAKE_TOKEN), "message contains the token").toBe(false);
  });
});
