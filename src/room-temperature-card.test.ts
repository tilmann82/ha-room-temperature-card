import { afterEach, describe, expect, it, vi } from "vitest";
import "./index";
import { RoomTemperatureCard } from "./room-temperature-card";
import type { Hass, HassEntity, HassLocale } from "./types";

const PLACEHOLDER_DESCRIPTION = "Beschreibung der Karte";
const ENTITY_ID = "sensor.wohnzimmer_temperatur";
const DE: HassLocale = { language: "de", number_format: "language" };

const entry = () => window.customCards?.find((c) => c.type === "room-temperature-card");

const makeHass = (entity?: Partial<HassEntity>): Hass => ({
  locale: DE,
  states: entity
    ? {
        [ENTITY_ID]: {
          entity_id: ENTITY_ID,
          state: "21",
          attributes: { friendly_name: "Wohnzimmer", unit_of_measurement: "°C" },
          ...entity,
        },
      }
    : {},
});

const mountCard = async (hass?: Hass, config: Record<string, unknown> = {}) => {
  const card = document.createElement("room-temperature-card") as RoomTemperatureCard;
  card.setConfig({ type: "custom:room-temperature-card", entity: ENTITY_ID, ...config });
  if (hass) {
    card.hass = hass;
  }
  document.body.appendChild(card);
  await card.updateComplete;
  return card;
};

const text = (card: RoomTemperatureCard, selector: string): string =>
  card.shadowRoot?.querySelector(selector)?.textContent?.replace(/\s+/g, " ").trim() ?? "";

const shownText = (card: RoomTemperatureCard): string =>
  card.shadowRoot?.textContent?.replace(/\s+/g, " ").trim() ?? "";

afterEach(() => {
  document.body.replaceChildren();
});

describe("room-temperature-card registration", () => {
  it("AC-25: lists the card in window.customCards with its element type", () => {
    expect(entry()).toBeDefined();
  });

  it("AC-25: defines the custom element so the picker preview can render it", () => {
    expect(customElements.get("room-temperature-card")).toBeDefined();
  });

  // ADR 0006 / Karten-Spec AC-49 replaces name and description of AC-25 (v1.1.0, humidity).
  it("AC-25: shows a German card name in the picker", () => {
    expect(entry()?.name).toContain("Raumklima");
  });

  it("Karten-Spec AC-49: description names temperature and humidity", () => {
    const description = entry()?.description ?? "";
    expect(description).toContain("Temperatur");
    expect(description).toContain("Luftfeuchtigkeit");
  });

  it("AC-25: shows a real description in the picker instead of the template placeholder", () => {
    const description = entry()?.description ?? "";
    expect(description.trim()).not.toBe("");
    expect(description).not.toBe(PLACEHOLDER_DESCRIPTION);
  });

  it("AC-25: enables the live preview in the picker", () => {
    expect(entry()?.preview).toBe(true);
  });

  // ADR 0006 / Karten-Spec AC-49: exact new description and name.
  it("AC-25: describes the card in German", () => {
    expect(entry()?.description).toBe(
      "Zeigt die Temperatur oder Luftfeuchtigkeit eines Raums mit Home Assistant an.",
    );
  });

  it("AC-25: names the card in German", () => {
    expect(entry()?.name).toBe("Raumklima-Karte");
  });

  it("Karten-Spec AC-52: keeps the registered card type room-temperature-card", () => {
    expect(entry()?.type).toBe("room-temperature-card");
    expect(customElements.get("room-temperature-card")).toBeDefined();
  });
});

describe("room-temperature-card stub config", () => {
  const CardClass = customElements.get("room-temperature-card") as unknown as {
    getStubConfig: (hass?: Hass) => unknown;
  };

  const sensor = (entity_id: string, device_class?: string): HassEntity => ({
    entity_id,
    state: "20",
    attributes: device_class === undefined ? {} : { device_class },
  });

  const hassOf = (...entities: HassEntity[]): Hass => ({
    locale: DE,
    states: Object.fromEntries(entities.map((e) => [e.entity_id, e])),
  });

  const entityOfStub = (hass?: Hass): unknown =>
    (CardClass.getStubConfig(hass) as { entity?: unknown }).entity;

  const acceptedBySetConfig = (stub: unknown): boolean => {
    const card = document.createElement("room-temperature-card") as RoomTemperatureCard;
    try {
      card.setConfig(stub);
    } catch {
      return false;
    }
    return true;
  };

  it("AC-26: uses an existing temperature sensor from hass", () => {
    const hass = hassOf(sensor("sensor.wohnzimmer", "temperature"));

    expect(entityOfStub(hass)).toBe("sensor.wohnzimmer");
  });

  it("AC-26: ignores sensors that are not temperature sensors", () => {
    const hass = hassOf(
      sensor("sensor.luftfeuchte", "humidity"),
      sensor("sensor.bad", "temperature"),
    );

    expect(entityOfStub(hass)).toBe("sensor.bad");
  });

  it("AC-26: picks the first temperature sensor when several exist", () => {
    const hass = hassOf(
      sensor("sensor.kueche", "temperature"),
      sensor("sensor.bad", "temperature"),
    );

    expect(entityOfStub(hass)).toBe("sensor.kueche");
  });

  // Angepasst (ADR 0006, Karten-Spec AC-51 erweitert AC-26): Ohne Temperatursensor wird ein
  // Feuchtesensor vorgeschlagen; der Platzhalter gilt nur noch ohne beide (nächster Test).
  it("Karten-Spec AC-51: uses a humidity sensor when there is no temperature sensor", () => {
    const hass = hassOf(sensor("sensor.luftfeuchte", "humidity"));

    expect(entityOfStub(hass)).toBe("sensor.luftfeuchte");
  });

  it("Karten-Spec AC-51: prefers the temperature sensor over a humidity sensor", () => {
    const hass = hassOf(
      sensor("sensor.luftfeuchte", "humidity"),
      sensor("sensor.bad", "temperature"),
    );

    expect(entityOfStub(hass)).toBe("sensor.bad");
  });

  it("Karten-Spec AC-51: falls back to the placeholder sensor.temperatur with only other device classes", () => {
    const hass = hassOf(sensor("sensor.druck", "pressure"));

    expect(entityOfStub(hass)).toBe("sensor.temperatur");
  });

  it("AC-26: falls back to the placeholder when hass has no states", () => {
    expect(entityOfStub({ locale: DE, states: {} })).toBe("sensor.temperatur");
  });

  it("AC-26: falls back to the placeholder when hass is missing", () => {
    expect(entityOfStub(undefined)).toBe("sensor.temperatur");
  });

  it("AC-26: produces a config that passes the card's own validation with a sensor", () => {
    const hass = hassOf(sensor("sensor.wohnzimmer", "temperature"));

    expect(acceptedBySetConfig(CardClass.getStubConfig(hass))).toBe(true);
  });

  it("AC-26: produces a config that passes the card's own validation as placeholder", () => {
    expect(acceptedBySetConfig(CardClass.getStubConfig(undefined))).toBe(true);
  });
});

describe("room-temperature-card rendering: valid value", () => {
  it("AC-1: shows the friendly name as title", async () => {
    const card = await mountCard(makeHass({ state: "21.46" }));

    expect(text(card, ".title")).toBe("Wohnzimmer");
  });

  it("AC-1: shows the state rounded to one decimal with a decimal comma as value", async () => {
    const card = await mountCard(makeHass({ state: "21.46" }));

    expect(text(card, ".value")).toMatch(/^21,5/);
  });

  it("AC-1: shows the unit in its own element", async () => {
    const card = await mountCard(makeHass({ state: "21.46" }));

    expect(text(card, ".unit")).toBe("°C");
  });

  it("AC-1: does not show the raw state", async () => {
    const card = await mountCard(makeHass({ state: "21.46" }));

    expect(shownText(card)).not.toContain("21.46");
  });

  it("AC-2: shows the configured name as title instead of the friendly name", async () => {
    const card = await mountCard(makeHass({ state: "21.46" }), { name: "Bad" });

    expect(text(card, ".title")).toBe("Bad");
  });

  it("AC-4: shows an integer state with one decimal place", async () => {
    const card = await mountCard(makeHass({ state: "21" }));

    expect(text(card, ".value")).toMatch(/^21,0/);
  });

  it("AC-7: renders no unit element when the entity has no unit", async () => {
    const card = await mountCard(
      makeHass({ state: "21", attributes: { friendly_name: "Wohnzimmer" } }),
    );

    expect(card.shadowRoot?.querySelector(".unit")).toBeNull();
  });

  it("AC-7: shows only title and value without placeholder text when the entity has no unit", async () => {
    const card = await mountCard(
      makeHass({ state: "21", attributes: { friendly_name: "Wohnzimmer" } }),
    );

    expect(shownText(card)).toBe("Wohnzimmer 21,0");
  });
});

describe("room-temperature-card rendering: unavailable states", () => {
  it("AC-9: shows title and nicht verfügbar instead of a value for the state unavailable", async () => {
    const card = await mountCard(makeHass({ state: "unavailable" }));

    expect(shownText(card)).toBe("Wohnzimmer nicht verfügbar");
  });

  it("AC-9: shows no unit for the state unavailable", async () => {
    const card = await mountCard(makeHass({ state: "unavailable" }));

    expect(shownText(card)).not.toContain("°C");
  });

  it("AC-10: shows exactly the same text for unknown as for unavailable", async () => {
    const unavailable = await mountCard(makeHass({ state: "unavailable" }));
    const unknown = await mountCard(makeHass({ state: "unknown" }));

    expect(shownText(unknown)).toBe(shownText(unavailable));
  });

  it("AC-10: does not show the raw state unknown", async () => {
    const card = await mountCard(makeHass({ state: "unknown" }));

    expect(shownText(card)).not.toContain("unknown");
  });

  it("AC-11: shows the entity id as title and nicht verfügbar when the entity is missing", async () => {
    const card = await mountCard(makeHass());

    expect(shownText(card)).toBe(`${ENTITY_ID} nicht verfügbar`);
  });
});

describe("room-temperature-card rendering: status announcement", () => {
  it("AC-13: exposes nicht verfügbar as role status for the state unavailable", async () => {
    const card = await mountCard(makeHass({ state: "unavailable" }));

    expect(text(card, '[role="status"]')).toBe("nicht verfügbar");
  });

  it("AC-13: exposes nicht verfügbar as role status for the state unknown", async () => {
    const card = await mountCard(makeHass({ state: "unknown" }));

    expect(text(card, '[role="status"]')).toBe("nicht verfügbar");
  });

  it("AC-13: exposes nicht verfügbar as role status when the entity is missing", async () => {
    const card = await mountCard(makeHass());

    expect(text(card, '[role="status"]')).toBe("nicht verfügbar");
  });

  it("AC-13: exposes ungültiger Wert as role status for a non-numeric state", async () => {
    const card = await mountCard(makeHass({ state: "abc" }));

    expect(text(card, '[role="status"]')).toBe("ungültiger Wert");
  });

  it("AC-12: shows ungültiger Wert instead of the raw non-numeric state", async () => {
    const card = await mountCard(makeHass({ state: "abc" }));

    expect(shownText(card)).toBe("Wohnzimmer ungültiger Wert");
  });

  it("AC-13: has no role status while a valid value is shown", async () => {
    const card = await mountCard(makeHass({ state: "21.46" }));

    expect(card.shadowRoot?.querySelector('[role="status"]')).toBeNull();
  });
});

const OTHER_ID = "sensor.kueche_temperatur";

const makeEntity = (entityId: string, state: string, name: string): HassEntity => ({
  entity_id: entityId,
  state,
  attributes: { friendly_name: name, unit_of_measurement: "°C" },
});

// Builds the next hass snapshot like HA does: a new hass object, unchanged entities keep their
// state object reference, changed entities get a new one.
const nextHass = (
  previous: Hass,
  changes: Record<string, HassEntity>,
  locale?: HassLocale,
): Hass => ({
  ...previous,
  locale: locale ?? previous.locale,
  states: { ...previous.states, ...changes },
});

const withTwoEntities = (): Hass => ({
  locale: DE,
  states: {
    [ENTITY_ID]: makeEntity(ENTITY_ID, "21", "Wohnzimmer"),
    [OTHER_ID]: makeEntity(OTHER_ID, "19", "Küche"),
  },
});

// Counts renders through the public update cycle (render is the only observable hook for
// "did not re-render"; DOM output alone cannot distinguish a skipped from an identical render).
const countRenders = (card: RoomTemperatureCard) => {
  const spy = vi.spyOn(card as unknown as { render: () => unknown }, "render");
  return () => spy.mock.calls.length;
};

describe("room-temperature-card live update", () => {
  it("AC-8: shows the new value when the entity state changes without remounting", async () => {
    const hass = withTwoEntities();
    const card = await mountCard(hass);

    card.hass = nextHass(hass, { [ENTITY_ID]: makeEntity(ENTITY_ID, "23.04", "Wohnzimmer") });
    await card.updateComplete;

    expect(text(card, ".value")).toMatch(/^23,0/);
  });

  it("AC-8: replaces the old value instead of showing both", async () => {
    const hass = withTwoEntities();
    const card = await mountCard(hass);

    card.hass = nextHass(hass, { [ENTITY_ID]: makeEntity(ENTITY_ID, "23.04", "Wohnzimmer") });
    await card.updateComplete;

    expect(shownText(card)).not.toContain("21,0");
  });

  it("AC-8: switches to nicht verfügbar when the entity becomes unavailable", async () => {
    const hass = withTwoEntities();
    const card = await mountCard(hass);

    card.hass = nextHass(hass, { [ENTITY_ID]: makeEntity(ENTITY_ID, "unavailable", "Wohnzimmer") });
    await card.updateComplete;

    expect(shownText(card)).toBe("Wohnzimmer nicht verfügbar");
  });

  it("AC-8: shows the value once hass arrives after the card was mounted without data", async () => {
    const card = await mountCard(undefined);

    card.hass = withTwoEntities();
    await card.updateComplete;

    expect(text(card, ".value")).toMatch(/^21,0/);
  });

  it("AC-8: shows the value when the entity appears in hass after it was missing", async () => {
    const card = await mountCard({ locale: DE, states: {} });

    card.hass = withTwoEntities();
    await card.updateComplete;

    expect(text(card, ".value")).toMatch(/^21,0/);
  });

  it("AC-8: shows the new title when the friendly name of the entity changes", async () => {
    const hass = withTwoEntities();
    const card = await mountCard(hass);

    card.hass = nextHass(hass, { [ENTITY_ID]: makeEntity(ENTITY_ID, "21", "Esszimmer") });
    await card.updateComplete;

    expect(text(card, ".title")).toBe("Esszimmer");
  });
});

describe("room-temperature-card selective rendering", () => {
  it("NFR performance: does not re-render when only another entity changes", async () => {
    const hass = withTwoEntities();
    const card = await mountCard(hass);
    const renders = countRenders(card);

    card.hass = nextHass(hass, { [OTHER_ID]: makeEntity(OTHER_ID, "25", "Küche") });
    await card.updateComplete;

    expect(renders()).toBe(0);
  });

  it("NFR performance: does not re-render for many consecutive changes of other entities", async () => {
    let hass = withTwoEntities();
    const card = await mountCard(hass);
    const renders = countRenders(card);

    for (const value of ["20", "21", "22"]) {
      hass = nextHass(hass, { [OTHER_ID]: makeEntity(OTHER_ID, value, "Küche") });
      card.hass = hass;
      await card.updateComplete;
    }

    expect(renders()).toBe(0);
  });

  it("NFR performance: does not re-render when hass is replaced by an equal snapshot", async () => {
    const hass = withTwoEntities();
    const card = await mountCard(hass);
    const renders = countRenders(card);

    card.hass = nextHass(hass, {});
    await card.updateComplete;

    expect(renders()).toBe(0);
  });

  it("NFR performance: keeps showing the current value after skipped updates", async () => {
    const hass = withTwoEntities();
    const card = await mountCard(hass);

    card.hass = nextHass(hass, { [OTHER_ID]: makeEntity(OTHER_ID, "25", "Küche") });
    await card.updateComplete;

    expect(text(card, ".value")).toMatch(/^21,0/);
  });

  it("NFR performance: re-renders exactly once when the own entity changes", async () => {
    const hass = withTwoEntities();
    const card = await mountCard(hass);
    const renders = countRenders(card);

    card.hass = nextHass(hass, { [ENTITY_ID]: makeEntity(ENTITY_ID, "22", "Wohnzimmer") });
    await card.updateComplete;

    expect(renders()).toBe(1);
  });

  it("NFR performance: re-renders when the own entity and another entity change together", async () => {
    const hass = withTwoEntities();
    const card = await mountCard(hass);

    card.hass = nextHass(hass, {
      [ENTITY_ID]: makeEntity(ENTITY_ID, "22.5", "Wohnzimmer"),
      [OTHER_ID]: makeEntity(OTHER_ID, "25", "Küche"),
    });
    await card.updateComplete;

    expect(text(card, ".value")).toMatch(/^22,5/);
  });

  it("NFR performance: re-renders when the configuration changes", async () => {
    const hass = withTwoEntities();
    const card = await mountCard(hass);

    card.setConfig({ type: "custom:room-temperature-card", entity: ENTITY_ID, name: "Bad" });
    await card.updateComplete;

    expect(text(card, ".title")).toBe("Bad");
  });

  it("NFR performance: re-renders when the configuration points to another entity", async () => {
    const hass = withTwoEntities();
    const card = await mountCard(hass);

    card.setConfig({ type: "custom:room-temperature-card", entity: OTHER_ID });
    await card.updateComplete;

    expect(`${text(card, ".title")} ${text(card, ".value")}`).toMatch(/^Küche 19,0/);
  });

  it("NFR performance: re-renders once when the configuration changes", async () => {
    const hass = withTwoEntities();
    const card = await mountCard(hass);
    const renders = countRenders(card);

    card.setConfig({ type: "custom:room-temperature-card", entity: ENTITY_ID, name: "Bad" });
    await card.updateComplete;

    expect(renders()).toBe(1);
  });

  it("NFR performance: re-renders with the new number format when only the locale changes", async () => {
    const hass: Hass = {
      locale: DE,
      states: { [ENTITY_ID]: makeEntity(ENTITY_ID, "21.46", "Wohnzimmer") },
    };
    const card = await mountCard(hass);

    card.hass = { ...hass, locale: { language: "en", number_format: "language" } };
    await card.updateComplete;

    expect(text(card, ".value")).toMatch(/^21\.5/);
  });

  it("NFR performance: re-renders with the new number format when only hass.language changes and locale is missing", async () => {
    const states = { [ENTITY_ID]: makeEntity(ENTITY_ID, "21.46", "Wohnzimmer") };
    const card = await mountCard({ language: "de", states });

    card.hass = { language: "en", states };
    await card.updateComplete;

    expect(text(card, ".value")).toMatch(/^21\.5/);
  });
});

type HassActionDetail = {
  config: { entity?: string; tap_action?: Record<string, unknown> };
  action: string;
};

const button = (card: RoomTemperatureCard): HTMLElement | null =>
  card.shadowRoot?.querySelector<HTMLElement>('[role="button"]') ?? null;

// Collects hass-action events as HA would receive them: bubbling up from the card.
const collectActions = (card: RoomTemperatureCard) => {
  const events: CustomEvent<HassActionDetail>[] = [];
  card.addEventListener("hass-action", (event) => {
    events.push(event as CustomEvent<HassActionDetail>);
  });
  return events;
};

// Throws instead of returning null so a missing element can never make a test pass vacuously.
const requireButton = (card: RoomTemperatureCard): HTMLElement => {
  const element = button(card);
  if (!element) throw new Error("expected an element with role button, found none");
  return element;
};

const requireHaCard = (card: RoomTemperatureCard): HTMLElement => {
  const element = card.shadowRoot?.querySelector<HTMLElement>("ha-card");
  if (!element) throw new Error("expected an ha-card element, found none");
  return element;
};

// Returns the dispatched event so tests can inspect defaultPrevented.
const pressKey = (
  element: HTMLElement,
  key: string,
  init: KeyboardEventInit = {},
): KeyboardEvent => {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, composed: true, ...init });
  element.dispatchEvent(event);
  return event;
};

describe("room-temperature-card tap action: default more-info", () => {
  it("AC-20: renders exactly one element with role button when no tap_action is configured", async () => {
    const card = await mountCard(makeHass({ state: "21.46" }));

    expect(card.shadowRoot?.querySelectorAll('[role="button"]').length).toBe(1);
  });

  it("AC-20: fires hass-action on click", async () => {
    const card = await mountCard(makeHass({ state: "21.46" }));
    const events = collectActions(card);

    button(card)?.click();

    expect(events.length).toBe(1);
  });

  it("AC-20: reports action tap in the event detail", async () => {
    const card = await mountCard(makeHass({ state: "21.46" }));
    const events = collectActions(card);

    button(card)?.click();

    expect(events[0]?.detail.action).toBe("tap");
  });

  it("AC-20: passes the entity and the default more-info action in detail.config", async () => {
    const card = await mountCard(makeHass({ state: "21.46" }));
    const events = collectActions(card);

    button(card)?.click();

    expect(events[0]?.detail.config).toMatchObject({
      entity: ENTITY_ID,
      tap_action: { action: "more-info" },
    });
  });

  it("AC-20: lets the event bubble and cross the shadow boundary so HA can receive it", async () => {
    const card = await mountCard(makeHass({ state: "21.46" }));
    const received: Event[] = [];
    const controller = new AbortController();
    document.body.addEventListener("hass-action", (event) => received.push(event), {
      signal: controller.signal,
    });

    button(card)?.click();
    controller.abort();

    expect(received.length).toBe(1);
  });

  it("AC-20: fires hass-action when Enter is pressed on the focused element", async () => {
    const card = await mountCard(makeHass({ state: "21.46" }));
    const events = collectActions(card);
    const target = requireButton(card);

    pressKey(target, "Enter");

    expect(events.length).toBe(1);
  });

  it("AC-20: fires hass-action when Space is pressed on the focused element", async () => {
    const card = await mountCard(makeHass({ state: "21.46" }));
    const events = collectActions(card);
    const target = requireButton(card);

    pressKey(target, " ");

    expect(events.length).toBe(1);
  });

  it("AC-20: does not fire hass-action for other keys", async () => {
    const card = await mountCard(makeHass({ state: "21.46" }));
    const events = collectActions(card);
    const target = requireButton(card);

    pressKey(target, "a");

    expect(events.length).toBe(0);
  });

  it("AC-20: does not fire another hass-action while Enter is held down (repeat)", async () => {
    const card = await mountCard(makeHass({ state: "21.46" }));
    const events = collectActions(card);
    const target = requireButton(card);

    pressKey(target, "Enter");
    pressKey(target, "Enter", { repeat: true });
    pressKey(target, "Enter", { repeat: true });

    expect(events.length).toBe(1);
  });

  it("AC-20: does not fire another hass-action while Space is held down (repeat)", async () => {
    const card = await mountCard(makeHass({ state: "21.46" }));
    const events = collectActions(card);
    const target = requireButton(card);

    pressKey(target, " ");
    pressKey(target, " ", { repeat: true });
    pressKey(target, " ", { repeat: true });

    expect(events.length).toBe(1);
  });

  it("AC-22: opens only one url action while Enter is held down (repeat)", async () => {
    const card = await mountCard(makeHass({ state: "21.46" }), {
      tap_action: { action: "url", url_path: "https://example.org" },
    });
    const events = collectActions(card);
    const target = requireButton(card);

    pressKey(target, "Enter");
    pressKey(target, "Enter", { repeat: true });

    expect(events.length).toBe(1);
  });

  it("AC-24: prevents the default page scroll when Space is pressed", async () => {
    const card = await mountCard(makeHass({ state: "21.46" }));
    const target = requireButton(card);

    const event = pressKey(target, " ", { cancelable: true });

    expect(event.defaultPrevented).toBe(true);
  });

  it("AC-24: does not prevent the default behavior when Enter is pressed", async () => {
    const card = await mountCard(makeHass({ state: "21.46" }));
    const target = requireButton(card);

    const event = pressKey(target, "Enter", { cancelable: true });

    expect(event.defaultPrevented).toBe(false);
  });

  it("AC-24: does not prevent the default behavior for other keys", async () => {
    const card = await mountCard(makeHass({ state: "21.46" }));
    const target = requireButton(card);

    const event = pressKey(target, "a", { cancelable: true });

    expect(event.defaultPrevented).toBe(false);
  });

  it("AC-20: fires hass-action once per click for repeated clicks", async () => {
    const card = await mountCard(makeHass({ state: "21.46" }));
    const events = collectActions(card);

    button(card)?.click();
    button(card)?.click();

    expect(events.length).toBe(2);
  });
});

describe("room-temperature-card tap action: navigate and url", () => {
  it("AC-21: passes the navigate action with its path in detail.config", async () => {
    const card = await mountCard(makeHass({ state: "21.46" }), {
      tap_action: { action: "navigate", navigation_path: "/lovelace/klima" },
    });
    const events = collectActions(card);

    button(card)?.click();

    expect(events[0]?.detail.config.tap_action).toEqual({
      action: "navigate",
      navigation_path: "/lovelace/klima",
    });
  });

  it("AC-21: fires hass-action with the navigate action on Enter", async () => {
    const card = await mountCard(makeHass({ state: "21.46" }), {
      tap_action: { action: "navigate", navigation_path: "/lovelace/klima" },
    });
    const events = collectActions(card);
    const target = requireButton(card);

    pressKey(target, "Enter");

    expect(events[0]?.detail.config.tap_action?.action).toBe("navigate");
  });

  it("AC-22: passes the url action with its url_path in detail.config", async () => {
    const card = await mountCard(makeHass({ state: "21.46" }), {
      tap_action: { action: "url", url_path: "https://example.org" },
    });
    const events = collectActions(card);

    button(card)?.click();

    expect(events[0]?.detail.config.tap_action).toEqual({
      action: "url",
      url_path: "https://example.org",
    });
  });

  it("AC-22: fires hass-action with the url action on Space", async () => {
    const card = await mountCard(makeHass({ state: "21.46" }), {
      tap_action: { action: "url", url_path: "https://example.org" },
    });
    const events = collectActions(card);
    const target = requireButton(card);

    pressKey(target, " ");

    expect(events[0]?.detail.config.tap_action?.action).toBe("url");
  });

  it("AC-21: still carries the entity in detail.config for navigate", async () => {
    const card = await mountCard(makeHass({ state: "21.46" }), {
      tap_action: { action: "navigate", navigation_path: "/lovelace/klima" },
    });
    const events = collectActions(card);

    button(card)?.click();

    expect(events[0]?.detail.config.entity).toBe(ENTITY_ID);
  });
});

describe("room-temperature-card tap action: none", () => {
  const noneConfig = { tap_action: { action: "none" } };

  it("AC-23: renders no element with role button", async () => {
    const card = await mountCard(makeHass({ state: "21.46" }), noneConfig);

    expect(button(card)).toBeNull();
  });

  it("AC-23: renders no focusable element via tabindex", async () => {
    const card = await mountCard(makeHass({ state: "21.46" }), noneConfig);

    expect(card.shadowRoot?.querySelector("[tabindex]")).toBeNull();
  });

  it("AC-23: fires no hass-action when the card is clicked", async () => {
    const card = await mountCard(makeHass({ state: "21.46" }), noneConfig);
    const events = collectActions(card);

    card.shadowRoot?.querySelector<HTMLElement>("ha-card")?.click();
    card.shadowRoot?.querySelector<HTMLElement>(".value")?.click();

    expect(events.length).toBe(0);
  });

  it("AC-23: fires no hass-action when Enter or Space is pressed on the card", async () => {
    const card = await mountCard(makeHass({ state: "21.46" }), noneConfig);
    const events = collectActions(card);
    const target = requireHaCard(card);

    pressKey(target, "Enter");
    pressKey(target, " ");

    expect(events.length).toBe(0);
  });

  it("AC-23: does not prevent the default behavior of Space on the card", async () => {
    const card = await mountCard(makeHass({ state: "21.46" }), noneConfig);
    const target = requireHaCard(card);

    const event = pressKey(target, " ", { cancelable: true });

    expect(event.defaultPrevented).toBe(false);
  });

  it("AC-23: removes role button when the config changes from more-info to none", async () => {
    const card = await mountCard(makeHass({ state: "21.46" }));
    expect(button(card)).not.toBeNull();

    card.setConfig({ type: "custom:room-temperature-card", entity: ENTITY_ID, ...noneConfig });
    await card.updateComplete;

    expect(button(card)).toBeNull();
  });

  it("AC-23: removes tabindex when the config changes from more-info to none", async () => {
    const card = await mountCard(makeHass({ state: "21.46" }));
    expect(card.shadowRoot?.querySelector("[tabindex]")).not.toBeNull();

    card.setConfig({ type: "custom:room-temperature-card", entity: ENTITY_ID, ...noneConfig });
    await card.updateComplete;

    expect(card.shadowRoot?.querySelector("[tabindex]")).toBeNull();
  });

  it("AC-23: removes the aria-label when the config changes from more-info to none", async () => {
    const card = await mountCard(makeHass({ state: "21.46" }));

    card.setConfig({ type: "custom:room-temperature-card", entity: ENTITY_ID, ...noneConfig });
    await card.updateComplete;

    expect(card.shadowRoot?.querySelector("[aria-label]")).toBeNull();
  });

  it("AC-20: adds role button when the config changes from none to more-info", async () => {
    const card = await mountCard(makeHass({ state: "21.46" }), noneConfig);
    expect(button(card)).toBeNull();

    card.setConfig({ type: "custom:room-temperature-card", entity: ENTITY_ID });
    await card.updateComplete;

    expect(button(card)).not.toBeNull();
  });

  it("AC-24: adds tabindex 0 when the config changes from none to more-info", async () => {
    const card = await mountCard(makeHass({ state: "21.46" }), noneConfig);

    card.setConfig({ type: "custom:room-temperature-card", entity: ENTITY_ID });
    await card.updateComplete;

    expect(button(card)?.getAttribute("tabindex")).toBe("0");
  });

  it("AC-24: adds the aria-label when the config changes from none to navigate", async () => {
    const card = await mountCard(makeHass({ state: "21.46" }), noneConfig);

    card.setConfig({
      type: "custom:room-temperature-card",
      entity: ENTITY_ID,
      tap_action: { action: "navigate", navigation_path: "/lovelace/klima" },
    });
    await card.updateComplete;

    expect(button(card)?.getAttribute("aria-label")).toMatch(/^Wohnzimmer, 21,5/);
  });

  it("AC-21: fires hass-action after the config changes from none to navigate", async () => {
    const card = await mountCard(makeHass({ state: "21.46" }), noneConfig);
    const events = collectActions(card);

    card.setConfig({
      type: "custom:room-temperature-card",
      entity: ENTITY_ID,
      tap_action: { action: "navigate", navigation_path: "/lovelace/klima" },
    });
    await card.updateComplete;
    requireButton(card).click();

    expect(events[0]?.detail.config.tap_action?.action).toBe("navigate");
  });

  it("AC-23: still shows title and value", async () => {
    const card = await mountCard(makeHass({ state: "21.46" }), noneConfig);

    expect(shownText(card)).toMatch(/^Wohnzimmer 21,5/);
  });
});

describe("room-temperature-card tap action: keyboard accessibility", () => {
  it("AC-24: makes the interactive element focusable with tabindex 0", async () => {
    const card = await mountCard(makeHass({ state: "21.46" }));

    expect(button(card)?.getAttribute("tabindex")).toBe("0");
  });

  it("AC-24: labels the button with room name and temperature including unit", async () => {
    const card = await mountCard(makeHass({ state: "21.46" }));

    expect(button(card)?.getAttribute("aria-label")).toMatch(/^Wohnzimmer, 21,5\s*°C$/);
  });

  it("AC-24: labels the button with the configured name instead of the friendly name", async () => {
    const card = await mountCard(makeHass({ state: "21.46" }), { name: "Bad" });

    expect(button(card)?.getAttribute("aria-label")).toMatch(/^Bad, 21,5/);
  });

  it("AC-24: includes the unavailable text in the label so the status is not lost inside the button", async () => {
    const card = await mountCard(makeHass({ state: "unavailable" }));

    expect(button(card)?.getAttribute("aria-label")).toBe("Wohnzimmer, nicht verfügbar");
  });

  it("AC-24: includes the invalid value text in the label", async () => {
    const card = await mountCard(makeHass({ state: "abc" }));

    expect(button(card)?.getAttribute("aria-label")).toBe("Wohnzimmer, ungültiger Wert");
  });

  it("AC-24: keeps the label in sync after a live update", async () => {
    const hass = withTwoEntities();
    const card = await mountCard(hass);

    card.hass = nextHass(hass, { [ENTITY_ID]: makeEntity(ENTITY_ID, "23.04", "Wohnzimmer") });
    await card.updateComplete;

    expect(button(card)?.getAttribute("aria-label")).toMatch(/^Wohnzimmer, 23,0/);
  });

  it("AC-24: labels the button also for navigate and url actions", async () => {
    const card = await mountCard(makeHass({ state: "21.46" }), {
      tap_action: { action: "navigate", navigation_path: "/lovelace/klima" },
    });

    expect(button(card)?.getAttribute("aria-label")).toMatch(/^Wohnzimmer, 21,5/);
  });
});

describe("room-temperature-card focus handling after activation", () => {
  // A real mouse click reports detail >= 1; a keyboard-synthesized click reports detail 0.
  const mouseClick = (element: HTMLElement): void => {
    element.dispatchEvent(
      new MouseEvent("click", { bubbles: true, composed: true, cancelable: true, detail: 1 }),
    );
  };

  const focusedInside = (card: RoomTemperatureCard): Element | null =>
    card.shadowRoot?.activeElement ?? null;

  it("AC-20: still fires hass-action on a mouse click", async () => {
    const card = await mountCard(makeHass({ state: "21.46" }));
    const events = collectActions(card);

    mouseClick(requireButton(card));

    expect(events.length).toBe(1);
  });

  it("AC-24: removes focus from the card after a mouse click", async () => {
    const card = await mountCard(makeHass({ state: "21.46" }));
    const target = requireButton(card);
    target.focus();

    mouseClick(target);

    expect(focusedInside(card)).toBeNull();
  });

  it("AC-24: card is already unfocused when hass-action fires on a mouse click", async () => {
    const card = await mountCard(makeHass({ state: "21.46" }));
    const target = requireButton(card);
    target.focus();
    let focusedDuringEvent: Element | null | undefined;
    card.addEventListener("hass-action", () => {
      focusedDuringEvent = focusedInside(card);
    });

    mouseClick(target);

    expect(focusedDuringEvent).toBeNull();
  });

  it("AC-24: card is still focused when hass-action fires with detail 0", async () => {
    const card = await mountCard(makeHass({ state: "21.46" }));
    const target = requireButton(card);
    target.focus();
    let focusedDuringEvent: Element | null | undefined;
    card.addEventListener("hass-action", () => {
      focusedDuringEvent = focusedInside(card);
    });

    target.click();

    expect(focusedDuringEvent).toBe(target);
  });

  it("AC-24: keeps focus on the card after Enter", async () => {
    const card = await mountCard(makeHass({ state: "21.46" }));
    const target = requireButton(card);
    target.focus();

    pressKey(target, "Enter");

    expect(focusedInside(card)).toBe(target);
  });

  it("AC-24: keeps focus on the card after Space", async () => {
    const card = await mountCard(makeHass({ state: "21.46" }));
    const target = requireButton(card);
    target.focus();

    pressKey(target, " ");

    expect(focusedInside(card)).toBe(target);
  });

  it("AC-24: keeps focus on the card after a keyboard-synthesized click with detail 0", async () => {
    const card = await mountCard(makeHass({ state: "21.46" }));
    const target = requireButton(card);
    target.focus();

    target.click();

    expect(focusedInside(card)).toBe(target);
  });

  it("AC-24: does not remove a programmatic focus without a click", async () => {
    const card = await mountCard(makeHass({ state: "21.46" }));
    const target = requireButton(card);

    target.focus();

    expect(focusedInside(card)).toBe(target);
  });

  it("AC-23: does not throw on a mouse click when tap_action is none", async () => {
    const card = await mountCard(makeHass({ state: "21.46" }), {
      tap_action: { action: "none" },
    });

    expect(() => mouseClick(requireHaCard(card))).not.toThrow();
  });
});

describe("room-temperature-card rendering: no data yet", () => {
  it("AC-14: does not throw when mounted without hass", async () => {
    await expect(mountCard(undefined)).resolves.toBeDefined();
  });

  it("AC-14: shows no numeric value when mounted without hass", async () => {
    const card = await mountCard(undefined);

    expect(shownText(card)).not.toMatch(/\d+[.,]\d/);
  });

  it("AC-14: shows the entity id and nicht verfügbar when mounted without hass", async () => {
    const card = await mountCard(undefined);

    expect(shownText(card)).toBe(`${ENTITY_ID} nicht verfügbar`);
  });

  it("AC-14: does not throw when hass has no states yet", async () => {
    await expect(mountCard({ locale: DE, states: {} })).resolves.toBeDefined();
  });

  it("AC-14: renders nothing before setConfig was called", async () => {
    const card = document.createElement("room-temperature-card") as RoomTemperatureCard;
    document.body.appendChild(card);
    await card.updateComplete;

    expect(shownText(card)).toBe("");
  });
});

describe("room-temperature-card sections view size (Karten-Spec AC-32, AC-37)", () => {
  it("Karten-Spec AC-32: getGridOptions returns 2 rows, 6 columns, min 2 rows and min 3 columns", async () => {
    const card = await mountCard(makeHass());

    expect(card.getGridOptions()).toEqual({ rows: 2, columns: 6, min_rows: 2, min_columns: 3 });
  });

  it("Karten-Spec AC-32: getGridOptions is the same for a config with name and action none", async () => {
    const card = await mountCard(makeHass(), { name: "Küche", tap_action: { action: "none" } });

    expect(card.getGridOptions()).toEqual({ rows: 2, columns: 6, min_rows: 2, min_columns: 3 });
  });

  it("Karten-Spec AC-37: getCardSize stays 2 as in v1.0.2", async () => {
    const card = await mountCard(makeHass());

    expect(card.getCardSize()).toBe(2);
  });
});

describe("room-temperature-card humidity (Karten-Spec AC-39 to AC-45, AC-48)", () => {
  const humidityHass = (state: string, extra: Record<string, unknown> = {}): Hass =>
    makeHass({
      state,
      attributes: {
        friendly_name: "Wohnzimmer",
        unit_of_measurement: "%",
        device_class: "humidity",
        ...extra,
      },
    });

  it("Karten-Spec AC-39: renders title, value and unit of a humidity sensor", async () => {
    const card = await mountCard(humidityHass("49.1"));

    expect(text(card, ".value")).toMatch(/^49,1\s*%$/);
    expect(shownText(card)).toContain("Wohnzimmer");
  });

  it("Karten-Spec AC-40: renders 50 as 50,0", async () => {
    const card = await mountCard(humidityHass("50"));

    expect(text(card, ".value")).toMatch(/^50,0/);
  });

  it("Karten-Spec AC-41: shows nicht verfügbar for an unavailable humidity sensor", async () => {
    const card = await mountCard(humidityHass("unavailable"));

    expect(shownText(card)).toContain("nicht verfügbar");
  });

  it("Karten-Spec AC-41: shows ungültiger Wert for a non-numeric humidity state", async () => {
    const card = await mountCard(humidityHass("abc"));

    expect(shownText(card)).toContain("ungültiger Wert");
  });

  it("Karten-Spec AC-42: renders only the number without a unit", async () => {
    const hass = makeHass({
      state: "49.1",
      attributes: { friendly_name: "Wohnzimmer", device_class: "humidity" },
    });
    const card = await mountCard(hass);

    expect(text(card, ".value")).toBe("49,1");
  });

  it("Karten-Spec AC-43: shows the new humidity value after a state change", async () => {
    const hass = humidityHass("49.1");
    const card = await mountCard(hass);

    card.hass = nextHass(hass, {
      [ENTITY_ID]: {
        entity_id: ENTITY_ID,
        state: "55.04",
        attributes: {
          friendly_name: "Wohnzimmer",
          unit_of_measurement: "%",
          device_class: "humidity",
        },
      },
    });
    await card.updateComplete;

    expect(text(card, ".value")).toMatch(/^55,0/);
  });

  it("Karten-Spec AC-43: updates the label after a state change", async () => {
    const hass = humidityHass("49.1");
    const card = await mountCard(hass);

    card.hass = nextHass(hass, {
      [ENTITY_ID]: {
        entity_id: ENTITY_ID,
        state: "55.04",
        attributes: {
          friendly_name: "Wohnzimmer",
          unit_of_measurement: "%",
          device_class: "humidity",
        },
      },
    });
    await card.updateComplete;

    expect(button(card)?.getAttribute("aria-label")).toMatch(
      /^Wohnzimmer, Luftfeuchtigkeit 55,0\s*%$/,
    );
  });

  it("Karten-Spec AC-44: labels the button with the measurement", async () => {
    const card = await mountCard(humidityHass("49.1"));

    expect(button(card)?.getAttribute("aria-label")).toMatch(
      /^Wohnzimmer, Luftfeuchtigkeit 49,1\s*%$/,
    );
  });

  it("Karten-Spec AC-44: names the measurement also for the navigate action", async () => {
    const card = await mountCard(humidityHass("49.1"), {
      tap_action: { action: "navigate", navigation_path: "/lovelace/bad" },
    });

    expect(button(card)?.getAttribute("aria-label")).toMatch(/^Wohnzimmer, Luftfeuchtigkeit 49,1/);
  });

  it("Karten-Spec AC-45: keeps the temperature label unchanged", async () => {
    const card = await mountCard(
      makeHass({
        state: "21.46",
        attributes: {
          friendly_name: "Wohnzimmer",
          unit_of_measurement: "°C",
          device_class: "temperature",
        },
      }),
    );

    expect(button(card)?.getAttribute("aria-label")).toMatch(/^Wohnzimmer, 21,5\s*°C$/);
  });

  it("Karten-Spec AC-48: renders a pressure sensor like in v1.0.3 without error", async () => {
    const card = await mountCard(
      humidityHass("1013.25", { device_class: "pressure", unit_of_measurement: "hPa" }),
    );

    expect(text(card, ".value")).toMatch(/^1\.013,3\s*hPa$/);
    expect(button(card)?.getAttribute("aria-label")).toMatch(/^Wohnzimmer, 1\.013,3\s*hPa$/);
  });
});

describe("room-temperature-card quiet warning levels (v1.2.0, display)", () => {
  const sensorHass = (state: string, attributes: Record<string, unknown> = {}): Hass =>
    makeHass({
      state,
      attributes: { friendly_name: "Wohnzimmer", unit_of_measurement: "%", ...attributes },
    });

  const humidity = (state: string): Hass => sensorHass(state, { device_class: "humidity" });
  const temperature = (state: string): Hass =>
    sensorHass(state, { device_class: "temperature", unit_of_measurement: "°C" });

  const value = (card: RoomTemperatureCard) => card.shadowRoot?.querySelector(".value") ?? null;
  const word = (card: RoomTemperatureCard) =>
    card.shadowRoot?.querySelector(".warning-word") ?? null;
  const cssText = () => String(RoomTemperatureCard.styles);

  it("AC-59: marks the value as warning and shows the word hoch for a high humidity", async () => {
    const card = await mountCard(humidity("72"), { warn_above: 60 });

    expect(value(card)?.classList.contains("warning")).toBe(true);
    expect(text(card, ".warning-word")).toBe("hoch");
  });

  it("AC-59: keeps number and unit visible next to the word", async () => {
    const card = await mountCard(humidity("72"), { warn_above: 60 });

    expect(text(card, ".value")).toMatch(/^72,0\s*%\s+hoch$/);
  });

  it("AC-59: places the word directly after the unit inside .value", async () => {
    const card = await mountCard(humidity("72"), { warn_above: 60 });

    // AC-72 / ADR 0007 (word gap): the word still directly follows the unit, only the
    // dedicated .word-gap element sits in between and carries the visual spacing.
    const unitSibling = card.shadowRoot?.querySelector(".unit")?.nextElementSibling;
    expect(unitSibling?.classList.contains("word-gap")).toBe(true);
    expect(unitSibling?.nextElementSibling).toBe(word(card));
    expect(word(card)?.parentElement).toBe(value(card));
  });

  it("AC-59: puts the warning class only on .value", async () => {
    const card = await mountCard(humidity("72"), { warn_above: 60 });

    const unit = card.shadowRoot?.querySelector(".unit");
    expect(unit?.classList.contains("warning")).toBe(false);
    expect(word(card)?.classList.contains("warning")).toBe(false);
  });

  it("AC-60: shows the word niedrig for a low temperature", async () => {
    const card = await mountCard(temperature("16.5"), { warn_below: 18 });

    expect(value(card)?.classList.contains("warning")).toBe(true);
    expect(text(card, ".value")).toMatch(/^16,5\s*°C\s+niedrig$/);
  });

  it("AC-62: renders no warning class and no word inside the limits", async () => {
    const card = await mountCard(temperature("21.5"), { warn_below: 18, warn_above: 24 });

    expect(value(card)?.className).toBe("value");
    expect(word(card)).toBeNull();
  });

  it("AC-64: enters the warning state when the state rises above the limit", async () => {
    const card = await mountCard(humidity("55"), { warn_above: 60 });

    card.hass = humidity("65");
    await card.updateComplete;

    expect(value(card)?.classList.contains("warning")).toBe(true);
    expect(text(card, ".warning-word")).toBe("hoch");
  });

  it("AC-64: leaves the warning state when the state falls back", async () => {
    const card = await mountCard(humidity("55"), { warn_above: 60 });
    card.hass = humidity("65");
    await card.updateComplete;

    card.hass = humidity("55");
    await card.updateComplete;

    expect(value(card)?.classList.contains("warning")).toBe(false);
    expect(word(card)).toBeNull();
  });

  it("AC-65: warns without device_class", async () => {
    const card = await mountCard(sensorHass("72"), { warn_above: 60 });

    expect(text(card, ".warning-word")).toBe("hoch");
  });

  it("AC-65: warns for another device_class such as pressure", async () => {
    const card = await mountCard(
      sensorHass("1013.25", { device_class: "pressure", unit_of_measurement: "hPa" }),
      { warn_above: 1000 },
    );

    expect(text(card, ".warning-word")).toBe("hoch");
  });

  it("AC-65: puts the word directly after the number when there is no unit", async () => {
    const card = await mountCard(makeHass({ state: "72", attributes: { friendly_name: "W" } }), {
      warn_above: 60,
    });

    expect(card.shadowRoot?.querySelector(".unit")).toBeNull();
    expect(text(card, ".value")).toBe("72,0 hoch");
  });

  it("AC-67: includes the word in the visible text when tap_action is none", async () => {
    const card = await mountCard(humidity("72"), {
      warn_above: 60,
      tap_action: { action: "none" },
    });

    expect(button(card)).toBeNull();
    expect(shownText(card)).toContain("hoch");
  });

  it("AC-67: shows the word niedrig when tap_action is none and the value is low", async () => {
    const card = await mountCard(temperature("16.5"), {
      warn_below: 18,
      tap_action: { action: "none" },
    });

    expect(card.shadowRoot?.querySelector("ha-card")?.hasAttribute("aria-label")).toBe(false);
    expect(shownText(card)).toContain("niedrig");
  });

  it("AC-66: labels the interactive card with the warning word", async () => {
    const card = await mountCard(humidity("72"), { warn_above: 60 });

    expect(button(card)?.getAttribute("aria-label")).toMatch(/, hoch$/);
  });

  it("AC-68: announces no live region in the warning state", async () => {
    const card = await mountCard(humidity("72"), { warn_above: 60 });

    expect(card.shadowRoot?.querySelector("[role=status],[aria-live]")).toBeNull();
  });

  it("AC-68: keeps the warning word free of role and aria attributes", async () => {
    const card = await mountCard(humidity("72"), { warn_above: 60 });

    const el = word(card);
    expect(el).not.toBeNull();
    expect(el?.hasAttribute("role")).toBe(false);
    expect(el?.hasAttribute("aria-live")).toBe(false);
    expect(el?.getAttribute("aria-hidden")).toBeNull();
  });

  it("AC-68: shows no warning class or word in the unavailable state", async () => {
    const card = await mountCard(humidity("unavailable"), { warn_above: 60 });

    expect(value(card)?.classList.contains("warning")).toBe(false);
    expect(word(card)).toBeNull();
    expect(card.shadowRoot?.querySelector("[role=status]")).not.toBeNull();
  });

  it("AC-68: shows no warning class or word in the invalid state", async () => {
    const card = await mountCard(humidity("abc"), { warn_above: 60 });

    expect(value(card)?.classList.contains("warning")).toBe(false);
    expect(word(card)).toBeNull();
    expect(card.shadowRoot?.querySelector("[role=status]")).not.toBeNull();
  });

  it("AC-69: colors the warning value with the theme error color without a fixed fallback", async () => {
    expect(cssText()).toContain("var(--error-color, var(--primary-text-color))");
  });

  it("AC-69: styles the warning word with the secondary text color", async () => {
    expect(cssText()).toMatch(/\.warning-word[^}]*color:\s*var\(--secondary-text-color\)/);
  });

  const gap = (card: RoomTemperatureCard) => card.shadowRoot?.querySelector(".word-gap") ?? null;

  it("AC-72: renders a word-gap with exactly one space in the warning state", async () => {
    const card = await mountCard(humidity("72"), { warn_above: 60 });

    expect(gap(card)?.textContent).toBe(" ");
  });

  it("AC-72: places the word-gap directly after the unit and directly before the word", async () => {
    const card = await mountCard(humidity("72"), { warn_above: 60 });

    expect(card.shadowRoot?.querySelector(".unit")?.nextElementSibling).toBe(gap(card));
    expect(gap(card)?.nextElementSibling).toBe(word(card));
    expect(gap(card)?.parentElement).toBe(value(card));
  });

  it("AC-72: places the word-gap after the number when there is no unit", async () => {
    const card = await mountCard(
      makeHass({
        state: "72",
        attributes: { friendly_name: "Wohnzimmer", device_class: "humidity" },
      }),
      { warn_above: 60 },
    );

    expect(card.shadowRoot?.querySelector(".unit")).toBeNull();
    expect(gap(card)?.previousSibling?.textContent).toMatch(/72,0$/);
    expect(gap(card)?.nextElementSibling).toBe(word(card));
  });

  it("AC-72: keeps the value text readable as number, unit and word with single spaces", async () => {
    const card = await mountCard(humidity("72"), { warn_above: 60 });

    // Number and unit are separated by margin only (AC-54), so the gap is optional there;
    // the word is separated by exactly one space (the .word-gap).
    expect(text(card, ".value")).toMatch(/^72,0% hoch$/);
  });

  it("AC-72: renders no word-gap without a warning", async () => {
    const card = await mountCard(humidity("50"), { warn_above: 60 });

    expect(gap(card)).toBeNull();
  });

  it("AC-72: sizes the word-gap like the unit with 0.5em", async () => {
    expect(cssText()).toMatch(/\.word-gap\s*\{[^}]*font-size:\s*0?\.5em/);
  });

  it("AC-72: gives the warning word no margin-left of its own", async () => {
    const rules = [...cssText().matchAll(/([^{}]+)\{([^}]*)\}/g)];
    const wordRules = rules.flatMap(([, selector, body]) => {
      if (selector === undefined || body === undefined) {
        throw new Error("CSS rule match is missing its selector or body group");
      }
      return selector.split(",").some((s) => s.trim() === ".warning-word") ? [body] : [];
    });

    expect(wordRules.length).toBeGreaterThan(0);
    for (const body of wordRules) expect(body).not.toMatch(/margin-left/);
  });

  it("AC-73: transitions the value color in 150ms", async () => {
    expect(cssText()).toContain("transition: color 150ms ease-out");
  });

  it("AC-73: disables the value color transition for reduced motion", async () => {
    const reduced = cssText().match(/@media \(prefers-reduced-motion: reduce\)\s*\{[\s\S]*$/)?.[0];

    expect(reduced).toMatch(/\.value[^}]*transition:\s*none/);
  });
});
