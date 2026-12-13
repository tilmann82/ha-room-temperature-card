import type { Page } from "@playwright/test";
import { DASHBOARD_URL_PATH } from "./desired-state";
import type { HaClient } from "./ha-client";

// Kapselt die HA-Interna rund um Bearbeitungsmodus und Dialog "Karte hinzufügen" (ADR 0004, Risiko
// zu Interna). Gebaut für HA 2026.12 mit deutscher Oberfläche; alles läuft über Rollen, sichtbare
// Texte und den Shadow-DOM-Durchgriff von Playwright, nie über private Eigenschaften der Dialoge.
// Der Bearbeitungsmodus ist reiner Oberflächenzustand und wird nicht im Dashboard gespeichert.

export const CARD_TYPE_NAME = "room-temperature-card";

export interface CardRegistration {
  type: string;
  name: string;
  description?: string;
}

/** Liest die Registrierung der Karte aus `window.customCards` der Seite. */
export async function readCardRegistration(page: Page): Promise<CardRegistration | undefined> {
  return page.evaluate((type) => {
    const cards = (window as unknown as { customCards?: CardRegistration[] }).customCards ?? [];
    const found = cards.find((card) => card.type === type);
    return found
      ? { type: found.type, name: found.name, description: found.description }
      : undefined;
  }, CARD_TYPE_NAME);
}

export async function enterEditMode(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Dashboard bearbeiten" }).click();
}

/** Beendet den Bearbeitungsmodus; ohne Fehler, wenn er schon beendet ist. */
export async function leaveEditMode(page: Page): Promise<void> {
  const done = page.getByRole("button", { name: "Fertig", exact: true });
  if (await done.isVisible().catch(() => false)) await done.click();
}

/** Bearbeitungsmodus an, Dialog "Karte hinzufügen" auf dem Reiter "Nach Karte". */
export async function openCardPicker(page: Page): Promise<void> {
  await enterEditMode(page);
  await page.getByRole("button", { name: "Karte hinzufügen" }).first().click();
  await page.getByRole("tab", { name: "Nach Karte" }).click();
}

export function pickerDialog(page: Page) {
  return page.getByRole("dialog", { name: "Zum Dashboard hinzufügen" });
}

export function pickerEntry(page: Page, cardName: string) {
  return page.getByRole("button", { name: cardName, exact: true });
}

/** Sucht im Kartenauswahldialog; HA durchsucht Typ, Name und Beschreibung. */
export async function searchCards(page: Page, text: string): Promise<void> {
  await page.getByPlaceholder("Karten durchsuchen").fill(text);
}

export function editDialog(page: Page) {
  return page.getByRole("dialog", { name: /Karte anpassen/ });
}

export function previewCard(page: Page) {
  return page.locator("hui-dialog-edit-card room-temperature-card");
}

/** Zeigt den Code-Editor des Kartendialogs und liefert dessen YAML-Text. */
export async function readCardYaml(page: Page): Promise<string> {
  await page.getByRole("button", { name: "Code-Editor anzeigen" }).click();
  const editor = page.locator("hui-dialog-edit-card .cm-content");
  await editor.waitFor();
  // biome-ignore lint/performance/useDomNodeTextContent: textContent verliert die Zeilenumbrüche des Editors, die parseEntityFromYaml braucht.
  return editor.innerText();
}

export async function cancelCardDialog(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Abbrechen" }).click();
}

/** Entität aus dem YAML der Kartenkonfiguration (Zeile `entity: <id>`), sonst `undefined`. */
export function parseEntityFromYaml(yaml: string): string | undefined {
  const match = /^entity:\s*["']?([a-z0-9_]+\.[a-z0-9_]+)["']?\s*$/m.exec(yaml);
  return match?.[1];
}

/** Liest die gespeicherte Dashboard-Konfiguration; reiner Lesezugriff, `force` bleibt aus. */
export async function readDashboardConfig(ha: HaClient): Promise<unknown> {
  return ha.callWs({ type: "lovelace/config", url_path: DASHBOARD_URL_PATH });
}
