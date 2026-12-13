import { describe, expect, it } from "vitest";
import { findSensorByDeviceClass, findTemperatureEntity, validateConfig } from "./config";
import type { Hass, HassEntity } from "./types";

const ENTITY_MESSAGE = "Bitte eine Entität angeben, z. B. entity: sensor.temperatur";
const CARD_TYPE = "custom:room-temperature-card";
const ALLOWED_ACTIONS = ["more-info", "navigate", "url", "none"];

const messageOf = (config: unknown): string => {
  try {
    validateConfig(config);
  } catch (error) {
    return (error as Error).message;
  }
  return "";
};

describe("validateConfig: valid configuration", () => {
  it("keeps entity and name of a valid configuration", () => {
    const result = validateConfig({ type: CARD_TYPE, entity: "sensor.bad", name: "Bad" });

    expect(result).toMatchObject({ entity: "sensor.bad", name: "Bad" });
  });

  it("defaults tap_action to more-info when none is configured (ADR 0003)", () => {
    const result = validateConfig({ type: CARD_TYPE, entity: "sensor.bad" });

    expect(result.tap_action).toEqual({ action: "more-info" });
  });

  it.each(ALLOWED_ACTIONS)("AC-19: accepts the supported tap action %s", (action) => {
    const result = validateConfig({
      type: CARD_TYPE,
      entity: "sensor.bad",
      tap_action: { action },
    });

    expect(result.tap_action?.action).toBe(action);
  });

  it("keeps navigation_path of a navigate tap action (ADR 0003)", () => {
    const result = validateConfig({
      type: CARD_TYPE,
      entity: "sensor.bad",
      tap_action: { action: "navigate", navigation_path: "/lovelace/klima" },
    });

    expect(result.tap_action).toEqual({ action: "navigate", navigation_path: "/lovelace/klima" });
  });

  it("keeps url_path of a url tap action (ADR 0003)", () => {
    const result = validateConfig({
      type: CARD_TYPE,
      entity: "sensor.bad",
      tap_action: { action: "url", url_path: "https://example.org" },
    });

    expect(result.tap_action).toEqual({ action: "url", url_path: "https://example.org" });
  });
});

describe("validateConfig: invalid configuration", () => {
  it.each([null, "x", 42, undefined])(
    "rejects a config that is not an object (template behaviour): %j",
    (config) => {
      expect(messageOf(config)).toBe("Ungültige Konfiguration");
    },
  );
});

describe("validateConfig: entity", () => {
  it("AC-15: rejects a configuration without entity", () => {
    expect(messageOf({ type: CARD_TYPE })).toBe(ENTITY_MESSAGE);
  });

  it("AC-16: rejects an entity without a dot", () => {
    expect(messageOf({ entity: "temperatur" })).toBe(ENTITY_MESSAGE);
  });

  it("AC-16: rejects an empty entity string", () => {
    expect(messageOf({ entity: "" })).toBe(ENTITY_MESSAGE);
  });

  it("AC-16: rejects an entity that is not text", () => {
    expect(messageOf({ entity: 42 })).toBe(ENTITY_MESSAGE);
  });

  it("AC-16: rejects an entity with a domain but no object id", () => {
    expect(messageOf({ entity: "sensor." })).toBe(ENTITY_MESSAGE);
  });

  it("AC-16: rejects an entity with an object id but no domain", () => {
    expect(messageOf({ entity: ".temperatur" })).toBe(ENTITY_MESSAGE);
  });

  // Angepasst (ADR 0006, Karten-Spec AC-47): Die Meldung ist neutral, "Temperatursensor" entfällt.
  // Die frühere Erwartung /Temperatursensor.*sensor\./ ersetzt AC-47 (nächster describe-Block).
  it("AC-17: rejects a valid entity id from a domain other than sensor", () => {
    expect(messageOf({ entity: "light.flur" })).toMatch(/kein Sensor.*sensor\./);
  });

  it("AC-17: uses a different message than the missing-entity one for a wrong domain", () => {
    const message = messageOf({ entity: "light.flur" });

    expect(message).not.toBe("");
    expect(message).not.toBe(ENTITY_MESSAGE);
  });

  it("AC-17: reports a malformed id with the entity message, not the domain message", () => {
    expect(messageOf({ entity: "light" })).toBe(ENTITY_MESSAGE);
  });
});

describe("validateConfig: humidity sensors and neutral domain message", () => {
  it("Karten-Spec AC-46: accepts a humidity sensor id as entity", () => {
    const result = validateConfig({ type: CARD_TYPE, entity: "sensor.bad_luftfeuchtigkeit" });

    expect(result.entity).toBe("sensor.bad_luftfeuchtigkeit");
  });

  it("Karten-Spec AC-47: names the entity in the wrong-domain message", () => {
    expect(messageOf({ entity: "light.flur" })).toContain("light.flur");
  });

  it("Karten-Spec AC-47: states that the entity is not a sensor", () => {
    expect(messageOf({ entity: "light.flur" })).toContain("kein Sensor");
  });

  it("Karten-Spec AC-47: asks for an entity of the domain sensor.", () => {
    expect(messageOf({ entity: "light.flur" })).toContain("Domäne sensor.");
  });

  it("Karten-Spec AC-47: does not mention Temperatursensor in the wrong-domain message", () => {
    expect(messageOf({ entity: "light.flur" })).not.toContain("Temperatursensor");
  });
});

describe("validateConfig: entity format", () => {
  it.each(["Sensor.Bad", " sensor.bad", "sensor.a.b"])(
    "AC-16: rejects the malformed entity id %j",
    (entity) => {
      expect(messageOf({ entity })).toBe(ENTITY_MESSAGE);
    },
  );
});

describe("validateConfig: name", () => {
  it("AC-18: rejects a name that is not text", () => {
    expect(messageOf({ entity: "sensor.bad", name: 5 })).toBe("'name' muss Text sein");
  });

  it.each([
    ["an empty string", ""],
    ["a whitespace-only string", "   "],
  ])("normalizes %s to an undefined name", (_label, name) => {
    const result = validateConfig({ type: CARD_TYPE, entity: "sensor.bad", name });

    expect(result.name).toBeUndefined();
  });

  it("keeps a name with surrounding whitespace unchanged", () => {
    const result = validateConfig({ type: CARD_TYPE, entity: "sensor.bad", name: "  Bad  " });

    expect(result.name).toBe("  Bad  ");
  });
});

describe("validateConfig: tap_action", () => {
  it.each(["toggle", "call-service"])("AC-19: rejects the unsupported action %s", (action) => {
    expect(messageOf({ entity: "sensor.bad", tap_action: { action } })).not.toBe("");
  });

  it("AC-19: names all supported actions in the error message", () => {
    const message = messageOf({ entity: "sensor.bad", tap_action: { action: "toggle" } });

    for (const action of ALLOWED_ACTIONS) {
      expect(message).toContain(action);
    }
  });

  it.each([{}, null, "more-info", 42, []])(
    "AC-19: rejects the malformed tap_action %j and lists the supported actions",
    (tapAction) => {
      const message = messageOf({ entity: "sensor.bad", tap_action: tapAction });

      for (const action of ALLOWED_ACTIONS) {
        expect(message).toContain(action);
      }
    },
  );

  it("AC-19: explains the error in German", () => {
    const message = messageOf({ entity: "sensor.bad", tap_action: { action: "toggle" } });

    expect(message).toMatch(/Aktion/);
  });
});

const stateOf = (entity_id: string, device_class?: string): HassEntity => ({
  entity_id,
  state: "21",
  attributes: device_class === undefined ? {} : { device_class },
});

const hassWith = (...entities: HassEntity[]): Hass => ({
  states: Object.fromEntries(entities.map((e) => [e.entity_id, e])),
});

describe("findTemperatureEntity", () => {
  it("AC-26: returns the id of a sensor with device_class temperature", () => {
    const hass = hassWith(stateOf("sensor.wohnzimmer", "temperature"));

    expect(findTemperatureEntity(hass)).toBe("sensor.wohnzimmer");
  });

  it("AC-26: returns the first temperature sensor when there are several", () => {
    const hass = hassWith(
      stateOf("sensor.kueche", "temperature"),
      stateOf("sensor.bad", "temperature"),
    );

    expect(findTemperatureEntity(hass)).toBe("sensor.kueche");
  });

  it("AC-26: skips sensors with another device_class", () => {
    const hass = hassWith(
      stateOf("sensor.luftfeuchte", "humidity"),
      stateOf("sensor.wohnzimmer", "temperature"),
    );

    expect(findTemperatureEntity(hass)).toBe("sensor.wohnzimmer");
  });

  it("AC-26: skips sensors without any device_class even if the id says temperature", () => {
    const hass = hassWith(
      stateOf("sensor.temperatur_ohne_klasse"),
      stateOf("sensor.wohnzimmer", "temperature"),
    );

    expect(findTemperatureEntity(hass)).toBe("sensor.wohnzimmer");
  });

  it("AC-26: skips entities of other domains with device_class temperature", () => {
    const hass = hassWith(
      stateOf("climate.heizung", "temperature"),
      stateOf("input_number.soll", "temperature"),
    );

    expect(findTemperatureEntity(hass)).toBeUndefined();
  });

  it("AC-26: returns undefined when no temperature sensor exists", () => {
    const hass = hassWith(stateOf("sensor.luftfeuchte", "humidity"), stateOf("light.flur"));

    expect(findTemperatureEntity(hass)).toBeUndefined();
  });

  it("AC-26: returns undefined when hass has no states", () => {
    expect(findTemperatureEntity({ states: {} })).toBeUndefined();
  });

  it("AC-26: returns undefined when hass is missing", () => {
    expect(findTemperatureEntity(undefined)).toBeUndefined();
  });
});

describe("findSensorByDeviceClass", () => {
  it("Karten-Spec AC-51: returns the first sensor with the requested device_class", () => {
    const hass = hassWith(
      stateOf("sensor.temp", "temperature"),
      stateOf("sensor.feuchte_bad", "humidity"),
      stateOf("sensor.feuchte_kueche", "humidity"),
    );

    expect(findSensorByDeviceClass(hass, "humidity")).toBe("sensor.feuchte_bad");
  });

  it("Karten-Spec AC-51: skips entities of other domains with the requested device_class", () => {
    const hass = hassWith(stateOf("climate.heizung", "humidity"));

    expect(findSensorByDeviceClass(hass, "humidity")).toBeUndefined();
  });

  it("Karten-Spec AC-51: returns undefined when no sensor has the device_class", () => {
    const hass = hassWith(stateOf("sensor.temp", "temperature"));

    expect(findSensorByDeviceClass(hass, "humidity")).toBeUndefined();
  });

  it("Karten-Spec AC-51: returns undefined when hass is missing", () => {
    expect(findSensorByDeviceClass(undefined, "humidity")).toBeUndefined();
  });
});

describe("validateConfig: warning thresholds (Karten-Spec AC-54 to AC-58)", () => {
  const base = { type: CARD_TYPE, entity: "sensor.bad" };

  it("Karten-Spec AC-54: keeps a v1.1.0 configuration valid without thresholds", () => {
    const result = validateConfig(base);

    expect(result).toMatchObject({ entity: "sensor.bad", tap_action: { action: "more-info" } });
  });

  it("Karten-Spec AC-54: adds no threshold keys when none are configured", () => {
    const result = validateConfig(base);

    expect(result).not.toHaveProperty("warn_above");
    expect(result).not.toHaveProperty("warn_below");
  });

  it.each([60, -5.5, 0, 21.5])("Karten-Spec AC-55: passes warn_above %s through", (value) => {
    expect(validateConfig({ ...base, warn_above: value })).toMatchObject({ warn_above: value });
  });

  it.each([18, -5.5, 0, 0.25])("Karten-Spec AC-55: passes warn_below %s through", (value) => {
    expect(validateConfig({ ...base, warn_below: value })).toMatchObject({ warn_below: value });
  });

  it("Karten-Spec AC-55: accepts warn_above alone without warn_below", () => {
    const result = validateConfig({ ...base, warn_above: 60 });

    expect(result).not.toHaveProperty("warn_below");
  });

  it("Karten-Spec AC-55: accepts warn_below alone without warn_above", () => {
    const result = validateConfig({ ...base, warn_below: -5.5 });

    expect(result).not.toHaveProperty("warn_above");
  });

  it("Karten-Spec AC-55: accepts both thresholds when below is smaller than above", () => {
    const result = validateConfig({ ...base, warn_below: -10.5, warn_above: -2 });

    expect(result).toMatchObject({ warn_below: -10.5, warn_above: -2 });
  });

  const invalidValues: [string, unknown][] = [
    ["numeric string", "60"],
    ["text", "hoch"],
    ["boolean", true],
    ["object", { value: 60 }],
    ["list", [60]],
    ["NaN", Number.NaN],
    ["Infinity", Number.POSITIVE_INFINITY],
    ["whitespace-only string", "   "],
  ];

  it.each(invalidValues)(
    "Karten-Spec AC-56: rejects warn_above as %s naming the key",
    (_, value) => {
      const message = messageOf({ ...base, warn_above: value });

      expect(message).toContain("'warn_above'");
      expect(message).toContain("Zahl");
    },
  );

  it.each(invalidValues)(
    "Karten-Spec AC-56: rejects warn_below as %s naming the key",
    (_, value) => {
      const message = messageOf({ ...base, warn_below: value });

      expect(message).toContain("'warn_below'");
      expect(message).toContain("Zahl");
    },
  );

  it("Karten-Spec AC-56: uses the documented message for warn_above", () => {
    expect(messageOf({ ...base, warn_above: "60" })).toBe(
      "'warn_above' muss eine Zahl sein, z. B. warn_above: 60",
    );
  });

  it("Karten-Spec AC-56: uses the documented message for warn_below", () => {
    expect(messageOf({ ...base, warn_below: "x" })).toBe(
      "'warn_below' muss eine Zahl sein, z. B. warn_below: 18",
    );
  });

  it.each([
    [60, 60],
    [25, 20],
  ])("Karten-Spec AC-57: rejects warn_below %s with warn_above %s", (below, above) => {
    const message = messageOf({ ...base, warn_below: below, warn_above: above });

    expect(message).toBe("'warn_below' muss kleiner als 'warn_above' sein");
  });

  it("Karten-Spec AC-57: accepts warn_below just under warn_above", () => {
    expect(messageOf({ ...base, warn_below: 59.9, warn_above: 60 })).toBe("");
  });

  it.each([
    ["warn_above", ""],
    ["warn_above", null],
    ["warn_above", undefined],
    ["warn_below", ""],
    ["warn_below", null],
    ["warn_below", undefined],
  ])("Karten-Spec AC-58: treats %s = %j as not set without error", (key, value) => {
    const config = { ...base, [key]: value };

    expect(messageOf(config)).toBe("");
    expect(validateConfig(config)).not.toHaveProperty(key);
  });

  it("Karten-Spec AC-58: ignores an empty warn_below when comparing with warn_above", () => {
    expect(messageOf({ ...base, warn_below: "", warn_above: 20 })).toBe("");
  });
});
