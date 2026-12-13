import { expect } from "@playwright/test";
import { DEMO_TEMPERATURE_ID } from "./support/desired-state";
import { test } from "./support/fixtures";
import {
  assertNoRenders,
  assertRendered,
  hassHasState,
  installRenderCounter,
  readRenderCounts,
} from "./support/render-count";

// Project `ha`, with browser (ADR 0004, group H, "Rendering-Zählung"): AC-28, AC-29, card performance (ADR 0003 item 8).
//
// Uses the contract of ./support/fixtures.ts (see live-update.spec.ts): `ha`, `haPage`, `openView`, `restore`.
// Rendering is counted from outside via ./support/render-count.ts, with no helper code in the card.

const LIGHT = "input_boolean.demo_light";
const DEMO_SENSOR = "sensor.demo_raumtemperatur";
const HASS_TIMEOUT_MS = 15_000;

test("AC-28: toggling an unrelated entity does not re-render any card", async ({
  ha,
  haPage,
  openView,
  restore,
}) => {
  void restore;
  await openView("karten");
  const cards = await haPage.evaluate(installRenderCounter);
  expect(cards, "cards found on the page").toBeGreaterThan(0);
  await haPage.evaluate(readRenderCounts);
  const before = await ha.rest("GET", `/api/states/${LIGHT}`);
  const target = (before.body as { state?: string }).state === "on" ? "off" : "on";

  const response = await ha.rest("POST", "/api/services/input_boolean/toggle", {
    entity_id: LIGHT,
  });

  expect(response.status, "toggling the demo light").toBe(200);
  await haPage.waitForFunction(
    hassHasState,
    { entityId: LIGHT, state: target },
    { timeout: HASS_TIMEOUT_MS },
  );
  assertNoRenders(await haPage.evaluate(readRenderCounts));
});

test("AC-29: changing the demo temperature re-renders the card for its sensor", async ({
  ha,
  haPage,
  openView,
  restore,
}) => {
  void restore;
  await openView("karten");
  await haPage.evaluate(installRenderCounter);
  await haPage.evaluate(readRenderCounts);

  const response = await ha.rest("POST", "/api/services/input_number/set_value", {
    entity_id: DEMO_TEMPERATURE_ID,
    value: 23.5,
  });

  expect(response.status, "setting the demo temperature").toBe(200);
  await haPage.waitForFunction(
    hassHasState,
    { entityId: DEMO_SENSOR, state: "23.5" },
    { timeout: HASS_TIMEOUT_MS },
  );
  assertRendered(await haPage.evaluate(readRenderCounts), DEMO_SENSOR);
});
