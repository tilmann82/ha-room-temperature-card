import { statSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import { parseRgb } from "../test-support/color";
import {
  assertCardFits,
  assertDarkerThan,
  assertFocusIndicator,
  assertNoContrastViolations,
  axeInclude,
  calibrateViewportWidth,
  isLaunchScreenVisible,
  pressTabUntil,
  readCardBackground,
  readCardHostChains,
  readCardLayout,
  readCardWidth,
  readDeepActive,
  readFocusedCard,
  readPixels,
  screenshotPath,
  settleFocusedCard,
  shootWithoutOverlay,
  uniqueHostChains,
} from "./support/appearance";
import { TEST_ENTITY_ID, TEST_ENTITY_STATE } from "./support/desired-state";
import { test } from "./support/fixtures";
import type { HaClient } from "./support/ha-client";

// Project `ha`, with browser (ADR 0004, group I, "Darstellung"): AC-30 to AC-34, card AC-24, AC-30, AC-31.
//
// Uses the contract of ./support/fixtures.ts (see live-update.spec.ts): `ha`, `haPage`, `openView`, `restore`.
// The color scheme of the browser is emulated per describe block (`colorScheme`, ADR 0004, option 5-i);
// HA follows it with its default theme in mode "auto".

const TITLE = TEST_ENTITY_STATE.attributes.friendly_name;
const MISSING_ENTITY = "sensor.gibt_es_nicht";
const MAX_TABS = 80;
const WIDE_VIEWPORT_START = 1000;
const VIEWPORT_HEIGHT = 800;
const LAUNCH_SCREEN_TIMEOUT_MS = 15_000;
const LAUNCH_SCREEN_POLL_MS = 200;
const SCHEMES = ["light", "dark"] as const;

async function setTestEntityState(ha: HaClient, state: string): Promise<void> {
  const response = await ha.rest("POST", `/api/states/${TEST_ENTITY_ID}`, {
    state,
    attributes: TEST_ENTITY_STATE.attributes,
  });
  expect([200, 201], `setting ${TEST_ENTITY_ID} to "${state}"`).toContain(response.status);
}

/** Shows a number, "nicht verfügbar" and "ungültiger Wert" at the same time (view `karten`). */
async function showAllThreeStates(ha: HaClient, page: Page): Promise<void> {
  await setTestEntityState(ha, "abc");
  const cards = page.locator("room-temperature-card");
  await expect(cards.filter({ hasText: TITLE })).toContainText("ungültiger Wert");
  await expect(cards.filter({ hasText: MISSING_ENTITY })).toContainText("nicht verfügbar");
  await expect(cards.filter({ hasText: "Bad" })).toContainText(/\d,\d\s*°C/);
}

for (const scheme of SCHEMES) {
  test.describe(`browser color scheme: ${scheme}`, () => {
    test.use({ colorScheme: scheme });

    test(`AC-${scheme === "light" ? 30 : 31}: reports no color-contrast violation in the ${scheme} scheme`, async ({
      ha,
      haPage,
      openView,
      restore,
    }) => {
      void restore;
      await openView("karten");
      await showAllThreeStates(ha, haPage);
      const chains = uniqueHostChains(await haPage.evaluate(readCardHostChains));
      let axe = new AxeBuilder({ page: haPage }).withRules(["color-contrast"]);
      for (const chain of chains) axe = axe.include(axeInclude(chain));

      const results = await axe.analyze();

      assertNoContrastViolations(results, `${scheme} scheme`);
    });

    test(`AC-32: shows a focus indicator inside the ha-card of a tappable card in the ${scheme} scheme`, async ({
      haPage,
      openView,
    }) => {
      await openView("karten");

      const presses = await pressTabUntil({
        press: () => haPage.keyboard.press("Tab"),
        read: () => haPage.evaluate(readDeepActive),
        isTarget: (active) => active.isCard && active.label?.startsWith("Bad,") === true,
        max: MAX_TABS,
      });

      expect(presses, "Tab presses to reach the card").toBeGreaterThan(0);
      await haPage.evaluate(settleFocusedCard);
      const focused = await haPage.evaluate(readFocusedCard);
      // The card box is fractional in HA: clip to whole pixels around it and probe relative to its edges.
      const { rect } = focused;
      const x = Math.floor(rect.x);
      const y = Math.floor(rect.y);
      const width = Math.ceil(rect.x + rect.width) - x;
      const height = Math.ceil(rect.y + rect.height) - y;
      const png = await haPage.screenshot({ clip: { x, y, width, height } });
      // Middle of each side, 3 px inside the border box: inside the 4 px inset ring, below the 2 px outline.
      const midX = Math.floor(rect.x - x + rect.width / 2);
      const midY = Math.floor(rect.y - y + rect.height / 2);
      const pixels = await haPage.evaluate(readPixels, {
        base64: png.toString("base64"),
        points: {
          left: [Math.floor(rect.x - x + 3), midY],
          right: [Math.floor(rect.x - x + rect.width - 3), midY],
          top: [midX, Math.floor(rect.y - y + 3)],
          bottom: [midX, Math.floor(rect.y - y + rect.height - 3)],
        },
      });
      assertFocusIndicator({
        focusVisible: focused.focusVisible,
        insideClip: focused.insideClip,
        edge: {
          left: pixels.left ?? [-1, -1, -1],
          right: pixels.right ?? [-1, -1, -1],
          top: pixels.top ?? [-1, -1, -1],
          bottom: pixels.bottom ?? [-1, -1, -1],
        },
        ring: parseRgb(focused.ring),
        background: parseRgb(focused.background),
      });
    });

    test(`AC-32: exposes room name and temperature as the accessible name of the tappable card in the ${scheme} scheme`, async ({
      haPage,
      openView,
    }) => {
      await openView("karten");

      const button = haPage.getByRole("button", { name: /^Bad, \d+,\d\s?°C$/ });

      await expect(button).toHaveCount(1);
    });

    test(`AC-34: writes a full-page screenshot of the dashboard in the ${scheme} scheme`, async ({
      ha,
      haPage,
      openView,
      restore,
    }) => {
      void restore;
      await openView("karten");
      await showAllThreeStates(ha, haPage);
      const path = screenshotPath(scheme);

      await shootWithoutOverlay({
        isVisible: () => haPage.evaluate(isLaunchScreenVisible),
        shoot: () => haPage.screenshot({ path, fullPage: true }),
        what: "Das HA-Ladeoverlay (#ha-launch-screen)",
        timeoutMs: LAUNCH_SCREEN_TIMEOUT_MS,
        intervalMs: LAUNCH_SCREEN_POLL_MS,
      });

      expect(statSync(path).size, `size of ${path}`).toBeGreaterThan(0);
    });
  });
}

test.describe("browser color scheme: dark theme is really applied", () => {
  test.use({ colorScheme: "dark" });

  test("AC-31: the card background in the dark scheme is darker than in the light scheme", async ({
    haPage,
    openView,
  }) => {
    await openView("karten");
    const dark = await haPage.evaluate(readCardBackground);

    await haPage.emulateMedia({ colorScheme: "light" });
    await openView("karten");
    const light = await haPage.evaluate(readCardBackground);

    assertDarkerThan(dark, light);
  });
});

test.describe("card widths in the panel view `breite`", () => {
  for (const target of [150, 600]) {
    test(`AC-33: title and value stay inside a card of about ${target} px with a long name`, async ({
      haPage,
      openView,
    }) => {
      await openView("breite");
      const frames = () =>
        haPage.evaluate(
          () =>
            new Promise<void>((resolve) =>
              requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
            ),
        );

      const { cardWidth } = await calibrateViewportWidth({
        target,
        start: target + WIDE_VIEWPORT_START,
        apply: async (viewport) => {
          await haPage.setViewportSize({ width: viewport, height: VIEWPORT_HEIGHT });
          await frames();
          return haPage.evaluate(readCardWidth);
        },
      });

      expect(cardWidth, "card width as precondition").toBeGreaterThan(target * 0.9);
      expect(cardWidth, "card width as precondition").toBeLessThan(target * 1.1);
      await expect(haPage.locator("room-temperature-card")).toContainText(/\d,\d\s*°C/);
      assertCardFits(await haPage.evaluate(readCardLayout), `${target} px (${cardWidth} px)`);
    });
  }
});
