import { expect } from "@playwright/test";
import { test } from "./support/fixtures";

// Project `ha`, with browser (ADR 0004, group E): AC-19, card AC-8.
//
// Contract of ./support/fixtures.ts that this test pins down:
//   `haPage`   Page whose context logs in with the token (init script hassTokens)
//   `openView` (view: string) => Promise<void>: opens /e2e-raumtemperatur/<view> in `haPage`, checks
//              the preconditions (not on /auth/authorize, German frontend, no HA error card)
//   `restore`  puts input_number.demo_temperature back to 21 after the test

const DEMO = "input_number.demo_temperature";
const NO_RELOAD_MARK = "__e2eNoReload";

test("AC-19: the card shows a new value without reloading the page", async ({
  ha,
  haPage,
  openView,
  restore,
}) => {
  void restore;
  await openView("karten");
  const card = haPage.locator("room-temperature-card").first();
  await expect(card).toContainText(/21,0\s*°C/);
  await haPage.evaluate((mark) => {
    (window as unknown as Record<string, unknown>)[mark] = true;
  }, NO_RELOAD_MARK);

  const response = await ha.rest("POST", "/api/services/input_number/set_value", {
    entity_id: DEMO,
    value: 23.5,
  });

  expect(response.status, "setting the demo temperature").toBe(200);
  await expect(card).toContainText(/23,5\s*°C/);
  const survived = await haPage.evaluate(
    (mark) => (window as unknown as Record<string, unknown>)[mark] === true,
    NO_RELOAD_MARK,
  );
  expect(survived, "page was reloaded").toBe(true);
});
