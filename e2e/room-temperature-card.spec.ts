import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { contrastRatio, parseRgb, type Rgb } from "../test-support/color";

// Browser-Tests fuer AC-24, AC-30 und AC-31 (ADR 0003, Entscheidung 5A).
// Die gebaute Karte (dist/room-temperature-card.js) laeuft auf e2e/fixture.html ohne Home Assistant.
// Annahme 1: <ha-card> wird in der Fixture durch ein schlichtes Custom Element ersetzt.
// Annahme 2: Die Theme-Werte in e2e/fixture.html sind angenommene HA-Default-Theme-Werte, nicht
// gegen eine konkrete HA-Version oder Datei geprueft. Kontrast- und axe-Ergebnisse gelten nur
// fuer diese Annahme.

const ORIGIN = "https://fixture.test";
const FIXTURE_PATH = new URL("./fixture.html", import.meta.url).pathname;
const MODULE_PATH = new URL("../dist/room-temperature-card.js", import.meta.url).pathname;

type Theme = "light" | "dark";

const THEMES: Theme[] = ["light", "dark"];
const ENTITY = "sensor.wohnzimmer_temperatur";
const LONG_NAME =
  "Wohnzimmer mit Essbereich und Kochinsel im Erdgeschoss des Gartenhauses am Seeufer";
// Long enough to exceed the title width even at 600 px (LONG_NAME alone fits there).
const VERY_LONG_NAME = `${LONG_NAME} sowie Wintergarten, Bibliothek und Musikzimmer im Obergeschoss`;

function hassWith(state: string, friendlyName = "Wohnzimmer") {
  return {
    language: "de",
    locale: { language: "de", number_format: "language" },
    states: {
      [ENTITY]: {
        entity_id: ENTITY,
        state,
        attributes: { friendly_name: friendlyName, unit_of_measurement: "°C" },
      },
    },
  };
}

interface MountOptions {
  theme?: Theme;
  width?: number;
  state?: string;
  name?: string;
  tapAction?: { action: string };
  vars?: Record<string, string>;
  clip?: boolean;
}

async function mount(page: Page, options: MountOptions = {}): Promise<void> {
  const { theme = "light", width = 320, state = "21.5", name, tapAction, vars, clip } = options;
  await page.evaluate(
    (args) => (window as unknown as { mountCard: (a: unknown) => Promise<void> }).mountCard(args),
    {
      theme,
      width,
      vars,
      clip,
      hass: hassWith(state),
      config: {
        type: "custom:room-temperature-card",
        entity: ENTITY,
        ...(name ? { name } : {}),
        ...(tapAction ? { tap_action: tapAction } : {}),
      },
    },
  );
}

async function readCardRing(page: Page) {
  return page.locator("room-temperature-card ha-card").evaluate((el) => {
    const style = getComputedStyle(el);
    // Resolve the theme variable to a computed rgb color via a probe element.
    const probe = document.createElement("span");
    probe.style.color = "var(--primary-text-color)";
    el.parentNode?.appendChild(probe);
    const textColor = getComputedStyle(probe).color;
    probe.remove();
    return {
      boxShadow: style.boxShadow,
      textColor,
      background: style.backgroundColor,
    };
  });
}

// Computed box-shadow looks like "rgb(33, 33, 33) 0px 0px 0px 4px inset".
function parseInsetShadow(value: string): { rgb: Rgb; spread: number } | null {
  const match = value.match(
    /(rgba?\([^)]*\))\s+(-?[\d.]+)px\s+(-?[\d.]+)px\s+(-?[\d.]+)px\s+(-?[\d.]+)px\s+inset|inset\s+(rgba?\([^)]*\))\s+(-?[\d.]+)px\s+(-?[\d.]+)px\s+(-?[\d.]+)px\s+(-?[\d.]+)px/,
  );
  if (!match) return null;
  const color = match[1] ?? match[6];
  const spread = match[5] ?? match[10];
  if (color === undefined || spread === undefined) {
    throw new Error(`Inset shadow matched without color or spread: ${value}`);
  }
  return { rgb: parseRgb(color), spread: Number(spread) };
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

test.describe("AC-24: keyboard focus", () => {
  test("AC-24: shows a visible focus ring on the card after tabbing to it", async ({ page }) => {
    await mount(page, { theme: "light" });

    await page.keyboard.press("Tab");

    const ring = await page.locator("room-temperature-card ha-card").evaluate((el) => {
      const style = getComputedStyle(el);
      // Resolve the theme variable to a computed rgb color via a probe element.
      const probe = document.createElement("span");
      probe.style.color = "var(--primary-color)";
      el.parentNode?.appendChild(probe);
      const primaryColor = getComputedStyle(probe).color;
      probe.remove();
      return {
        focusVisible: el.matches(":focus-visible"),
        style: style.outlineStyle,
        width: Number.parseFloat(style.outlineWidth),
        color: style.outlineColor,
        primaryColor,
      };
    });
    expect(ring.focusVisible).toBe(true);
    expect(ring.style).toBe("solid");
    expect(ring.width).toBeGreaterThanOrEqual(2);
    expect(ring.primaryColor).toMatch(/^rgb\(/);
    expect(ring.color).toBe(ring.primaryColor);
  });

  test("AC-24: outline stays inside an overflow-hidden container that is as wide as the card", async ({
    page,
  }) => {
    await mount(page, { theme: "light", clip: true });
    await page.keyboard.press("Tab");

    const geometry = await page.locator("room-temperature-card ha-card").evaluate((el) => {
      const container = document.getElementById("host");
      if (!container) return null;
      const style = getComputedStyle(el);
      // The outline is painted from (offset) to (offset + width) beyond the border box.
      const outward = Math.max(
        0,
        Number.parseFloat(style.outlineOffset) + Number.parseFloat(style.outlineWidth),
      );
      const card = el.getBoundingClientRect();
      const box = container.getBoundingClientRect();
      return {
        containerClips: getComputedStyle(container).overflow === "hidden",
        outlineVisible: style.outlineStyle === "solid" && Number.parseFloat(style.outlineWidth) > 0,
        left: card.left - outward - box.left,
        top: card.top - outward - box.top,
        right: box.right - (card.right + outward),
        bottom: box.bottom - (card.bottom + outward),
      };
    });

    expect(geometry).toMatchObject({ containerClips: true, outlineVisible: true });
    expect(geometry?.left).toBeGreaterThanOrEqual(0);
    expect(geometry?.top).toBeGreaterThanOrEqual(0);
    expect(geometry?.right).toBeGreaterThanOrEqual(0);
    expect(geometry?.bottom).toBeGreaterThanOrEqual(0);
  });

  for (const theme of THEMES) {
    test(`AC-24: focus ring is painted on the card edge pixels inside an overflow-hidden container in the ${theme} theme`, async ({
      page,
    }) => {
      await mount(page, { theme, clip: true });
      await page.keyboard.press("Tab");

      const { textColor, background } = await readCardRing(page);
      const box = await page.locator("room-temperature-card ha-card").boundingBox();
      if (!box) throw new Error("Card has no bounding box");
      const x = Math.round(box.x);
      const y = Math.round(box.y);
      const width = Math.round(box.width);
      const height = Math.round(box.height);
      const png = await page.screenshot({ clip: { x, y, width, height } });

      // Probe the middle of each side, 2 px inside the border box (within the 4 px ring),
      // and the card center as a reference for the plain card background.
      const probes = {
        left: [2, Math.floor(height / 2)],
        right: [width - 3, Math.floor(height / 2)],
        top: [Math.floor(width / 2), 2],
        bottom: [Math.floor(width / 2), height - 3],
        center: [Math.floor(width / 2), Math.floor(height / 2)],
      };
      const pixels = await page.evaluate(
        async ({ base64, points }) => {
          const image = new Image();
          image.src = `data:image/png;base64,${base64}`;
          await image.decode();
          const canvas = document.createElement("canvas");
          canvas.width = image.width;
          canvas.height = image.height;
          const context = canvas.getContext("2d");
          if (!context) throw new Error("No 2d context");
          context.drawImage(image, 0, 0);
          const read = ([px, py]: number[]) => {
            const [r, g, b] = context.getImageData(px ?? 0, py ?? 0, 1, 1).data;
            return [r, g, b];
          };
          return {
            left: read(points.left ?? []),
            right: read(points.right ?? []),
            top: read(points.top ?? []),
            bottom: read(points.bottom ?? []),
            center: read(points.center ?? []),
          };
        },
        { base64: png.toString("base64"), points: probes },
      );

      const ringColor = parseRgb(textColor);
      expect(pixels.left).toEqual(ringColor);
      expect(pixels.right).toEqual(ringColor);
      expect(pixels.top).toEqual(ringColor);
      expect(pixels.bottom).toEqual(ringColor);
      expect(pixels.center).toEqual(parseRgb(background));
    });
  }

  for (const width of [150, 320, 600]) {
    test(`AC-24: touch target is at least 44 px in both directions at ${width} px width`, async ({
      page,
    }) => {
      await mount(page, { width });

      const box = await page.locator("room-temperature-card ha-card").boundingBox();

      expect(box?.height).toBeGreaterThanOrEqual(44);
      expect(box?.width).toBeGreaterThanOrEqual(44);
    });
  }

  test("AC-24: exposes room name and temperature as accessible name of the button", async ({
    page,
  }) => {
    await mount(page, {});

    const button = page.getByRole("button", { name: /^Wohnzimmer, 21,5\s?°C$/ });

    await expect(button).toHaveCount(1);
  });
});

test.describe("AC-30: theme variables and contrast", () => {
  test("AC-30: takes title, value and unit colors from theme variables", async ({ page }) => {
    await mount(page, {
      vars: {
        "--primary-text-color": "rgb(1, 2, 3)",
        "--secondary-text-color": "rgb(4, 5, 6)",
        "--card-background-color": "rgb(7, 8, 9)",
      },
    });

    const colors = await page.locator("room-temperature-card").evaluate((host) => {
      const color = (selector: string) => {
        const el = host.shadowRoot?.querySelector(selector);
        return el ? getComputedStyle(el).color : null;
      };
      return {
        title: color(".title"),
        value: color(".value"),
        unit: color(".unit"),
      };
    });

    expect(colors).toEqual({
      title: "rgb(4, 5, 6)",
      value: "rgb(1, 2, 3)",
      unit: "rgb(4, 5, 6)",
    });
  });

  for (const [label, state] of [
    ["an unavailable entity", "unavailable"],
    ["an invalid value", "abc"],
  ] as const) {
    test(`AC-30: takes the status text color from --secondary-text-color with ${label}`, async ({
      page,
    }) => {
      await mount(page, {
        state,
        vars: {
          "--primary-text-color": "rgb(1, 2, 3)",
          "--secondary-text-color": "rgb(4, 5, 6)",
        },
      });

      const color = await page
        .locator("room-temperature-card .unavailable")
        .evaluate((el) => getComputedStyle(el).color);

      expect(color).toBe("rgb(4, 5, 6)");
    });
  }

  // Plausibility check of the fixture only: the <ha-card> stand-in is not the card's own code.
  test("AC-30 (fixture plausibility): ha-card stand-in takes its background from --card-background-color", async ({
    page,
  }) => {
    await mount(page, { vars: { "--card-background-color": "rgb(7, 8, 9)" } });

    const { background } = await readCardRing(page);

    expect(background).toBe("rgb(7, 8, 9)");
  });

  test("AC-30: follows a changed primary color for the focus ring", async ({ page }) => {
    await mount(page, { vars: { "--primary-color": "rgb(200, 10, 20)" } });
    await page.keyboard.press("Tab");

    const color = await page
      .locator("room-temperature-card ha-card")
      .evaluate((el) => getComputedStyle(el).outlineColor);

    expect(color).toBe("rgb(200, 10, 20)");
  });

  for (const theme of THEMES) {
    test(`AC-30: has no inset shadow without focus in the ${theme} theme`, async ({ page }) => {
      await mount(page, { theme });

      const { boxShadow } = await readCardRing(page);

      expect(boxShadow).not.toContain("inset");
    });

    test(`AC-30: draws a 4 px inset ring in the primary text color when focused in the ${theme} theme`, async ({
      page,
    }) => {
      await mount(page, { theme });
      await page.keyboard.press("Tab");

      const { boxShadow, textColor } = await readCardRing(page);
      const ring = parseInsetShadow(boxShadow);

      expect(ring).not.toBeNull();
      expect(ring?.spread).toBe(4);
      expect(ring?.rgb).toEqual(parseRgb(textColor));
    });

    test(`AC-30: inset focus ring follows a changed primary text color in the ${theme} theme`, async ({
      page,
    }) => {
      await mount(page, { theme, vars: { "--primary-text-color": "rgb(10, 120, 30)" } });
      await page.keyboard.press("Tab");

      const { boxShadow } = await readCardRing(page);

      expect(parseInsetShadow(boxShadow)?.rgb).toEqual([10, 120, 30]);
    });

    test(`AC-30: inset focus ring reaches 3:1 contrast against the card background in the ${theme} theme`, async ({
      page,
    }) => {
      await mount(page, { theme });
      await page.keyboard.press("Tab");

      const { boxShadow, background } = await readCardRing(page);
      const ring = parseInsetShadow(boxShadow);

      expect(ring).not.toBeNull();
      expect(contrastRatio(ring?.rgb ?? [0, 0, 0], parseRgb(background))).toBeGreaterThanOrEqual(3);
    });
  }

  const states: Array<[string, string]> = [
    ["a valid value", "21.5"],
    ["an unavailable entity", "unavailable"],
    ["an invalid value", "abc"],
  ];

  for (const theme of THEMES) {
    for (const [label, state] of states) {
      test(`AC-30: reaches WCAG 2.1 AA text contrast with ${label} in the ${theme} theme`, async ({
        page,
      }) => {
        await mount(page, { theme, state });

        const results = await new AxeBuilder({ page })
          .include("room-temperature-card")
          .withRules(["color-contrast"])
          .analyze();

        expect(results.violations).toEqual([]);
        expect(results.passes.flatMap((rule) => rule.nodes).length).toBeGreaterThan(0);
      });
    }
  }
});

test.describe("AC-31: card widths from 150 to 600 px", () => {
  for (const width of [150, 320, 600]) {
    test(`AC-31: shows title and value completely without overflow at ${width} px`, async ({
      page,
    }) => {
      await mount(page, { width });

      const layout = await page.locator("room-temperature-card").evaluate((host) => {
        const root = host.shadowRoot;
        const card = root?.querySelector("ha-card");
        const title = root?.querySelector<HTMLElement>(".title");
        const value = root?.querySelector<HTMLElement>(".value");
        if (!card || !title || !value) return null;
        const c = card.getBoundingClientRect();
        const t = title.getBoundingClientRect();
        const v = value.getBoundingClientRect();
        return {
          hostOverflows: host.scrollWidth > host.clientWidth,
          cardOverflows: card.scrollWidth > card.clientWidth,
          valueOverflows: value.scrollWidth > value.clientWidth,
          titleInside: t.left >= c.left && t.right <= c.right,
          valueInside: v.left >= c.left && v.right <= c.right,
          valueWidth: v.width,
          valueFontSize: Number.parseFloat(getComputedStyle(value).fontSize),
          titleFontSize: Number.parseFloat(getComputedStyle(title).fontSize),
          pageOverflows:
            document.documentElement.scrollWidth > document.documentElement.clientWidth,
        };
      });

      expect(layout).not.toBeNull();
      expect(layout).toMatchObject({
        hostOverflows: false,
        cardOverflows: false,
        valueOverflows: false,
        titleInside: true,
        valueInside: true,
        pageOverflows: false,
      });
      expect(layout?.valueWidth).toBeGreaterThan(0);
      expect(layout?.titleFontSize).toBeGreaterThanOrEqual(12);
      expect(layout?.valueFontSize).toBeGreaterThanOrEqual(24);
    });
  }

  test("AC-31: keeps a wide negative value with unit fully visible at 150 px", async ({ page }) => {
    await mount(page, { width: 150, state: "-123.4" });

    const fits = await page.locator("room-temperature-card .value").evaluate((value) => {
      const card = value.closest("ha-card");
      if (!card) return false;
      return (
        value.scrollWidth <= value.clientWidth &&
        value.getBoundingClientRect().right <= card.getBoundingClientRect().right
      );
    });

    expect(fits).toBe(true);
  });

  for (const width of [150, 320, 600]) {
    test(`AC-31: truncates a long room name to a single line with ellipsis at ${width} px`, async ({
      page,
    }) => {
      await mount(page, { width, name: VERY_LONG_NAME });

      const title = await page.locator("room-temperature-card .title").evaluate((el) => {
        const style = getComputedStyle(el);
        return {
          lineCount: Math.round(
            el.getBoundingClientRect().height / Number.parseFloat(style.lineHeight),
          ),
          textOverflow: style.textOverflow,
          whiteSpace: style.whiteSpace,
          overflow: style.overflow,
          // Proves that text is really cut off: content is wider than the visible box.
          contentExceedsBox: el.scrollWidth > el.clientWidth,
        };
      });

      expect(title).toEqual({
        lineCount: 1,
        textOverflow: "ellipsis",
        whiteSpace: "nowrap",
        overflow: "hidden",
        contentExceedsBox: true,
      });
    });
  }

  test("AC-31: keeps the full room name in the aria-label when the title is truncated", async ({
    page,
  }) => {
    await mount(page, { width: 150, name: LONG_NAME });

    const truncated = await page
      .locator("room-temperature-card .title")
      .evaluate((el) => el.scrollWidth > el.clientWidth);
    const label = await page.locator("room-temperature-card ha-card").getAttribute("aria-label");

    expect(truncated).toBe(true);
    expect(label).toContain(LONG_NAME);
  });

  test("AC-31: keeps the value fully visible next to a long room name at 150 px", async ({
    page,
  }) => {
    await mount(page, { width: 150, name: LONG_NAME });

    const visible = await page.locator("room-temperature-card").evaluate((host) => {
      const card = host.shadowRoot?.querySelector("ha-card");
      const value = host.shadowRoot?.querySelector<HTMLElement>(".value");
      if (!card || !value) return false;
      const c = card.getBoundingClientRect();
      const v = value.getBoundingClientRect();
      return value.scrollWidth <= value.clientWidth && v.left >= c.left && v.right <= c.right;
    });

    expect(visible).toBe(true);
  });
});
