/** HA-Version, gegen die die E2E-Tests entwickelt wurden (ADR 0004). Abweichung ergibt nur eine Warnung. */
export const EXPECTED_HA_VERSION = "2026.12.2";

export const RESOURCE_URL = "/local/cards/room-temperature-card.js";
export const RESOURCE_TYPE = "module";

export const DASHBOARD_URL_PATH = "e2e-raumtemperatur";
export const DASHBOARD_META = {
  url_path: DASHBOARD_URL_PATH,
  title: "E2E Raumtemperatur",
  mode: "storage",
  require_admin: true,
  show_in_sidebar: true,
} as const;

export const TEST_ENTITY_ID = "sensor.e2e_raumtemperatur";
export const TEST_ENTITY_STATE = {
  state: "21.5",
  attributes: {
    friendly_name: "E2E Raumtemperatur",
    device_class: "temperature",
    unit_of_measurement: "°C",
  },
} as const;

export const DEMO_TEMPERATURE_ID = "input_number.demo_temperature";
export const DEMO_TEMPERATURE_BASELINE = 21;

const CARD_TYPE = "custom:room-temperature-card";
const DEMO_SENSOR = "sensor.demo_raumtemperatur";

interface DashboardCard {
  type: string;
  entity: string;
  name?: string;
  tap_action?: Record<string, string>;
}

const card = (
  entity: string,
  extra: { name?: string; tap_action?: Record<string, string> } = {},
): DashboardCard => ({ type: CARD_TYPE, entity, ...extra });

/** Sollzustand des Dashboards; liefert bei jedem Aufruf ein neues Objekt. */
export function desiredDashboardConfig(): { views: unknown[] } {
  return {
    views: [
      {
        path: "karten",
        title: "Karten",
        type: "sections",
        sections: [
          {
            type: "grid",
            cards: [
              card(DEMO_SENSOR),
              card(DEMO_SENSOR, {
                name: "Bad",
                tap_action: { action: "navigate", navigation_path: `/${DASHBOARD_URL_PATH}/ziel` },
              }),
              card(DEMO_SENSOR, {
                name: "Link",
                tap_action: { action: "url", url_path: "https://example.org" },
              }),
              card(DEMO_SENSOR, { name: "Ohne Aktion", tap_action: { action: "none" } }),
              card("sensor.gibt_es_nicht"),
              card(TEST_ENTITY_ID),
            ],
          },
        ],
      },
      { path: "ziel", title: "Ziel", type: "sections", sections: [] },
      {
        path: "breite",
        title: "Breite",
        type: "panel",
        cards: [
          card(DEMO_SENSOR, {
            name: "Ein sehr langer Name für die Raumtemperatur-Karte in der Panel-Ansicht",
          }),
        ],
      },
    ],
  };
}
