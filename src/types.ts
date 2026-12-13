/** Minimaler Ausschnitt des Home-Assistant-Frontend-Typs `hass`, den diese Karte braucht. */
export interface HassEntity {
  entity_id: string;
  state: string;
  attributes: {
    friendly_name?: string;
    unit_of_measurement?: string;
    [key: string]: unknown;
  };
}

export type NumberFormatSetting =
  "language" | "system" | "comma_decimal" | "decimal_comma" | "space_comma" | "none";

export interface HassLocale {
  language: string;
  number_format: NumberFormatSetting;
}

export interface Hass {
  states: Record<string, HassEntity>;
  language?: string;
  locale?: HassLocale;
}

export type TapAction =
  | { action: "more-info" }
  | { action: "navigate"; navigation_path?: string }
  | { action: "url"; url_path?: string }
  | { action: "none" };

export interface RoomTemperatureCardConfig {
  type: string;
  entity: string;
  name?: string;
  tap_action?: TapAction;
  warn_above?: number;
  warn_below?: number;
}

declare global {
  interface Window {
    customCards?: Array<{ type: string; name: string; description?: string; preview?: boolean }>;
  }
}
