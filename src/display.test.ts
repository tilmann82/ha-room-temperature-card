import { describe, expect, it } from "vitest";
import { computeView, formatTemperature, resolveNumberLocale } from "./display";
import type { Hass, HassEntity, HassLocale, RoomTemperatureCardConfig } from "./types";

const ENTITY_ID = "sensor.wohnzimmer_temperatur";

const DE: HassLocale = { language: "de", number_format: "language" };

const makeHass = (
  entity: Partial<HassEntity> & { attributes?: HassEntity["attributes"] },
  locale: HassLocale = DE,
): Hass => ({
  locale,
  states: {
    [ENTITY_ID]: {
      entity_id: ENTITY_ID,
      state: "21",
      attributes: { friendly_name: "Wohnzimmer", unit_of_measurement: "°C" },
      ...entity,
    },
  },
});

const makeConfig = (
  overrides: Partial<RoomTemperatureCardConfig> = {},
): RoomTemperatureCardConfig => ({
  type: "custom:room-temperature-card",
  entity: ENTITY_ID,
  ...overrides,
});

const stateView = (
  state: string,
  attributes: HassEntity["attributes"] = { unit_of_measurement: "°C" },
  locale = DE,
) => computeView(makeConfig(), makeHass({ state, attributes }, locale));

const normalizeSpaces = (text: string): string => text.replace(/\s/g, " ");
const normalizeMinus = (text: string): string => text.replace("−", "-");

describe("formatTemperature", () => {
  it("AC-1: rounds 21.46 to one decimal with a decimal comma in de", () => {
    expect(formatTemperature(21.46, resolveNumberLocale(makeHass({}, DE)))).toBe("21,5");
  });

  it("AC-4: pads an integer to exactly one decimal place", () => {
    expect(formatTemperature(21, resolveNumberLocale(makeHass({}, DE)))).toBe("21,0");
  });

  it("AC-5: keeps the sign of a negative value", () => {
    const text = normalizeMinus(formatTemperature(-3.04, resolveNumberLocale(makeHass({}, DE))));

    expect(text).toBe("-3,0");
  });

  it("AC-5: keeps the sign of a small negative value that rounds to zero", () => {
    const text = normalizeMinus(formatTemperature(-0.04, resolveNumberLocale(makeHass({}, DE))));

    expect(text).toBe("-0,0");
  });

  it("AC-4: rounds 21.45 up to 21,5", () => {
    expect(formatTemperature(21.45, resolveNumberLocale(makeHass({}, DE)))).toBe("21,5");
  });

  it("AC-4: rounds 21.55 up to 21,6", () => {
    expect(formatTemperature(21.55, resolveNumberLocale(makeHass({}, DE)))).toBe("21,6");
  });

  it("AC-4: groups thousands of a large value in de", () => {
    expect(formatTemperature(1234.5, resolveNumberLocale(makeHass({}, DE)))).toBe("1.234,5");
  });
});

describe("resolveNumberLocale", () => {
  const format = (locale: HassLocale, value = 1234.5): string =>
    normalizeSpaces(formatTemperature(value, resolveNumberLocale(makeHass({}, locale))));

  it("AC-1: language uses the language of hass.locale (en)", () => {
    expect(format({ language: "en", number_format: "language" })).toBe("1,234.5");
  });

  it("AC-1: language uses the language of hass.locale (de)", () => {
    expect(format({ language: "de", number_format: "language" })).toBe("1.234,5");
  });

  it("AC-1: language uses the language of hass.locale (fr)", () => {
    expect(format({ language: "fr", number_format: "language" })).toBe("1 234,5");
  });

  it("AC-1: comma_decimal formats like en regardless of language", () => {
    expect(format({ language: "de", number_format: "comma_decimal" })).toBe("1,234.5");
  });

  it("AC-1: decimal_comma formats like de regardless of language", () => {
    expect(format({ language: "en", number_format: "decimal_comma" })).toBe("1.234,5");
  });

  it("AC-1: space_comma formats like fr regardless of language", () => {
    expect(format({ language: "en", number_format: "space_comma" })).toBe("1 234,5");
  });

  it("AC-4: none renders without grouping and keeps the decimal separator of the language (de)", () => {
    expect(format({ language: "de", number_format: "none" })).toBe("1234,5");
  });

  it("AC-4: none renders without grouping and keeps the decimal separator of the language (en)", () => {
    expect(format({ language: "en", number_format: "none" })).toBe("1234.5");
  });

  it("AC-1: system uses the runtime locale", () => {
    const expected = new Intl.NumberFormat(undefined, {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    }).format(1234.5);

    expect(format({ language: "fr", number_format: "system" })).toBe(normalizeSpaces(expected));
  });

  it("AC-4: follows the locale convention for grouping of four-digit numbers", () => {
    expect(format({ language: "es", number_format: "language" })).toBe("1234,5");
  });

  it("AC-1: falls back to hass.language when hass.locale is missing", () => {
    const hass: Hass = { states: {}, language: "en" };

    expect(formatTemperature(1234.5, resolveNumberLocale(hass))).toBe("1,234.5");
  });

  it("AC-1: falls back to de when neither hass.locale nor hass.language exist", () => {
    const hass: Hass = { states: {} };

    expect(formatTemperature(1234.5, resolveNumberLocale(hass))).toBe("1.234,5");
  });
});

describe("computeView: value", () => {
  it("AC-1: shows title, rounded value and unit of a valid entity", () => {
    const view = computeView(makeConfig(), makeHass({ state: "21.46" }));

    expect(view).toMatchObject({ kind: "value", title: "Wohnzimmer", value: "21,5", unit: "°C" });
  });

  it("AC-1: composes the accessible label from title, value and unit", () => {
    const view = computeView(makeConfig(), makeHass({ state: "21.46" }));

    expect(view.accessibleLabel).toBe("Wohnzimmer, 21,5 °C");
  });

  it("AC-1: formats the value with the English locale when configured", () => {
    const view = computeView(
      makeConfig(),
      makeHass({ state: "21.46" }, { language: "en", number_format: "language" }),
    );

    expect(view.value).toBe("21.5");
  });

  it("AC-2: configured name overrides the friendly name", () => {
    const view = computeView(makeConfig({ name: "Bad" }), makeHass({ state: "21" }));

    expect(view.title).toBe("Bad");
  });

  it("AC-2: configured name is used in the accessible label", () => {
    const view = computeView(makeConfig({ name: "Bad" }), makeHass({ state: "21" }));

    expect(view.accessibleLabel).toBe("Bad, 21,0 °C");
  });

  it("AC-3: falls back to the entity id when there is no friendly name and no name", () => {
    const view = stateView("21");

    expect(view.title).toBe(ENTITY_ID);
  });

  it("AC-3: friendly name wins over the entity id when no name is configured", () => {
    const view = stateView("21", { friendly_name: "Küche", unit_of_measurement: "°C" });

    expect(view.title).toBe("Küche");
  });

  it("AC-4: shows exactly one decimal place for an integer state", () => {
    expect(stateView("21").value).toBe("21,0");
  });

  it("AC-4: rounds 21.45 up", () => {
    expect(stateView("21.45").value).toBe("21,5");
  });

  it("AC-4: rounds 21.55 up", () => {
    expect(stateView("21.55").value).toBe("21,6");
  });

  it("AC-4: shows a large value with grouping according to the locale", () => {
    expect(stateView("1234.5").value).toBe("1.234,5");
  });

  it("AC-5: keeps the sign of a negative value", () => {
    expect(normalizeMinus(stateView("-3.04").value ?? "")).toBe("-3,0");
  });

  it("AC-5: shows -0,0 for a small negative value", () => {
    expect(normalizeMinus(stateView("-0.04").value ?? "")).toBe("-0,0");
  });

  it("AC-6: keeps the unit °F without conversion", () => {
    const view = stateView("70.2", { friendly_name: "Keller", unit_of_measurement: "°F" });

    expect(view).toMatchObject({ kind: "value", value: "70,2", unit: "°F" });
  });

  it("AC-6: includes the unchanged unit in the accessible label", () => {
    const view = stateView("70.2", { friendly_name: "Keller", unit_of_measurement: "°F" });

    expect(view.accessibleLabel).toBe("Keller, 70,2 °F");
  });

  it("AC-7: shows only the number in the accessible label when there is no unit", () => {
    const view = stateView("21", { friendly_name: "Flur" });

    expect(view.accessibleLabel).toBe("Flur, 21,0");
  });

  it("AC-7: shows the number without placeholder text when there is no unit", () => {
    const view = stateView("21", { friendly_name: "Flur" });

    expect(view).toMatchObject({ kind: "value", value: "21,0" });
  });

  it.each(["abc", "", "   ", "Infinity", "NaN"])(
    "AC-12: does not treat the state %j as a value",
    (state) => {
      expect(stateView(state).kind).toBe("invalid");
    },
  );

  it("AC-12: accepts a state with surrounding whitespace as a number", () => {
    expect(stateView(" 21.5 ")).toMatchObject({ kind: "value", value: "21,5" });
  });
});

describe("computeView: unavailable", () => {
  it("AC-9: reports kind unavailable for the state unavailable", () => {
    expect(stateView("unavailable").kind).toBe("unavailable");
  });

  it("AC-9: keeps the title of the entity for the state unavailable", () => {
    const view = computeView(makeConfig(), makeHass({ state: "unavailable" }));

    expect(view.title).toBe("Wohnzimmer");
  });

  it("AC-9: shows no value for the state unavailable", () => {
    const view = stateView("unavailable");

    expect(view.value).toBeUndefined();
  });

  it("AC-9: shows no unit for the state unavailable", () => {
    const view = stateView("unavailable");

    expect(view.unit).toBeUndefined();
  });

  it("AC-9: announces title and the text nicht verfügbar in the accessible label", () => {
    const view = computeView(makeConfig(), makeHass({ state: "unavailable" }));

    expect(view.accessibleLabel).toBe("Wohnzimmer, nicht verfügbar");
  });

  it("AC-9: uses the configured name as title for the state unavailable", () => {
    const view = computeView(makeConfig({ name: "Bad" }), makeHass({ state: "unavailable" }));

    expect(view.accessibleLabel).toBe("Bad, nicht verfügbar");
  });

  it("AC-10: reports kind unavailable for the state unknown", () => {
    expect(stateView("unknown").kind).toBe("unavailable");
  });

  it("AC-10: produces the same view for unknown as for unavailable", () => {
    expect(stateView("unknown")).toEqual(stateView("unavailable"));
  });
});

describe("computeView: missing entity", () => {
  const missingEntityView = (config = makeConfig()) =>
    computeView(config, { locale: DE, states: {} });

  it("AC-11: reports kind unavailable when the entity does not exist", () => {
    expect(missingEntityView().kind).toBe("unavailable");
  });

  it("AC-11: uses the entity id as title when the entity does not exist", () => {
    expect(missingEntityView().title).toBe(ENTITY_ID);
  });

  it("AC-11: announces entity id and nicht verfügbar in the accessible label", () => {
    expect(missingEntityView().accessibleLabel).toBe(`${ENTITY_ID}, nicht verfügbar`);
  });

  it("AC-11: prefers the configured name over the entity id when the entity does not exist", () => {
    expect(missingEntityView(makeConfig({ name: "Bad" })).title).toBe("Bad");
  });

  it("AC-11: shows no value when the entity does not exist", () => {
    expect(missingEntityView().value).toBeUndefined();
  });
});

describe("computeView: no hass", () => {
  it("AC-14: does not throw when hass is undefined", () => {
    expect(() => computeView(makeConfig(), undefined)).not.toThrow();
  });

  it("AC-14: reports kind unavailable when hass is undefined", () => {
    expect(computeView(makeConfig(), undefined).kind).toBe("unavailable");
  });

  it("AC-14: uses the entity id as title when hass is undefined", () => {
    expect(computeView(makeConfig(), undefined).title).toBe(ENTITY_ID);
  });

  it("AC-14: shows no value when hass is undefined", () => {
    expect(computeView(makeConfig(), undefined).value).toBeUndefined();
  });

  it("AC-14: does not throw when hass has no states yet", () => {
    const hass: Hass = { states: {} };

    expect(() => computeView(makeConfig(), hass)).not.toThrow();
  });
});

describe("computeView humidity (Karten-Spec AC-39 to AC-45, AC-48)", () => {
  const humidity = (state: string, unit: string | null = "%", extra = {}) =>
    stateView(state, {
      friendly_name: "Wohnzimmer",
      device_class: "humidity",
      ...(unit === null ? {} : { unit_of_measurement: unit }),
      ...extra,
    });

  it("Karten-Spec AC-39: shows title, value and unit of a humidity sensor", () => {
    expect(humidity("49.1")).toMatchObject({
      kind: "value",
      title: "Wohnzimmer",
      value: "49,1",
      unit: "%",
    });
  });

  it.each([
    ["66.25", "66,3"],
    ["50", "50,0"],
    ["100", "100,0"],
  ])("Karten-Spec AC-40: formats humidity %s as %s", (state, expected) => {
    expect(humidity(state).value).toBe(expected);
  });

  it.each(["unavailable", "unknown"])(
    "Karten-Spec AC-41: humidity state %s is unavailable without a measurement in the label",
    (state) => {
      const view = humidity(state);

      expect(view).toMatchObject({ kind: "unavailable" });
      expect(view.accessibleLabel).toBe("Wohnzimmer, nicht verfügbar");
    },
  );

  it("Karten-Spec AC-41: a non-numeric humidity state is invalid without a measurement in the label", () => {
    const view = humidity("abc");

    expect(view.kind).toBe("invalid");
    expect(view.accessibleLabel).toBe("Wohnzimmer, ungültiger Wert");
  });

  it("Karten-Spec AC-41: a missing humidity entity is unavailable with the entity id as title", () => {
    const view = computeView(makeConfig(), { locale: DE, states: {} });

    expect(view.accessibleLabel).toBe(`${ENTITY_ID}, nicht verfügbar`);
  });

  it("Karten-Spec AC-42: shows only the number without a unit", () => {
    expect(humidity("49.1", null).unit).toBeUndefined();
  });

  it("Karten-Spec AC-44: names the measurement in the accessible label", () => {
    expect(humidity("49.1").accessibleLabel).toBe("Wohnzimmer, Luftfeuchtigkeit 49,1 %");
  });

  it("Karten-Spec AC-44: names the measurement in the label without a unit", () => {
    expect(humidity("49.1", null).accessibleLabel).toBe("Wohnzimmer, Luftfeuchtigkeit 49,1");
  });

  it("Karten-Spec AC-44: uses the configured name in the humidity label", () => {
    const view = computeView(
      makeConfig({ name: "Bad" }),
      makeHass({
        state: "49.1",
        attributes: { device_class: "humidity", unit_of_measurement: "%" },
      }),
    );

    expect(view.accessibleLabel).toBe("Bad, Luftfeuchtigkeit 49,1 %");
  });

  it("Karten-Spec AC-45: keeps the temperature label unchanged", () => {
    const view = stateView("21.46", {
      friendly_name: "Wohnzimmer",
      device_class: "temperature",
      unit_of_measurement: "°C",
    });

    expect(view.accessibleLabel).toBe("Wohnzimmer, 21,5 °C");
  });

  it("Karten-Spec AC-45: keeps the label unchanged without device_class", () => {
    const view = stateView("21.46", { friendly_name: "Wohnzimmer", unit_of_measurement: "°C" });

    expect(view.accessibleLabel).toBe("Wohnzimmer, 21,5 °C");
  });

  it.each([["pressure"], ["toString"], ["constructor"], [42]])(
    "Karten-Spec AC-45/48: device_class %s gets no measurement label",
    (deviceClass) => {
      const view = stateView("1013.25", {
        friendly_name: "Wohnzimmer",
        device_class: deviceClass,
        unit_of_measurement: "hPa",
      });

      expect(view.accessibleLabel).toBe("Wohnzimmer, 1.013,3 hPa");
    },
  );

  it("Karten-Spec AC-48: shows a pressure sensor like in v1.0.3", () => {
    const view = stateView("1013.25", {
      friendly_name: "Wohnzimmer",
      device_class: "pressure",
      unit_of_measurement: "hPa",
    });

    expect(view).toMatchObject({ kind: "value", value: "1.013,3", unit: "hPa" });
  });
});

describe("computeView warning (v1.2.0)", () => {
  const warnView = (
    state: string,
    limits: Partial<RoomTemperatureCardConfig>,
    attributes: HassEntity["attributes"] = {
      friendly_name: "Wohnzimmer",
      unit_of_measurement: "°C",
    },
  ) => computeView(makeConfig(limits), makeHass({ state, attributes }));

  const humidity: HassEntity["attributes"] = {
    friendly_name: "Wohnzimmer",
    device_class: "humidity",
    unit_of_measurement: "%",
  };

  it("AC-54: has no warning without limits for an extreme value", () => {
    expect(warnView("999", {}).warning).toBeUndefined();
  });

  it("AC-54: keeps the v1.1.0 accessible label without limits", () => {
    expect(warnView("72", {}, humidity).accessibleLabel).toBe(
      "Wohnzimmer, Luftfeuchtigkeit 72,0 %",
    );
  });

  it("AC-59: warns high when the value is above warn_above", () => {
    const view = warnView("72", { warn_above: 60 }, humidity);

    expect(view).toMatchObject({ kind: "value", value: "72,0", unit: "%", warning: "high" });
  });

  it("AC-60: warns low when the value is below warn_below", () => {
    const view = warnView("16.5", { warn_below: 18 });

    expect(view).toMatchObject({ kind: "value", value: "16,5", unit: "°C", warning: "low" });
  });

  it.each([
    ["60", { warn_above: 60 }, "60,0"],
    ["60.04", { warn_above: 60 }, "60,0"],
    ["18", { warn_below: 18 }, "18,0"],
    ["17.96", { warn_below: 18 }, "18,0"],
    ["-17.95", { warn_below: -18 }, "-18,0"],
    ["-0.04", { warn_below: 0 }, "-0,0"],
  ])(
    "AC-61: shows no warning for state %s with %j (displayed %s equals limit)",
    (state, limits, displayed) => {
      const view = warnView(state, limits);

      expect({ value: view.value, warning: view.warning }).toEqual({
        value: displayed,
        warning: undefined,
      });
    },
  );

  it("AC-61: warns high for 60.05 displayed as 60,1 with warn_above 60", () => {
    const view = warnView("60.05", { warn_above: 60 });

    expect(view).toMatchObject({ value: "60,1", warning: "high" });
  });

  it("AC-61: warns high for 60.06 displayed as 60,1 with warn_above 60", () => {
    const view = warnView("60.06", { warn_above: 60 });

    expect(view).toMatchObject({ value: "60,1", warning: "high" });
  });

  it("AC-61: warns low for 17.94 displayed as 17,9 with warn_below 18", () => {
    const view = warnView("17.94", { warn_below: 18 });

    expect(view).toMatchObject({ value: "17,9", warning: "low" });
  });

  it("AC-61: warns low for -17.95 displayed as -18,0 (rounded away from zero) with warn_below -17.9", () => {
    const view = warnView("-17.95", { warn_below: -17.9 });

    expect(view).toMatchObject({ value: "-18,0", warning: "low" });
  });

  it.each(["18", "21.5", "24"])("AC-62: has no warning for %s between the limits", (state) => {
    expect(warnView(state, { warn_below: 18, warn_above: 24 }).warning).toBeUndefined();
  });

  it("AC-62: keeps the plain accessible label between the limits", () => {
    const view = warnView("21.5", { warn_below: 18, warn_above: 24 });

    expect(view.accessibleLabel).toBe("Wohnzimmer, 21,5 °C");
  });

  it.each(["unavailable", "unknown", "abc"])("AC-63: has no warning for state %s", (state) => {
    const view = warnView(state, { warn_above: 60, warn_below: 18 });

    expect(view.warning).toBeUndefined();
  });

  it("AC-63: keeps the unavailable label for an unavailable entity", () => {
    const view = warnView("unavailable", { warn_above: 60 });

    expect(view.accessibleLabel).toBe("Wohnzimmer, nicht verfügbar");
  });

  it("AC-63: keeps the invalid label for a non numeric state", () => {
    const view = warnView("abc", { warn_above: 60 });

    expect(view.accessibleLabel).toBe("Wohnzimmer, ungültiger Wert");
  });

  it("AC-63: has no warning for a missing entity", () => {
    const view = computeView(makeConfig({ entity: "sensor.fehlt", warn_above: 60 }), makeHass({}));

    expect(view.warning).toBeUndefined();
  });

  it("AC-63: has no warning without hass data", () => {
    expect(computeView(makeConfig({ warn_above: 60 }), undefined).warning).toBeUndefined();
  });

  it("AC-65: warns for a sensor without device_class", () => {
    const view = warnView("72", { warn_above: 60 }, { friendly_name: "Wohnzimmer" });

    expect(view.warning).toBe("high");
  });

  it("AC-65: warns for a pressure sensor", () => {
    const view = warnView(
      "1030",
      { warn_above: 1020 },
      { friendly_name: "Wohnzimmer", device_class: "pressure", unit_of_measurement: "hPa" },
    );

    expect(view.warning).toBe("high");
  });

  it("AC-66: appends hoch to the humidity label", () => {
    const view = warnView("72", { warn_above: 60 }, humidity);

    expect(view.accessibleLabel).toBe("Wohnzimmer, Luftfeuchtigkeit 72,0 %, hoch");
  });

  it("AC-66: appends niedrig to the temperature label", () => {
    const view = warnView("16.5", { warn_below: 18 });

    expect(view.accessibleLabel).toBe("Wohnzimmer, 16,5 °C, niedrig");
  });

  it("AC-66: appends hoch to the label of a value without unit", () => {
    const view = warnView("72", { warn_above: 60 }, { friendly_name: "Wohnzimmer" });

    expect(view.accessibleLabel).toBe("Wohnzimmer, 72,0, hoch");
  });
});
