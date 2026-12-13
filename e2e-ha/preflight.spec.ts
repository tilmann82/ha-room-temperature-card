import { expect, test } from "@playwright/test";
import { readHaEnv } from "./support/env";
import { createHaClient } from "./support/ha-client";
import { runPreflight } from "./support/preflight";

// Project `ha`, without browser (ADR 0004, test strategy): preflight with a wrong token against
// the real instance. Covers AC-4 (distinguishes invalid token) and AC-15 (token not in the message).
// The wrong token is an obviously fake value, never a real one.

const WRONG_TOKEN = "e2e-wrong-token-not-real";

async function preflightMessage(): Promise<string> {
  const { url } = readHaEnv();
  const client = createHaClient({ url, token: WRONG_TOKEN });
  try {
    await runPreflight(client, url);
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  return "";
}

test.describe("AC-4: preflight with a wrong token against the instance", () => {
  // One failed login per run, shared by all tests of this block.
  let message: string;
  test.beforeAll(async () => {
    message = await preflightMessage();
  });

  test("AC-4: a wrong token is reported as Token ungültig", () => {
    expect(message).toContain("Token ungültig");
  });

  test("AC-4: a wrong token is not reported as missing admin rights", () => {
    expect(message).not.toBe("");
    expect(message).not.toContain("kein Admin");
  });

  // The assertions on tokens compare booleans, so a failing run never prints the real token.
  test("AC-15: the message does not contain the wrong token", () => {
    expect(message).not.toBe("");
    expect(message.includes(WRONG_TOKEN), "message contains the wrong token").toBe(false);
  });

  test("AC-15: the message does not contain the real token", () => {
    expect(message).not.toBe("");
    expect(message.includes(readHaEnv().token), "message contains HA_E2E_TOKEN").toBe(false);
  });
});
