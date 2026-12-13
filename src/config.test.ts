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
