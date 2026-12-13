import { expect, test } from "@playwright/test";
import { parseEntityFromYaml, readDashboardConfig } from "../support/card-picker";
import { DASHBOARD_URL_PATH } from "../support/desired-state";
import type { HaClient } from "../support/ha-client";

// Harness test for the pure parts of e2e-ha/support/card-picker.ts (ADR 0004, group F, AC-20 to AC-22).
// The browser-driving helpers are covered by the real run against the HA instance.

test.describe("parseEntityFromYaml", () => {
  test("AC-21: reads the entity of a card configuration", () => {
    const yaml = "type: custom:room-temperature-card\nentity: sensor.demo_raumtemperatur\n\n";

    expect(parseEntityFromYaml(yaml)).toBe("sensor.demo_raumtemperatur");
  });

  test("AC-21: reads a quoted entity", () => {
    expect(parseEntityFromYaml('type: x\nentity: "sensor.a_b"\n')).toBe("sensor.a_b");
  });

  test("AC-21: returns undefined when no entity line exists", () => {
    expect(parseEntityFromYaml("type: custom:room-temperature-card\n")).toBeUndefined();
  });

  test("AC-21: ignores an entity key that is nested deeper", () => {
    expect(parseEntityFromYaml("type: x\ntap_action:\n  entity: light.kitchen\n")).toBeUndefined();
  });
});

test.describe("readDashboardConfig", () => {
  function fakeClient(calls: Record<string, unknown>[], result: unknown): HaClient {
    return {
      rest: () => Promise.reject(new Error("not expected")),
      currentUser: () => Promise.reject(new Error("not expected")),
      callWs: async (message) => {
        calls.push(message);
        return result;
      },
    };
  }

  test("AC-22: asks for lovelace/config of the test dashboard and returns the result", async () => {
    const calls: Record<string, unknown>[] = [];
    const config = { views: [] };

    const result = await readDashboardConfig(fakeClient(calls, config));

    expect(result).toBe(config);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ type: "lovelace/config", url_path: DASHBOARD_URL_PATH });
  });

  test("AC-22: reading never asks HA to force a reload or save anything", async () => {
    const calls: Record<string, unknown>[] = [];

    await readDashboardConfig(fakeClient(calls, {}));

    expect(calls[0]?.force).not.toBe(true);
    expect(String(calls[0]?.type)).not.toContain("save");
  });
});
