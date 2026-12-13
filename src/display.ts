import type { Hass, NumberFormatSetting, RoomTemperatureCardConfig } from "./types";

/** Opaque result of `resolveNumberLocale`, to be passed to `formatTemperature`. */
export interface NumberLocale {
  locale: string | undefined;
  useGrouping: boolean;
}

export interface CardView {
  title: string;
  kind: "value" | "unavailable" | "invalid";
  value?: string;
  unit?: string;
  warning?: "high" | "low";
  accessibleLabel: string;
}

const DEFAULT_LANGUAGE = "de";

export const UNAVAILABLE_TEXT = "nicht verfügbar";
export const INVALID_TEXT = "ungültiger Wert";

const UNAVAILABLE_STATES = ["unavailable", "unknown"];

/** Fixed locales emulating the Home-Assistant number formats that override the language. */
const FORMAT_LOCALES: Partial<Record<NumberFormatSetting, string>> = {
  comma_decimal: "en",
  decimal_comma: "de",
  space_comma: "fr",
};

export function resolveNumberLocale(hass: Hass | undefined): NumberLocale {
  const language = hass?.locale?.language ?? hass?.language ?? DEFAULT_LANGUAGE;
  const setting = hass?.locale?.number_format ?? "language";

  if (setting === "system") {
    return { locale: undefined, useGrouping: true };
  }
  if (setting === "none") {
    return { locale: language, useGrouping: false };
  }
  return { locale: FORMAT_LOCALES[setting] ?? language, useGrouping: true };
}

export function formatTemperature(value: number, numberLocale: NumberLocale): string {
  return new Intl.NumberFormat(numberLocale.locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
    ...(numberLocale.useGrouping ? {} : { useGrouping: false }),
  }).format(value);
}

/** Spoken name of the measurement, keyed by `device_class`. Temperature stays unnamed. */
const MEASUREMENT_LABELS: Record<string, string> = {
  humidity: "Luftfeuchtigkeit",
};

function measurementLabel(deviceClass: unknown): string | undefined {
  if (typeof deviceClass !== "string" || !Object.hasOwn(MEASUREMENT_LABELS, deviceClass)) {
    return undefined;
  }
  return MEASUREMENT_LABELS[deviceClass];
}

function parseNumber(state: string): number | undefined {
  if (state.trim() === "") {
    return undefined;
  }
  const parsed = Number(state);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export const WARNING_TEXT = { high: "hoch", low: "niedrig" } as const;

/** Rounds like the display (one decimal, same as `formatTemperature`), locale independent. */
function roundToDisplay(value: number): number {
  return Number(
    new Intl.NumberFormat("en", {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
      useGrouping: false,
    }).format(value),
  );
}

function computeWarning(number: number, config: RoomTemperatureCardConfig): CardView["warning"] {
  const { warn_above, warn_below } = config;
  if (warn_above === undefined && warn_below === undefined) {
    return undefined;
  }
  const shown = roundToDisplay(number);
  if (warn_above !== undefined && shown > warn_above) {
    return "high";
  }
  if (warn_below !== undefined && shown < warn_below) {
    return "low";
  }
  return undefined;
}

export function computeView(config: RoomTemperatureCardConfig, hass: Hass | undefined): CardView {
  const entity = hass?.states[config.entity];
  const title = config.name ?? entity?.attributes.friendly_name ?? config.entity;

  if (entity === undefined || UNAVAILABLE_STATES.includes(entity.state)) {
    return { title, kind: "unavailable", accessibleLabel: `${title}, ${UNAVAILABLE_TEXT}` };
  }

  const number = parseNumber(entity.state);
  if (number === undefined) {
    return { title, kind: "invalid", accessibleLabel: `${title}, ${INVALID_TEXT}` };
  }

  const value = formatTemperature(number, resolveNumberLocale(hass));
  const unit = entity.attributes.unit_of_measurement;
  const text = unit ? `${value} ${unit}` : value;

  const measurement = measurementLabel(entity.attributes.device_class);
  const prefix = measurement ? `${measurement} ` : "";

  const warning = computeWarning(number, config);
  const suffix = warning ? `, ${WARNING_TEXT[warning]}` : "";

  return {
    title,
    kind: "value",
    value,
    unit,
    ...(warning && { warning }),
    accessibleLabel: `${title}, ${prefix}${text}${suffix}`,
  };
}
