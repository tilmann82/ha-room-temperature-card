import { test as base, type Page } from "@playwright/test";
import { DASHBOARD_URL_PATH } from "./desired-state";
import { readHaEnv } from "./env";
import {
  assertGermanFrontend,
  assertLoggedIn,
  assertNoCardError,
  buildHassTokens,
  installHassTokens,
  waitForFirstRender,
} from "./ha-browser";
import { createHaClient, type HaClient } from "./ha-client";
import { withRestore } from "./restore";

const FIRST_RENDER_TIMEOUT_MS = 30_000;

interface HaFixtures {
  /** HA-Client für HA_E2E_URL/HA_E2E_TOKEN; nur über den Runner nutzbar. */
  ha: HaClient;
  /** Stellt Demo-Temperatur, Licht und Testentität nach dem Test wieder her, auch nach einem Fehlschlag. */
  restore: undefined;
  /** Seite, deren Kontext sich über hassTokens anmeldet (ADR 0004, Option 2A). */
  haPage: Page;
  /** Öffnet eine Ansicht des Test-Dashboards und prüft Anmeldung, Sprache und Fehlerkarten. */
  openView: (view: string) => Promise<void>;
}

export const test = base.extend<HaFixtures>({
  // biome-ignore lint/correctness/noEmptyPattern: Playwright verlangt ein Destructuring als erstes Argument.
  ha: async ({}, use) => {
    await use(createHaClient(readHaEnv()));
  },
  restore: async ({ ha }, use) => {
    await withRestore(ha, () => use(undefined));
  },
  // Das Token geht nur an addInitScript, nie an Playwrights `request`-Fixture (ADR 0004).
  haPage: async ({ context }, use) => {
    await context.addInitScript(installHassTokens, buildHassTokens(readHaEnv()));
    await use(await context.newPage());
  },
  openView: async ({ haPage }, use) => {
    await use(async (view) => {
      await haPage.goto(`${readHaEnv().url}/${DASHBOARD_URL_PATH}/${view}`);
      await haPage.waitForLoadState("domcontentloaded");
      // HA leitet per Skript um und legt evtl. versteckte Platzhalter-Fehlerkarten an: auf das
      // erste sichtbare Ergebnis warten (Karte, sichtbare Fehlerkarte oder Anmeldeseite).
      try {
        await waitForFirstRender(haPage, FIRST_RENDER_TIMEOUT_MS);
      } catch (error) {
        assertLoggedIn(haPage.url());
        throw error;
      }
      assertLoggedIn(haPage.url());
      // Erst wenn das Dashboard gerendert ist, steht die Sprache des Nutzers fest (vorher gilt "en").
      assertGermanFrontend(
        await haPage.evaluate(
          () =>
            (document.querySelector("home-assistant") as { hass?: { language?: string } } | null)
              ?.hass?.language,
        ),
      );
      assertNoCardError(await haPage.locator("hui-error-card:visible").count());
    });
  },
});
