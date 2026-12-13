import { expect, test } from "@playwright/test";
import {
  assertCardFits,
  assertDarkerThan,
  assertFocusIndicator,
  assertNoContrastViolations,
  axeInclude,
  type CardLayout,
  calibrateViewportWidth,
  type FocusState,
  pressTabUntil,
  screenshotPath,
  shootWithoutOverlay,
  uniqueHostChains,
  waitUntilGone,
} from "../support/appearance";
import { rejectionMessage } from "./fixtures";
import { PACKAGE_DIR } from "./paths";

// Harness test for the helpers in e2e-ha/support/appearance.ts (ADR 0004, "Darstellung (AC-30 bis AC-34)").
// The browser functions of that module run in the page and are covered by the specs against the real
// instance; here only the pure decision logic is pinned down.
//
// Contract the tests pin down:
//   uniqueHostChains(chains)                 removes duplicate shadow-host chains; throws (message contains
//                                            "room-temperature-card") when there is no chain (no empty success)
//   assertNoContrastViolations(results, scope)  throws listing rule id and count of violating nodes; throws when no
//                                            node was checked (passes empty); the message names `scope`
//   assertDarkerThan(dark, light)            both css rgb strings; throws unless dark has lower relative luminance
//   pressTabUntil({ press, read, isTarget, max })  presses until isTarget(read()) holds; returns number of presses;
//                                            throws with a message containing the limit when it is never reached
//   assertFocusIndicator(state)              throws naming the failing aspect (focus-visible, clipped, side, contrast)
//   assertCardFits(layout, label)            throws naming the failing aspect and `label`
//   calibrateViewportWidth({ target, start, apply })   converges the viewport so the card is within +-10 % of target
//   screenshotPath(scheme)                   absolute path under ha-e2e-results/screenshots

const passNode = { target: ["x"] };

test("uniqueHostChains removes duplicate chains", () => {
  const chain = ["home-assistant", "hui-card", "room-temperature-card"];

  expect(
    uniqueHostChains([chain, [...chain], ["home-assistant", "room-temperature-card"]]),
  ).toEqual([chain, ["home-assistant", "room-temperature-card"]]);
});

test("uniqueHostChains throws when no card was found", async () => {
  const message = await rejectionMessage(Promise.resolve().then(() => uniqueHostChains([])));

  expect(message).toContain("room-temperature-card");
});

test("axeInclude builds a shadow-DOM selector from a chain of hosts", () => {
  expect(axeInclude(["home-assistant", "hui-card", "room-temperature-card"])).toEqual({
    fromShadowDom: ["home-assistant", "hui-card", "room-temperature-card"],
  });
});

test("axeInclude returns a plain selector for a card without a shadow host", () => {
  expect(axeInclude(["room-temperature-card"])).toBe("room-temperature-card");
});

test("axeInclude throws for an empty chain", () => {
  expect(() => axeInclude([])).toThrow();
});

test("assertNoContrastViolations accepts a result with checked nodes and no violations", () => {
  expect(() =>
    assertNoContrastViolations(
      { violations: [], incomplete: [], passes: [{ nodes: [passNode] }] },
      "light",
    ),
  ).not.toThrow();
});

test("assertNoContrastViolations names rule, node count and scope for a violation", () => {
  const results = {
    violations: [{ id: "color-contrast", nodes: [{ target: ["a"] }, { target: ["b"] }] }],
    incomplete: [],
    passes: [{ nodes: [passNode] }],
  };

  expect(() => assertNoContrastViolations(results, "dark theme")).toThrow(
    /dark theme.*color-contrast.*2/s,
  );
});

test("assertNoContrastViolations throws when no node was checked", () => {
  expect(() =>
    assertNoContrastViolations({ violations: [], incomplete: [], passes: [] }, "light"),
  ).toThrow(/no node|nothing|0 /i);
});

test("assertNoContrastViolations throws when the passing rules contain no nodes", () => {
  expect(() =>
    assertNoContrastViolations(
      { violations: [], incomplete: [], passes: [{ nodes: [] }] },
      "light",
    ),
  ).toThrow();
});

test("assertNoContrastViolations throws for a node axe could not decide, naming rule, target and scope", () => {
  const results = {
    violations: [],
    incomplete: [{ id: "color-contrast", nodes: [{ target: ["card-unavailable"] }] }],
    passes: [{ nodes: [passNode] }],
  };

  expect(() => assertNoContrastViolations(results, "light scheme")).toThrow(
    /light scheme.*color-contrast.*card-unavailable/s,
  );
});

test("assertNoContrastViolations ignores incomplete results of other rules", () => {
  const results = {
    violations: [],
    incomplete: [{ id: "aria-allowed-attr", nodes: [{ target: ["x"] }] }],
    passes: [{ nodes: [passNode] }],
  };

  expect(() => assertNoContrastViolations(results, "light")).not.toThrow();
});

test("assertDarkerThan accepts a darker first color", () => {
  expect(() => assertDarkerThan("rgb(28, 28, 28)", "rgb(255, 255, 255)")).not.toThrow();
});

test("assertDarkerThan throws for identical colors", () => {
  expect(() => assertDarkerThan("rgb(255, 255, 255)", "rgb(255, 255, 255)")).toThrow(
    /dunklen Modus/,
  );
});

test("assertDarkerThan throws when the first color is lighter", () => {
  expect(() => assertDarkerThan("rgb(255, 255, 255)", "rgb(28, 28, 28)")).toThrow();
});

test("assertDarkerThan throws for a transparent dark background instead of treating it as black", () => {
  expect(() => assertDarkerThan("rgba(0, 0, 0, 0)", "rgb(255, 255, 255)")).toThrow(
    /transparent|alpha|deckend/i,
  );
});

test("assertDarkerThan throws for a translucent light background", () => {
  expect(() => assertDarkerThan("rgb(28, 28, 28)", "rgba(255, 255, 255, 0.5)")).toThrow(
    /transparent|alpha|deckend/i,
  );
});

test("assertDarkerThan accepts fully opaque rgba colors", () => {
  expect(() => assertDarkerThan("rgba(28, 28, 28, 1)", "rgba(255, 255, 255, 1)")).not.toThrow();
});

test("assertDarkerThan throws when the luminance gap is too small to be a real theme change", () => {
  expect(() => assertDarkerThan("rgb(250, 250, 250)", "rgb(255, 255, 255)")).toThrow(
    /Abstand|gap|difference/i,
  );
});

test("pressTabUntil returns the number of presses until the target is focused", async () => {
  let pressed = 0;
  const labels = ["a", "b", "Bad, 21,0 °C"];

  const presses = await pressTabUntil({
    press: async () => {
      pressed += 1;
    },
    read: async () => labels[pressed - 1] ?? null,
    isTarget: (label) => label?.startsWith("Bad,") === true,
    max: 10,
  });

  expect(presses).toBe(3);
});

test("pressTabUntil checks the current focus before pressing", async () => {
  const presses = await pressTabUntil({
    press: async () => {
      throw new Error("must not press");
    },
    read: async () => "Bad, 21,0 °C",
    isTarget: (label) => label === "Bad, 21,0 °C",
    max: 10,
  });

  expect(presses).toBe(0);
});

test("pressTabUntil throws with the limit when the target is never focused", async () => {
  const message = await rejectionMessage(
    pressTabUntil({
      press: async () => undefined,
      read: async () => "other",
      isTarget: () => false,
      max: 5,
    }),
  );

  expect(message).toContain("5");
  expect(message).toContain("Tab");
});

test("pressTabUntil presses no more than the limit", async () => {
  let pressed = 0;

  await rejectionMessage(
    pressTabUntil({
      press: async () => {
        pressed += 1;
      },
      read: async () => null,
      isTarget: () => false,
      max: 4,
    }),
  );

  expect(pressed).toBe(4);
});

const ring: [number, number, number] = [33, 33, 33];
const background: [number, number, number] = [255, 255, 255];
const goodFocus: FocusState = {
  focusVisible: true,
  insideClip: true,
  edge: { left: ring, right: ring, top: ring, bottom: ring },
  ring,
  background,
};

test("assertFocusIndicator accepts a visible, unclipped indicator with contrast", () => {
  expect(() => assertFocusIndicator(goodFocus)).not.toThrow();
});

test("assertFocusIndicator throws when the card does not match :focus-visible", () => {
  expect(() => assertFocusIndicator({ ...goodFocus, focusVisible: false })).toThrow(
    /focus-visible/,
  );
});

test("assertFocusIndicator throws when an ancestor clips the card", () => {
  expect(() => assertFocusIndicator({ ...goodFocus, insideClip: false })).toThrow(/clip/i);
});

test("assertFocusIndicator names the side whose edge pixel is not the ring color", () => {
  const state = { ...goodFocus, edge: { ...goodFocus.edge, bottom: background } };

  expect(() => assertFocusIndicator(state)).toThrow(/bottom/);
});

test("assertFocusIndicator throws when the ring has less than 3:1 contrast to the background", () => {
  const faint: [number, number, number] = [240, 240, 240];
  const state = {
    ...goodFocus,
    ring: faint,
    edge: { left: faint, right: faint, top: faint, bottom: faint },
  };

  expect(() => assertFocusIndicator(state)).toThrow(/3:1|contrast/i);
});

const fitting: CardLayout = {
  hostOverflows: false,
  cardOverflows: false,
  valueOverflows: false,
  titleInside: true,
  valueInside: true,
  valueWidth: 80,
};

test("assertCardFits accepts a layout without overflow", () => {
  expect(() => assertCardFits(fitting, "150 px")).not.toThrow();
});

for (const key of ["hostOverflows", "cardOverflows", "valueOverflows"] as const) {
  test(`assertCardFits throws when ${key} is true and names the label`, () => {
    expect(() => assertCardFits({ ...fitting, [key]: true }, "150 px")).toThrow(
      new RegExp(`150 px.*${key}|${key}.*150 px`, "s"),
    );
  });
}

for (const key of ["titleInside", "valueInside"] as const) {
  test(`assertCardFits throws when ${key} is false`, () => {
    expect(() => assertCardFits({ ...fitting, [key]: false }, "600 px")).toThrow(new RegExp(key));
  });
}

test("assertCardFits throws when the value has no width", () => {
  expect(() => assertCardFits({ ...fitting, valueWidth: 0 }, "600 px")).toThrow(/value/i);
});

test("calibrateViewportWidth converges when the card is the viewport minus a constant gap", async () => {
  const gap = 300;

  const result = await calibrateViewportWidth({
    target: 150,
    start: 1000,
    apply: async (viewport) => viewport - gap,
  });

  expect(result.cardWidth).toBe(150);
  expect(result.viewport).toBe(450);
});

test("calibrateViewportWidth follows a gap that changes with the viewport", async () => {
  const gapFor = (viewport: number) => (viewport >= 870 ? 300 : 80);

  const result = await calibrateViewportWidth({
    target: 600,
    start: 1000,
    apply: async (viewport) => viewport - gapFor(viewport),
  });

  expect(Math.abs(result.cardWidth - 600)).toBeLessThanOrEqual(60);
});

test("calibrateViewportWidth accepts a card width within 10 percent of the target", async () => {
  const result = await calibrateViewportWidth({
    target: 600,
    start: 900,
    apply: async () => 650,
  });

  expect(result.cardWidth).toBe(650);
});

test("calibrateViewportWidth throws with target and last width when it cannot converge", async () => {
  const message = await rejectionMessage(
    calibrateViewportWidth({ target: 600, start: 900, apply: async () => 1000 }),
  );

  expect(message).toContain("600");
  expect(message).toContain("1000");
});

test("waitUntilGone returns once the overlay has disappeared", async () => {
  let reads = 0;

  await waitUntilGone({
    isVisible: async () => {
      reads += 1;
      return reads < 3;
    },
    what: "Overlay",
    timeoutMs: 1000,
    intervalMs: 1,
  });

  expect(reads).toBe(3);
});

test("waitUntilGone throws naming the overlay and the timeout when it stays visible", async () => {
  const message = await rejectionMessage(
    waitUntilGone({
      isVisible: async () => true,
      what: "Ladeoverlay",
      timeoutMs: 30,
      intervalMs: 5,
    }),
  );

  expect(message).toContain("Ladeoverlay");
  expect(message).toContain("30");
});

test("shootWithoutOverlay does not shoot while the overlay is visible", async () => {
  let visible = true;
  let shotWhileVisible = false;

  await shootWithoutOverlay({
    isVisible: async () => {
      setTimeout(() => {
        visible = false;
      }, 10);
      return visible;
    },
    shoot: async () => {
      shotWhileVisible = visible;
    },
    what: "Overlay",
    timeoutMs: 1000,
    intervalMs: 2,
  });

  expect(shotWhileVisible).toBe(false);
});

test("shootWithoutOverlay throws and never shoots when the overlay does not go away", async () => {
  let shots = 0;

  await rejectionMessage(
    shootWithoutOverlay({
      isVisible: async () => true,
      shoot: async () => {
        shots += 1;
      },
      what: "Overlay",
      timeoutMs: 20,
      intervalMs: 5,
    }),
  );

  expect(shots).toBe(0);
});

test("shootWithoutOverlay throws when the overlay reappears during the shot", async () => {
  let reads = 0;

  const message = await rejectionMessage(
    shootWithoutOverlay({
      isVisible: async () => {
        reads += 1;
        return reads > 1;
      },
      shoot: async () => "png",
      what: "Overlay",
      timeoutMs: 100,
      intervalMs: 5,
    }),
  );

  expect(message).toContain("Overlay");
});

test("screenshotPath for the light scheme points to karten-hell.png in the ignored results folder", () => {
  expect(screenshotPath("light")).toBe(`${PACKAGE_DIR}ha-e2e-results/screenshots/karten-hell.png`);
});

test("screenshotPath for the dark scheme points to karten-dunkel.png in the ignored results folder", () => {
  expect(screenshotPath("dark")).toBe(`${PACKAGE_DIR}ha-e2e-results/screenshots/karten-dunkel.png`);
});
