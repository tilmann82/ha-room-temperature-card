import { expect } from "@playwright/test";
import { TEST_ENTITY_ID, TEST_ENTITY_STATE } from "./support/desired-state";
import { test } from "./support/fixtures";
import type { HaClient } from "./support/ha-client";

// Project `ha`, with browser (ADR 0004, group G): AC-23 to AC-27, card AC-9 to AC-12.
//
// Uses the contract of ./support/fixtures.ts (see live-update.spec.ts): `haPage`, `openView`, `restore`.
// `restore` puts the virtual test entity back to its baseline state after each test.

const TITLE = TEST_ENTITY_STATE.attributes.friendly_name;
const UNAVAILABLE_TEXT = "nicht verfügbar";

async function setTestEntityState(ha: HaClient, state: string): Promise<void> {
  const response = await ha.rest("POST", `/api/states/${TEST_ENTITY_ID}`, {
    state,
    attributes: TEST_ENTITY_STATE.attributes,
  });
  expect([200, 201], `setting ${TEST_ENTITY_ID} to "${state}"`).toContain(response.status);
}

test("AC-23: the card shows title and 'not available' when the state is unavailable", async ({
  ha,
  haPage,
  openView,
  restore,
}) => {
  void restore;
  await openView("karten");
  const card = haPage.locator("room-temperature-card").filter({ hasText: TITLE });
  await expect(card).toContainText(/21,5\s*°C/);

  await setTestEntityState(ha, "unavailable");

  await expect(card).toContainText(UNAVAILABLE_TEXT);
  await expect(card).toContainText(TITLE);
  await expect(card).not.toContainText("°C");
});

test("AC-24: the card shows the same 'not available' view when the state is unknown", async ({
  ha,
  haPage,
  openView,
  restore,
}) => {
  void restore;
  await openView("karten");
  const card = haPage.locator("room-temperature-card").filter({ hasText: TITLE });
  await expect(card).toContainText(/21,5\s*°C/);

  await setTestEntityState(ha, "unknown");

  await expect(card).toContainText(UNAVAILABLE_TEXT);
  await expect(card).toContainText(TITLE);
  await expect(card).not.toContainText("°C");
});

test("AC-25: the card shows 'invalid value' instead of a number for a non-numeric state", async ({
  ha,
  haPage,
  openView,
  restore,
}) => {
  void restore;
  await openView("karten");
  const card = haPage.locator("room-temperature-card").filter({ hasText: TITLE });
  await expect(card).toContainText(/21,5\s*°C/);

  await setTestEntityState(ha, "abc");

  await expect(card).toContainText("ungültiger Wert");
  await expect(card).not.toContainText("°C");
});

test("AC-26: the card shows the rounded value again without reloading after a numeric state", async ({
  ha,
  haPage,
  openView,
  restore,
}) => {
  void restore;
  await openView("karten");
  const card = haPage.locator("room-temperature-card").filter({ hasText: TITLE });
  await setTestEntityState(ha, "unavailable");
  await expect(card).toContainText(UNAVAILABLE_TEXT);
  await haPage.evaluate(() => {
    (window as unknown as Record<string, unknown>).__e2eNoReload = true;
  });

  await setTestEntityState(ha, "19.96");

  await expect(card).toContainText(/20,0\s*°C/);
  const survived = await haPage.evaluate(
    () => (window as unknown as Record<string, unknown>).__e2eNoReload === true,
  );
  expect(survived, "page was reloaded").toBe(true);
});

test("AC-27: the card for a missing entity shows its id as title and 'not available'", async ({
  haPage,
  openView,
}) => {
  await openView("karten");

  const card = haPage.locator("room-temperature-card").filter({ hasText: "sensor.gibt_es_nicht" });

  await expect(card).toHaveCount(1);
  await expect(card).toContainText(UNAVAILABLE_TEXT);
});
