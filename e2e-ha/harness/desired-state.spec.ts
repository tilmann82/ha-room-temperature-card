import { expect, test } from "@playwright/test";
import type * as DesiredState from "../support/desired-state";

// Harness tests for the desired state of the HA instance (ADR 0004, table "Sollzustand").
// Covers AC-6 (dashboard, resource and test entity as described, navigate target) and AC-7 (the old
// target path /dashboard-e2e/ziel is gone).
//
// Contract the tests pin down (e2e-ha/support/desired-state.ts, next to EXPECTED_HA_VERSION):
//   RESOURCE_URL = "/local/cards/room-temperature-card.js", RESOURCE_TYPE = "module"
//   DASHBOARD_URL_PATH = "e2e-raumtemperatur"
//   DASHBOARD_META = { url_path, title: "E2E Raumtemperatur", mode: "storage",
//                      require_admin: true, show_in_sidebar: true }
//   desiredDashboardConfig() -> { views: View[] }, a new object on every call
//     View "karten": type "sections", one section of type "grid" with six cards in this order:
//       sensor.demo_raumtemperatur | name Bad + navigate /e2e-raumtemperatur/ziel |
//       name Link + url https://example.org | name "Ohne Aktion" + none |
//       sensor.gibt_es_nicht | sensor.e2e_raumtemperatur
//       (every card: { type: "custom:room-temperature-card", entity, name?, tap_action? })
//     View "ziel": empty (no cards, no sections)
//     View "breite": type "panel", one card for sensor.demo_raumtemperatur with a long name
//   TEST_ENTITY_ID = "sensor.e2e_raumtemperatur"
//   TEST_ENTITY_STATE = { state: "21.5", attributes: { friendly_name: "E2E Raumtemperatur",
//                         device_class: "temperature", unit_of_measurement: "°C" } }
//   DEMO_TEMPERATURE_ID = "input_number.demo_temperature", DEMO_TEMPERATURE_BASELINE = 21

let state: typeof DesiredState;
test.beforeAll(async () => {
  state = await import("../support/desired-state");
});

interface Card {
  type?: string;
  entity?: string;
  name?: string;
  tap_action?: { action?: string; navigation_path?: string; url_path?: string };
}
interface View {
  path?: string;
  type?: string;
  cards?: Card[];
  sections?: Array<{ type?: string; cards?: Card[] }>;
}

function views(): View[] {
  return (state.desiredDashboardConfig() as { views: View[] }).views;
}
function view(path: string): View | undefined {
  return views().find((candidate) => candidate.path === path);
}
function kartenCards(): Card[] {
  return view("karten")?.sections?.[0]?.cards ?? [];
}

test.describe("AC-6: constants of the desired state", () => {
  test("AC-6: the resource is the card module under /local/cards", () => {
    expect([state.RESOURCE_URL, state.RESOURCE_TYPE]).toEqual([
      "/local/cards/room-temperature-card.js",
      "module",
    ]);
  });

  test("AC-6: the dashboard has the url path e2e-raumtemperatur", () => {
    expect(state.DASHBOARD_URL_PATH).toBe("e2e-raumtemperatur");
  });

  test("AC-6: the dashboard metadata is a storage dashboard for admins in the sidebar", () => {
    expect(state.DASHBOARD_META).toEqual({
      url_path: "e2e-raumtemperatur",
      title: "E2E Raumtemperatur",
      mode: "storage",
      require_admin: true,
      show_in_sidebar: true,
    });
  });

  test("AC-6: the test entity has its base state and attributes", () => {
    expect([state.TEST_ENTITY_ID, state.TEST_ENTITY_STATE]).toEqual([
      "sensor.e2e_raumtemperatur",
      {
        state: "21.5",
        attributes: {
          friendly_name: "E2E Raumtemperatur",
          device_class: "temperature",
          unit_of_measurement: "°C",
        },
      },
    ]);
  });

  test("AC-6: the demo temperature baseline is 21", () => {
    expect([state.DEMO_TEMPERATURE_ID, state.DEMO_TEMPERATURE_BASELINE]).toEqual([
      "input_number.demo_temperature",
      21,
    ]);
  });
});

test.describe("AC-6: dashboard configuration", () => {
  test("AC-6: the views are karten, ziel and breite", () => {
    expect(views().map((candidate) => candidate.path)).toEqual(["karten", "ziel", "breite"]);
  });

  test("AC-6: karten is a sections view with exactly one grid section", () => {
    const karten = view("karten");

    expect(karten?.type).toBe("sections");
    expect(karten?.sections?.map((section) => section.type)).toEqual(["grid"]);
  });

  test("AC-6: karten holds six cards of the room temperature card", () => {
    expect(kartenCards().map((card) => card.type)).toEqual(
      Array(6).fill("custom:room-temperature-card"),
    );
  });

  test("AC-6: the cards use the entities in the specified order", () => {
    expect(kartenCards().map((card) => card.entity)).toEqual([
      "sensor.demo_raumtemperatur",
      "sensor.demo_raumtemperatur",
      "sensor.demo_raumtemperatur",
      "sensor.demo_raumtemperatur",
      "sensor.gibt_es_nicht",
      "sensor.e2e_raumtemperatur",
    ]);
  });

  test("AC-6: the card Bad navigates to /e2e-raumtemperatur/ziel", () => {
    const bad = kartenCards().find((card) => card.name === "Bad");

    expect(bad?.tap_action).toEqual({
      action: "navigate",
      navigation_path: "/e2e-raumtemperatur/ziel",
    });
  });

  test("AC-6: the card Link opens https://example.org", () => {
    const link = kartenCards().find((card) => card.name === "Link");

    expect(link?.tap_action).toEqual({ action: "url", url_path: "https://example.org" });
  });

  test("AC-6: the card Ohne Aktion has the action none", () => {
    const none = kartenCards().find((card) => card.name === "Ohne Aktion");

    expect(none?.tap_action).toEqual({ action: "none" });
  });

  test("AC-6: the view ziel is empty", () => {
    const ziel = view("ziel");

    expect(ziel?.cards ?? []).toEqual([]);
    expect(ziel?.sections ?? []).toEqual([]);
  });

  test("AC-6: the view breite is a panel with one card and a long name", () => {
    const breite = view("breite");

    expect(breite?.type).toBe("panel");
    expect(breite?.cards).toHaveLength(1);
    expect((breite?.cards?.[0]?.name ?? "").length).toBeGreaterThan(40);
  });

  test("AC-7: the old target path /dashboard-e2e/ziel does not occur", () => {
    expect(JSON.stringify(state.desiredDashboardConfig())).not.toContain("/dashboard-e2e/");
  });

  test("AC-7: every call returns a fresh object", () => {
    const first = state.desiredDashboardConfig() as { views: View[] };
    first.views.length = 0;

    expect(views()).toHaveLength(3);
  });
});
