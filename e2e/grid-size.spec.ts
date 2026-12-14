import { expect, type Page, test } from "@playwright/test";

// Browser tests for the "Größe in der Abschnittsansicht" addendum of the card spec
// (docs/specs/room-temperature-card.md, Karten-Spec AC-32 to AC-38). These numbers are NOT the
// AC numbers of the E2E spec (e2e-ha/). The fixture host gets a fixed height to mimic the grid
// cell that the HA sections view assigns to the card.

const ORIGIN = "https://fixture.test";
const FIXTURE_PATH = new URL("./fixture.html", import.meta.url).pathname;
const MODULE_PATH = new URL("../dist/room-temperature-card.js", import.meta.url).pathname;

const ENTITY = "sensor.wohnzimmer_temperatur";
const LONG_NAME =
  "Wohnzimmer mit Essbereich und Kochinsel im Erdgeschoss des Gartenhauses am Seeufer";

type StateKind = "value" | "unavailable" | "invalid";

const STATES: Record<StateKind, string> = {
  value: "21.5",
  unavailable: "unavailable",
  invalid: "abc",
};

interface MountOptions {
  width?: number;
  height?: number;
  state?: string;
  name?: string;
  tapAction?: { action: string };
  clip?: boolean;
  unit?: string;
  warnAbove?: number;
  warnBelow?: number;
}

async function mount(page: Page, options: MountOptions = {}): Promise<void> {
  const {
    width = 320,
    height,
    state = "21.5",
    name,
    tapAction,
    clip,
    unit = "°C",
    warnAbove,
    warnBelow,
  } = options;
  await page.evaluate(
    (args) => (window as unknown as { mountCard: (a: unknown) => Promise<void> }).mountCard(args),
    {
      theme: "light",
      width,
      height,
      clip,
      hass: {
        language: "de",
        locale: { language: "de", number_format: "language" },
        states: {
          [ENTITY]: {
            entity_id: ENTITY,
            state,
            attributes: { friendly_name: "Wohnzimmer", unit_of_measurement: unit },
          },
        },
      },
      config: {
        type: "custom:room-temperature-card",
        entity: ENTITY,
        ...(warnAbove !== undefined ? { warn_above: warnAbove } : {}),
        ...(warnBelow !== undefined ? { warn_below: warnBelow } : {}),
        ...(name ? { name } : {}),
        ...(tapAction ? { tap_action: tapAction } : {}),
      },
    },
  );
}

test.beforeEach(async ({ page }) => {
  await page.route(`${ORIGIN}/**`, async (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === "/") return route.fulfill({ path: FIXTURE_PATH, contentType: "text/html" });
    if (pathname === "/room-temperature-card.js") {
      return route.fulfill({ path: MODULE_PATH, contentType: "text/javascript" });
    }
    return route.fulfill({ status: 404 });
  });
  await page.goto(`${ORIGIN}/`);
});

// Measures card, title and value rectangles; content block = union of title and value.
async function measure(page: Page) {
  return page.locator("room-temperature-card ha-card").evaluate((card) => {
    // Reference is the assigned parent area (the grid cell), so a card that does not fill it
    // cannot pass the centering checks by accident.
    const cardRect = (card.getRootNode() as ShadowRoot).host.parentElement?.getBoundingClientRect();
    if (!cardRect) throw new Error("host missing");
    const title = card.querySelector(".title")?.getBoundingClientRect();
    const value = card.querySelector(".value")?.getBoundingClientRect();
    if (!title || !value) throw new Error("title or value element missing");
    const top = Math.min(title.top, value.top);
    const bottom = Math.max(title.bottom, value.bottom);
    const left = Math.min(title.left, value.left);
    const right = Math.max(title.right, value.right);
    return {
      cardHeight: card.getBoundingClientRect().height,
      gapTop: top - cardRect.top,
      gapBottom: cardRect.bottom - bottom,
      leftOverflow: cardRect.left - left,
      rightOverflow: right - cardRect.right,
      contentHeight: bottom - top,
      scrollHeight: card.scrollHeight,
      clientHeight: card.clientHeight,
      scrollWidth: card.scrollWidth,
      clientWidth: card.clientWidth,
      titleScrollWidth: card.querySelector(".title")?.scrollWidth ?? 0,
      titleClientWidth: card.querySelector(".title")?.clientWidth ?? 0,
      valueScrollWidth: card.querySelector(".value")?.scrollWidth ?? 0,
      valueClientWidth: card.querySelector(".value")?.clientWidth ?? 0,
    };
  });
}

test.describe("Karten-Spec AC-33: card fills the assigned height", () => {
  for (const height of [120, 200]) {
    test(`Karten-Spec AC-33: ha-card is ${height} px high in a ${height} px high parent`, async ({
      page,
    }) => {
      await mount(page, { width: 320, height });

      const box = await page.locator("room-temperature-card ha-card").boundingBox();

      expect(Math.abs((box?.height ?? 0) - height)).toBeLessThanOrEqual(1);
    });
  }
});

test.describe("Karten-Spec AC-34: content is vertically centered", () => {
  for (const height of [120, 200]) {
    for (const kind of Object.keys(STATES) as StateKind[]) {
      test(`Karten-Spec AC-34: centers title and ${kind} text in a ${height} px high parent`, async ({
        page,
      }) => {
        await mount(page, { width: 320, height, state: STATES[kind] });

        const m = await measure(page);

        // Equal gaps above and below means the content center equals the card center.
        expect(Math.abs(m.gapTop - m.gapBottom)).toBeLessThanOrEqual(4);
        expect(m.gapTop).toBeGreaterThanOrEqual(0);
      });
    }
  }
});

test.describe("Karten-Spec AC-35: minimum size 150 x 120 px", () => {
  test("Karten-Spec AC-35: shows title and value with unit completely without overflow", async ({
    page,
  }) => {
    await mount(page, { width: 150, height: 120, state: "-23.5" });

    const m = await measure(page);

    expect(m.gapTop).toBeGreaterThanOrEqual(0);
    expect(m.gapBottom).toBeGreaterThanOrEqual(0);
    expect(m.leftOverflow).toBeLessThanOrEqual(0);
    expect(m.rightOverflow).toBeLessThanOrEqual(0);
    expect(m.scrollHeight).toBeLessThanOrEqual(m.clientHeight);
    expect(m.scrollWidth).toBeLessThanOrEqual(m.clientWidth);
    expect(m.valueScrollWidth).toBeLessThanOrEqual(m.valueClientWidth);
    expect(m.titleScrollWidth).toBeLessThanOrEqual(m.titleClientWidth);
  });

  test("Karten-Spec AC-35: keeps the card at 120 px height and does not grow beyond it", async ({
    page,
  }) => {
    await mount(page, { width: 150, height: 120, state: "-23.5" });

    const m = await measure(page);

    expect(Math.abs(m.cardHeight - 120)).toBeLessThanOrEqual(1);
  });

  test("Karten-Spec AC-35: truncates a very long room name on one line without overflow", async ({
    page,
  }) => {
    await mount(page, { width: 150, height: 120, state: "-23.5", name: LONG_NAME });

    const m = await measure(page);

    expect(m.titleScrollWidth).toBeGreaterThan(m.titleClientWidth);
    expect(m.leftOverflow).toBeLessThanOrEqual(0);
    expect(m.rightOverflow).toBeLessThanOrEqual(0);
    expect(m.gapTop).toBeGreaterThanOrEqual(0);
    expect(m.gapBottom).toBeGreaterThanOrEqual(0);
    expect(m.valueScrollWidth).toBeLessThanOrEqual(m.valueClientWidth);
  });
});

test.describe("Karten-Spec AC-36: whole card surface is interactive", () => {
  async function countActions(page: Page): Promise<void> {
    await page.evaluate(() => {
      const w = window as unknown as { actions: number };
      w.actions = 0;
      document.addEventListener("hass-action", () => {
        w.actions += 1;
      });
    });
  }
  const actions = (page: Page) =>
    page.evaluate(() => (window as unknown as { actions: number }).actions);

  for (const corner of ["top", "bottom"] as const) {
    test(`Karten-Spec AC-36: fires the tap action when clicking the ${corner} edge area of a 200 px high card`, async ({
      page,
    }) => {
      await mount(page, { width: 320, height: 200 });
      await countActions(page);
      // The area is measured on the parent: the whole assigned area must react to a tap.
      const box = await page.locator("#host").boundingBox();
      if (!box) throw new Error("Host has no bounding box");

      await page.mouse.click(box.x + 8, corner === "top" ? box.y + 8 : box.y + box.height - 8);

      expect(await actions(page)).toBe(1);
    });
  }

  test("Karten-Spec AC-36: fires the tap action on Enter when focused in a fixed height parent", async ({
    page,
  }) => {
    await mount(page, { width: 320, height: 200 });
    await countActions(page);

    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");

    expect(await actions(page)).toBe(1);
  });

  test("Karten-Spec AC-36: focus ring stays inside an overflow-hidden parent of the same size as the card", async ({
    page,
  }) => {
    await mount(page, { width: 320, height: 200, clip: true });

    await page.keyboard.press("Tab");

    const geometry = await page.locator("room-temperature-card ha-card").evaluate((el) => {
      const container = document.getElementById("host");
      if (!container) throw new Error("host missing");
      const style = getComputedStyle(el);
      const outward = Math.max(
        0,
        Number.parseFloat(style.outlineOffset) + Number.parseFloat(style.outlineWidth),
      );
      const card = el.getBoundingClientRect();
      const box = container.getBoundingClientRect();
      return {
        focusVisible: el.matches(":focus-visible"),
        heightGap: box.height - card.height,
        top: card.top - outward - box.top,
        bottom: box.bottom - (card.bottom + outward),
        left: card.left - outward - box.left,
        right: box.right - (card.right + outward),
      };
    });

    expect(geometry.focusVisible).toBe(true);
    expect(Math.abs(geometry.heightGap)).toBeLessThanOrEqual(1);
    // The card must cover the whole parent, so the ring is visible at the bottom edge, too.
    expect(geometry.bottom).toBeGreaterThanOrEqual(0);
    expect(geometry.top).toBeGreaterThanOrEqual(0);
    expect(geometry.left).toBeGreaterThanOrEqual(0);
    expect(geometry.right).toBeGreaterThanOrEqual(0);
  });

  test("Karten-Spec AC-36: card with action none is not focusable in a fixed height parent", async ({
    page,
  }) => {
    await mount(page, { width: 320, height: 200, tapAction: { action: "none" } });

    const tabindex = await page
      .locator("room-temperature-card ha-card")
      .evaluate((el) => el.getAttribute("tabindex"));

    expect(tabindex).toBeNull();
  });
});

test.describe("Karten-Spec AC-38: height without assigned height", () => {
  test("Karten-Spec AC-38: card height is determined by its content when the parent has auto height", async ({
    page,
  }) => {
    await mount(page, { width: 320 });

    const m = await page.locator("room-temperature-card ha-card").evaluate((card) => {
      const title = card.querySelector(".title")?.getBoundingClientRect();
      const value = card.querySelector(".value")?.getBoundingClientRect();
      const style = getComputedStyle(card);
      const titleMargin = Number.parseFloat(
        getComputedStyle(card.querySelector(".title") as Element).marginBottom,
      );
      return {
        cardHeight: card.getBoundingClientRect().height,
        contentSum:
          (title?.height ?? 0) +
          titleMargin +
          (value?.height ?? 0) +
          Number.parseFloat(style.paddingTop) +
          Number.parseFloat(style.paddingBottom),
      };
    });

    expect(Math.abs(m.cardHeight - m.contentSum)).toBeLessThanOrEqual(1);
    expect(m.cardHeight).toBeLessThan(120);
  });

  test("Karten-Spec AC-38: auto height does not enforce a minimum height beyond the touch target", async ({
    page,
  }) => {
    await mount(page, { width: 320, tapAction: { action: "none" } });

    const box = await page.locator("room-temperature-card ha-card").boundingBox();

    expect(box?.height).toBeLessThan(120);
  });
});

// Warning state (ADR 0007, option 1): with an assigned height the card keeps that height and the
// word wraps below the number if needed, so nothing overflows.
interface WarningCase {
  label: string;
  options: MountOptions;
}

const LONG_WARNING_CASES: WarningCase[] = [
  {
    label: "-23,5 °C niedrig",
    options: { state: "-23.5", unit: "°C", warnBelow: -1 },
  },
  {
    label: "100,0 % hoch",
    options: { state: "100", unit: "%", warnAbove: 50 },
  },
];

test.describe("Karten-Spec AC-71: long warning values in the minimum size 150 x 120 px", () => {
  for (const { label, options } of LONG_WARNING_CASES) {
    test(`Karten-Spec AC-71: shows title, value, unit and word of "${label}" completely`, async ({
      page,
    }) => {
      await mount(page, { ...options, width: 150, height: 120, clip: true });

      const m = await page.locator("room-temperature-card ha-card").evaluate((card) => {
        const parent = (
          card.getRootNode() as ShadowRoot
        ).host.parentElement?.getBoundingClientRect();
        if (!parent) throw new Error("host missing");
        const parts = [".title", ".value", ".unit", ".warning-word"].map((selector) => {
          const el = card.querySelector(selector);
          if (!el) throw new Error(`${selector} missing`);
          const r = el.getBoundingClientRect();
          return {
            selector,
            inside:
              r.left >= parent.left &&
              r.right <= parent.right &&
              r.top >= parent.top &&
              r.bottom <= parent.bottom,
            visibleText: (el.textContent ?? "").trim().length > 0,
          };
        });
        const value = card.querySelector(".value") as HTMLElement;
        return {
          parts,
          valueOverflows: value.scrollWidth > value.clientWidth,
          cardOverflowsX: card.scrollWidth > card.clientWidth,
          cardOverflowsY: card.scrollHeight > card.clientHeight,
        };
      });

      expect(m.parts.filter((p) => !p.inside || !p.visibleText)).toEqual([]);
      expect(m.valueOverflows).toBe(false);
      expect(m.cardOverflowsX).toBe(false);
      expect(m.cardOverflowsY).toBe(false);
    });

    test(`Karten-Spec AC-71: keeps the title above the value for "${label}" at 150 x 120 px`, async ({
      page,
    }) => {
      await mount(page, { ...options, width: 150, height: 120 });

      const gap = await page.locator("room-temperature-card ha-card").evaluate((card) => {
        const title = card.querySelector(".title")?.getBoundingClientRect();
        const value = card.querySelector(".value")?.getBoundingClientRect();
        if (!title || !value) throw new Error("title or value missing");
        return value.top - title.bottom;
      });

      expect(gap).toBeGreaterThanOrEqual(0);
    });
  }
});

test.describe("Karten-Spec AC-72: height with a warning in a fixed height", () => {
  for (const height of [120, 200]) {
    for (const { label, options } of LONG_WARNING_CASES) {
      test(`Karten-Spec AC-72: card with "${label}" is ${height} px high like without a warning`, async ({
        page,
      }) => {
        await mount(page, { ...options, width: 150, height });
        const withWarning = (await page.locator("room-temperature-card ha-card").boundingBox())
          ?.height;
        await mount(page, {
          ...options,
          warnAbove: undefined,
          warnBelow: undefined,
          width: 150,
          height,
        });
        const without = (await page.locator("room-temperature-card ha-card").boundingBox())?.height;

        expect(Math.abs((withWarning ?? 0) - height)).toBeLessThanOrEqual(1);
        expect(Math.abs((withWarning ?? 0) - (without ?? 0))).toBeLessThanOrEqual(1);
      });

      test(`Karten-Spec AC-72: keeps "${label}" vertically centered in ${height} px (AC-34)`, async ({
        page,
      }) => {
        await mount(page, { ...options, width: 150, height });

        const m = await measure(page);

        expect(Math.abs(m.gapTop - m.gapBottom)).toBeLessThanOrEqual(4);
        expect(m.gapTop).toBeGreaterThanOrEqual(0);
      });
    }
  }
});
