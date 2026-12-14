import { afterEach, describe, expect, it } from "vitest";
import "./index";
import type { RoomTemperatureCard } from "./room-temperature-card";
import type { Hass, HassEntity } from "./types";

interface FormField {
  name: string;
  required?: boolean;
  selector: Record<string, unknown>;
}

interface ConfigForm {
  schema: FormField[];
  computeLabel: (field: { name: string }) => string;
}

const ENTITY_ID = "sensor.wohnzimmer_temperatur";

const CardClass = customElements.get("room-temperature-card") as unknown as {
  getConfigForm?: () => ConfigForm;
};

const form = (): ConfigForm => {
  const getConfigForm = CardClass.getConfigForm;
  if (typeof getConfigForm !== "function") {
    throw new Error("RoomTemperatureCard.getConfigForm is not implemented");
  }
  return getConfigForm.call(CardClass);
};

const field = (name: string): FormField | undefined =>
  form().schema.find((candidate) => candidate.name === name);

const makeHass = (): Hass => {
  const entity: HassEntity = {
    entity_id: ENTITY_ID,
    state: "21",
    attributes: { friendly_name: "Wohnzimmer", unit_of_measurement: "°C" },
  };
  return {
    locale: { language: "de", number_format: "language" },
    states: {
      [ENTITY_ID]: entity,
      "sensor.bad_temperatur": {
        ...entity,
        entity_id: "sensor.bad_temperatur",
        state: "24.5",
        attributes: { friendly_name: "Bad", unit_of_measurement: "°C" },
      },
    },
  };
};

const mountCard = async (config: Record<string, unknown>) => {
  const card = document.createElement("room-temperature-card") as RoomTemperatureCard;
  card.setConfig({ type: "custom:room-temperature-card", entity: ENTITY_ID, ...config });
  card.hass = makeHass();
  document.body.appendChild(card);
  await card.updateComplete;
  return card;
};

const text = (card: RoomTemperatureCard, selector: string): string =>
  card.shadowRoot?.querySelector(selector)?.textContent?.replace(/\s+/g, " ").trim() ?? "";

afterEach(() => {
  document.body.replaceChildren();
});

describe("room-temperature-card editor form", () => {
  it("AC-27: returns a schema array and a computeLabel function", () => {
    const result = form();
    expect(Array.isArray(result.schema)).toBe(true);
    expect(typeof result.computeLabel).toBe("function");
  });

  // Angepasst (v1.2.0): AC-74 ergänzt die Felder warn_above und warn_below; AC-76 nennt diesen Test
  // als einzige Ausnahme. Die Assertion bleibt exakt (fünf Felder, feste Reihenfolge), keine Abschwächung.
  it("AC-27: offers exactly the fields entity, name, tap_action, warn_above and warn_below in this order", () => {
    expect(form().schema.map((f) => f.name)).toEqual([
      "entity",
      "name",
      "tap_action",
      "warn_above",
      "warn_below",
    ]);
  });

  it.each(["warn_above", "warn_below"])("AC-74: uses a number box selector for %s", (name) => {
    expect(field(name)?.selector).toEqual({ number: { mode: "box", step: "any" } });
  });

  it.each(["warn_above", "warn_below"])(
    "AC-74: allows negative values for %s (no min/max)",
    (name) => {
      const found = field(name);
      if (!found) {
        throw new Error(`Editor schema has no field "${name}"`);
      }
      const number = (found.selector as { number?: Record<string, unknown> }).number;
      if (!number) {
        throw new Error(`Field "${name}" has no number selector`);
      }
      expect(number).not.toHaveProperty("min");
      expect(number).not.toHaveProperty("max");
    },
  );

  it.each(["warn_above", "warn_below"])("AC-74: does not mark %s as required", (name) => {
    expect(field(name)).toBeDefined();
    expect(field(name)?.required).not.toBe(true);
  });

  // Wortlaut der Labels ("Warnen über" / "Warnen unter") am 2026-12-14 vom Menschen bestätigt.
  it("AC-74: labels warn_above in German", () => {
    expect(form().computeLabel({ name: "warn_above" })).toBe("Warnen über");
  });

  it("AC-74: labels warn_below in German", () => {
    expect(form().computeLabel({ name: "warn_below" })).toBe("Warnen unter");
  });

  it("AC-27: marks the entity field as required", () => {
    expect(field("entity")?.required).toBe(true);
  });

  it("AC-27: does not mark name as required", () => {
    expect(field("name")?.required).not.toBe(true);
  });

  it("AC-27: uses a plain text selector for name", () => {
    expect(field("name")?.selector).toEqual({ text: {} });
  });

  it("AC-27: uses the ui_action selector for tap_action", () => {
    expect(Object.keys(field("tap_action")?.selector ?? {})).toEqual(["ui_action"]);
  });

  it("AC-27: offers exactly more-info, navigate, url and none as tap actions", () => {
    const selector = field("tap_action")?.selector as { ui_action?: { actions?: string[] } };
    expect(selector.ui_action?.actions).toEqual(["more-info", "navigate", "url", "none"]);
  });

  it("AC-27: does not offer toggle or call-service as tap action", () => {
    const selector = field("tap_action")?.selector as { ui_action?: { actions?: string[] } };
    expect(selector.ui_action?.actions).not.toContain("toggle");
    expect(selector.ui_action?.actions).not.toContain("call-service");
  });

  it("AC-27: defaults the tap action to more-info", () => {
    const selector = field("tap_action")?.selector as {
      ui_action?: { default_action?: string };
    };
    expect(selector.ui_action?.default_action).toBe("more-info");
  });

  it("AC-28: uses an entity selector for the entity field", () => {
    expect(Object.keys(field("entity")?.selector ?? {})).toEqual(["entity"]);
  });

  // Angepasst (ADR 0006, Karten-Spec AC-50 ersetzt AC-28): Filter erlaubt Temperatur und Feuchte.
  it("Karten-Spec AC-50: restricts the entity selector to sensors with device_class temperature or humidity", () => {
    expect(field("entity")?.selector).toEqual({
      entity: { filter: { domain: "sensor", device_class: ["temperature", "humidity"] } },
    });
  });

  it("AC-27: labels the entity field in German", () => {
    expect(form().computeLabel({ name: "entity" })).toBe("Entität");
  });

  it("AC-27: labels the name field in German", () => {
    expect(form().computeLabel({ name: "name" })).toBe("Name");
  });

  it("AC-27: labels the tap_action field in German", () => {
    expect(form().computeLabel({ name: "tap_action" })).toBe("Tap-Aktion");
  });

  it("AC-27: gives every schema field a non-empty label that differs from its technical name", () => {
    const { schema, computeLabel } = form();
    for (const { name } of schema) {
      const label = computeLabel({ name });
      expect(label.trim()).not.toBe("");
      expect(label).not.toBe(name);
    }
  });

  it("AC-27: falls back to the field name for unknown fields", () => {
    expect(form().computeLabel({ name: "something_else" })).toBe("something_else");
  });
});

describe("room-temperature-card preview reacts to editor changes", () => {
  it("AC-29: shows the new name after setConfig with a changed name", async () => {
    const card = await mountCard({ name: "Wohnzimmer alt" });

    card.setConfig({ type: "custom:room-temperature-card", entity: ENTITY_ID, name: "Büro" });
    await card.updateComplete;

    expect(text(card, ".title")).toBe("Büro");
  });

  it("AC-29: shows the new entity value after setConfig with a changed entity", async () => {
    const card = await mountCard({});

    card.setConfig({ type: "custom:room-temperature-card", entity: "sensor.bad_temperatur" });
    await card.updateComplete;

    expect(text(card, ".value")).toContain("24,5");
  });

  it("AC-29: stops being interactive after setConfig switches tap_action to none", async () => {
    const card = await mountCard({});

    card.setConfig({
      type: "custom:room-temperature-card",
      entity: ENTITY_ID,
      tap_action: { action: "none" },
    });
    await card.updateComplete;

    expect(card.shadowRoot?.querySelector("[role='button']")).toBeNull();
  });

  it("AC-29: accepts an editor-produced tap_action object with navigation_path", async () => {
    const card = await mountCard({});
    const config = {
      type: "custom:room-temperature-card",
      entity: ENTITY_ID,
      tap_action: { action: "navigate", navigation_path: "/lovelace/klima" },
    };

    expect(() => card.setConfig(config)).not.toThrow();
    await card.updateComplete;

    expect(card.shadowRoot?.querySelector("[role='button']")).not.toBeNull();
  });

  it("AC-29: falls back to the entity name when the editor emits an empty name", async () => {
    const card = await mountCard({ name: "Büro" });

    card.setConfig({ type: "custom:room-temperature-card", entity: ENTITY_ID, name: "" });
    await card.updateComplete;

    expect(text(card, ".title")).toBe("Wohnzimmer");
  });

  it("AC-29: falls back to the entity name when the editor emits a whitespace-only name", async () => {
    const card = await mountCard({});

    card.setConfig({ type: "custom:room-temperature-card", entity: ENTITY_ID, name: "   " });
    await card.updateComplete;

    expect(text(card, ".title")).toBe("Wohnzimmer");
  });
});

describe("room-temperature-card preview with warning thresholds from the editor", () => {
  const baseConfig = { type: "custom:room-temperature-card", entity: ENTITY_ID };
  const warningWord = (card: RoomTemperatureCard): string | null =>
    card.shadowRoot?.querySelector(".warning-word")?.textContent ?? null;

  it("AC-75: shows the warning after the editor enters a threshold the value violates", async () => {
    const card = await mountCard({});

    card.setConfig({ ...baseConfig, warn_above: 20 });
    await card.updateComplete;

    expect(warningWord(card)).toBe("hoch");
  });

  it("AC-75: removes the warning when the editor clears the field with undefined", async () => {
    const card = await mountCard({ warn_above: 20 });
    expect(warningWord(card)).toBe("hoch");

    card.setConfig({ ...baseConfig, warn_above: undefined });
    await card.updateComplete;

    expect(warningWord(card)).toBeNull();
  });

  it("AC-75: removes the warning when the editor removes the key", async () => {
    const card = await mountCard({ warn_above: 20 });
    expect(warningWord(card)).toBe("hoch");

    card.setConfig({ ...baseConfig });
    await card.updateComplete;

    expect(warningWord(card)).toBeNull();
  });

  it("AC-75: shows no error when the editor clears the field", async () => {
    const card = await mountCard({ warn_below: 25 });
    expect(warningWord(card)).toBe("niedrig");

    expect(() => card.setConfig({ ...baseConfig, warn_below: undefined })).not.toThrow();
    await card.updateComplete;

    expect(text(card, ".value")).toContain("21");
  });

  it("AC-75: shows no error when the editor emits an empty string for a cleared field", async () => {
    const card = await mountCard({ warn_above: 20 });
    expect(warningWord(card)).toBe("hoch");

    expect(() => card.setConfig({ ...baseConfig, warn_above: "" })).not.toThrow();
    await card.updateComplete;

    expect(warningWord(card)).toBeNull();
  });
});
