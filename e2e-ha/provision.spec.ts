import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { BUILD_FILE, deploy } from "./support/deploy";
import {
  DASHBOARD_URL_PATH,
  DEMO_TEMPERATURE_BASELINE,
  DEMO_TEMPERATURE_ID,
  desiredDashboardConfig,
  RESOURCE_TYPE,
  RESOURCE_URL,
  TEST_ENTITY_ID,
  TEST_ENTITY_STATE,
} from "./support/desired-state";
import { readHaEnv } from "./support/env";
import { createHaClient, type HaClient } from "./support/ha-client";
import { provision } from "./support/provision";

// Project `ha`, without browser (ADR 0004, test strategy): the state after the setup equals the
// desired state, the counter-check (old target path, duplicate resource, provision again) and the
// served build equals dist/ (raw text). Covers AC-6, AC-7 and AC-8 against the real instance.

// Import contract: `deploy` and `BUILD_FILE` come from ./support/deploy (no copy in this file or
// in setup/ha.setup.ts). This file only runs against a real instance (project `ha`).

interface ListedResource {
  id: string;
  type: string;
  url: string;
}

function newClient(): HaClient {
  const { url, token } = readHaEnv();
  return createHaClient({ url, token });
}

async function resourcesAtUrl(client: HaClient): Promise<ListedResource[]> {
  const listed = (await client.callWs({ type: "lovelace/resources" })) as ListedResource[];
  return listed.filter((entry) => entry.url === RESOURCE_URL);
}

async function dashboardConfig(client: HaClient): Promise<unknown> {
  return client.callWs({ type: "lovelace/config", url_path: DASHBOARD_URL_PATH });
}

const runProvision = (client: HaClient) =>
  provision({ client, deploy, readBuild: () => readFile(BUILD_FILE, "utf8") });

test.describe("AC-6, AC-8: state after the setup equals the desired state", () => {
  // The setup project has already provisioned the instance; these tests only read.
  test("AC-6: the resource exists exactly once with type module", async () => {
    const found = await resourcesAtUrl(newClient());

    expect(found.map((entry) => entry.type)).toEqual([RESOURCE_TYPE]);
  });

  test("AC-6: the dashboard holds the desired configuration", async () => {
    expect(await dashboardConfig(newClient())).toEqual(desiredDashboardConfig());
  });

  test("AC-6: the test entity has the desired state", async () => {
    const response = await newClient().rest("GET", `/api/states/${TEST_ENTITY_ID}`);

    expect(response.body).toMatchObject(TEST_ENTITY_STATE);
  });

  test("AC-6: the demo temperature is at its baseline", async () => {
    const response = await newClient().rest("GET", `/api/states/${DEMO_TEMPERATURE_ID}`);

    expect(Number((response.body as { state: string }).state)).toBe(DEMO_TEMPERATURE_BASELINE);
  });

  test("AC-8: the served build equals the content of dist/", async () => {
    const served = await newClient().rest("GET", RESOURCE_URL);
    const built = await readFile(BUILD_FILE, "utf8");

    expect(served.text).toBe(built);
  });
});

test.describe("AC-7: provision repairs deviations", () => {
  // One deviation and one repair for the whole block; the repair includes a build, hence the limit.
  test.describe.configure({ mode: "serial", timeout: 180_000 });
  let client: HaClient;

  test.beforeAll(async () => {
    client = newClient();
    await client.callWs({
      type: "lovelace/resources/create",
      res_type: RESOURCE_TYPE,
      url: RESOURCE_URL,
    });
    await client.callWs({
      type: "lovelace/config/save",
      url_path: DASHBOARD_URL_PATH,
      config: {
        views: [
          {
            path: "alt",
            title: "Alt",
            type: "sections",
            sections: [
              {
                type: "grid",
                cards: [
                  {
                    type: "custom:room-temperature-card",
                    entity: "sensor.demo_raumtemperatur",
                    tap_action: { action: "navigate", navigation_path: "/dashboard-e2e/ziel" },
                  },
                ],
              },
            ],
          },
        ],
      },
    });
    await runProvision(client);
  });

  test("AC-7: the duplicate resource is gone after provision", async () => {
    expect(await resourcesAtUrl(client)).toHaveLength(1);
  });

  test("AC-7: the old target path is replaced by the desired dashboard", async () => {
    expect(await dashboardConfig(client)).toEqual(desiredDashboardConfig());
  });
});
