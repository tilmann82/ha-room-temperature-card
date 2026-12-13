import { expect } from "@playwright/test";
import {
  cancelCardDialog,
  editDialog,
  leaveEditMode,
  openCardPicker,
  parseEntityFromYaml,
  pickerDialog,
  pickerEntry,
  previewCard,
  readCardRegistration,
  readCardYaml,
  readDashboardConfig,
  searchCards,
} from "./support/card-picker";
import { desiredDashboardConfig } from "./support/desired-state";
import { test } from "./support/fixtures";

// Project `ha`, with browser (ADR 0004, group F): AC-20 to AC-22, card AC-25 and AC-26.
//
// Uses the contract of ./support/fixtures.ts (see live-update.spec.ts): `ha`, `haPage`, `openView`, `restore`.
// All HA internals (edit mode, "add card" dialog, code editor) live in ./support/card-picker.ts.
// Edit mode is UI state only; each test leaves it again, even after a failure.

test("AC-20: the card is listed in the add-card dialog with its registered name", async ({
  haPage,
  openView,
  restore,
}) => {
  void restore;
  await openView("karten");
  const registration = await readCardRegistration(haPage);
  expect(registration, "card registered in window.customCards").toBeDefined();
  const name = registration?.name ?? "";
  try {
    await openCardPicker(haPage);

    await expect(pickerDialog(haPage)).toBeVisible();
    await searchCards(haPage, name);
    await expect(pickerEntry(haPage, name)).toBeVisible();
  } finally {
    await haPage.keyboard.press("Escape");
    await leaveEditMode(haPage);
  }
});

test("AC-20: the card is found by the description from its registration", async ({
  haPage,
  openView,
  restore,
}) => {
  void restore;
  await openView("karten");
  const registration = await readCardRegistration(haPage);
  expect(registration?.description, "description registered in window.customCards").toBeTruthy();
  const name = registration?.name ?? "";
  try {
    await openCardPicker(haPage);

    await searchCards(haPage, registration?.description ?? "");

    await expect(pickerEntry(haPage, name)).toBeVisible();
  } finally {
    await haPage.keyboard.press("Escape");
    await leaveEditMode(haPage);
  }
});

test("AC-21: the example configuration names an existing temperature entity", async ({
  ha,
  haPage,
  openView,
  restore,
}) => {
  void restore;
  await openView("karten");
  const name = (await readCardRegistration(haPage))?.name ?? "";
  try {
    await openCardPicker(haPage);
    await searchCards(haPage, name);
    await pickerEntry(haPage, name).click();
    await expect(editDialog(haPage)).toBeVisible();

    const entity = parseEntityFromYaml(await readCardYaml(haPage));

    expect(entity, "entity in the example configuration").toBeDefined();
    const state = await ha.rest("GET", `/api/states/${entity}`);
    expect(state.status, `entity ${entity} exists`).toBe(200);
    expect(
      (state.body as { attributes?: { device_class?: string } }).attributes?.device_class,
    ).toBe("temperature");
  } finally {
    await cancelCardDialog(haPage).catch(() => undefined);
    await leaveEditMode(haPage);
  }
});

test("AC-21: the preview shows room name and temperature without an error", async ({
  haPage,
  openView,
  restore,
}) => {
  void restore;
  await openView("karten");
  const name = (await readCardRegistration(haPage))?.name ?? "";
  try {
    await openCardPicker(haPage);
    await searchCards(haPage, name);
    await pickerEntry(haPage, name).click();
    await expect(editDialog(haPage)).toBeVisible();

    const preview = previewCard(haPage);

    await expect(preview).toContainText("Demo Raumtemperatur");
    await expect(preview).toContainText(/\d+,\d\s*°C/);
    await expect(haPage.locator("hui-dialog-edit-card hui-error-card:visible")).toHaveCount(0);
  } finally {
    await cancelCardDialog(haPage).catch(() => undefined);
    await leaveEditMode(haPage);
  }
});

test("AC-22: cancelling the dialog leaves the stored dashboard configuration unchanged", async ({
  ha,
  haPage,
  openView,
  restore,
}) => {
  void restore;
  await openView("karten");
  const name = (await readCardRegistration(haPage))?.name ?? "";
  const before = await readDashboardConfig(ha);
  const expectedPaths = (desiredDashboardConfig().views as { path: string }[]).map((v) => v.path);
  expect(before, "baseline dashboard configuration").toMatchObject({ views: expect.any(Array) });
  expect(
    (before as { views: { path?: string }[] }).views.map((v) => v.path),
    "baseline contains the provisioned views",
  ).toEqual(expectedPaths);
  try {
    await openCardPicker(haPage);
    await searchCards(haPage, name);
    await pickerEntry(haPage, name).click();
    await expect(editDialog(haPage)).toBeVisible();

    await cancelCardDialog(haPage);

    await expect(editDialog(haPage)).toHaveCount(0);
    expect(await readDashboardConfig(ha)).toEqual(before);
  } finally {
    await leaveEditMode(haPage);
  }
});
