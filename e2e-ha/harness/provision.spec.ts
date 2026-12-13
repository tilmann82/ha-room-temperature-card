import { expect, test } from "@playwright/test";
import type * as DesiredState from "../support/desired-state";
import type * as Provision from "../support/provision";
import { rejectionMessage } from "./fixtures";
import {
  DEMO_TEMPERATURE,
  type FakeProvisionHa,
  type FakeProvisionOptions,
  fakeProvisionHa,
  RESOURCE,
  TEST_ENTITY,
} from "./provision-fakes";

// Harness tests for e2e-ha/support/provision.ts (ADR 0004, steps 5 to 8 of the setup project):
// AC-6 (desired state from an empty instance), AC-7 (existing state with deviations, resource
// exactly once), AC-8 (build from the current source is what the instance serves) and AC-9
// (failing step is named, setup cleans up after itself and rethrows).
//
// Contract the tests pin down (the real HaClient is replaced by the stateful fake in provision-fakes.ts):
//   provision({ client, deploy, readBuild }) -> Promise<void>
//     client: Pick<HaClient, "rest" | "callWs">
//     deploy(): runs `pnpm run deploy:dev` in the card package, rejects when it fails
//     readBuild(): content of dist/room-temperature-card.js after the deploy
//   Steps in this order, each with a German name that every failure message contains:
//     "Karte bauen und ausliefern": deploy(), then GET /local/cards/room-temperature-card.js must
//        answer 200 with exactly the content of readBuild(); otherwise reject with a hint to the
//        build, the volume and a "Neustart" of Home Assistant
//     "Ressource": list with `lovelace/resources`; entries with the path RESOURCE_URL are reduced to
//        exactly one of type "module" (first one updated, the others deleted, none: created);
//        entries with other paths stay untouched
//     "Dashboard": `lovelace/dashboards/list`; create (DASHBOARD_META) when url_path is missing,
//        otherwise update the metadata; then `lovelace/config/save` with desiredDashboardConfig()
//     "Testentität": POST /api/states/sensor.e2e_raumtemperatur with TEST_ENTITY_STATE and
//        POST /api/services/input_number/set_value { entity_id, value: 21 } for the demo temperature
//   Fails a step from "Karte bauen und ausliefern" on, provision runs cleanupTestState(client)
//   (support/cleanup.ts) and then rejects with the error of the step (message names the step). A
//   failing cleanup does not hide that error but is added to the message ("Aufräumen ebenfalls
//   fehlgeschlagen"). input_boolean.demo_light is never touched.
//
// Contract of the review fixes (increment 4, H1 to H5):
//   H1: RestResponse of the client gets `text: string` (raw body, next to the parsed `body`). The
//       build comparison uses the SHA-256 of `text` and of readBuild(), never the parsed `body`:
//       a build that parses as JSON matches, a difference in whitespace does not.
//   H2: Resource entries are matched by the exact url RESOURCE_URL. An entry with a query
//       (`…card.js?v=1`) is another resource: not a duplicate, not updated, not deleted.
//   H5: A WebSocket answer that is not an array (`lovelace/resources`, `lovelace/dashboards/list`)
//       rejects with a message that names the step, the command type and "unerwartete Antwort"
//       instead of a TypeError of the code behind it. Nothing is created or changed after that.
//   Order of step 8: the tests do not pin it (ADR: demo temperature to 21 first, then the entity).

let provisionModule: typeof Provision;
let desiredState: typeof DesiredState;
test.beforeAll(async () => {
  provisionModule = await import("../support/provision");
  desiredState = await import("../support/desired-state");
});

const BUILD = "export const card = 'current build';";
const STEPS = ["Karte bauen und ausliefern", "Ressource", "Dashboard", "Testentität"] as const;

interface Setup {
  ha: FakeProvisionHa;
  run: () => Promise<void>;
}

function setup(options: FakeProvisionOptions = {}, deployError?: Error, build = BUILD): Setup {
  const ha = fakeProvisionHa({ served: build, ...options });
  return {
    ha,
    run: () =>
      provisionModule.provision({
        client: ha.client,
        deploy: async () => {
          ha.calls.push("deploy");
          if (deployError) throw deployError;
        },
        readBuild: async () => build,
      }),
  };
}

function demoTemperature(ha: FakeProvisionHa): string | undefined {
  return ha.states[DEMO_TEMPERATURE]?.state;
}

test.describe("AC-6: empty instance gets the desired state", () => {
  test("AC-6: the resource is created exactly once with type module", async () => {
    const { ha, run } = setup();

    await run();

    expect(ha.resources.map(({ url, type }) => ({ url, type }))).toEqual([
      { url: RESOURCE, type: "module" },
    ]);
  });

  test("AC-6: the dashboard is created with the desired metadata", async () => {
    const { ha, run } = setup();

    await run();

    const { url_path, title, mode, require_admin, show_in_sidebar } = ha.dashboards[0] ?? {};
    expect({ url_path, title, mode, require_admin, show_in_sidebar }).toEqual(
      desiredState.DASHBOARD_META,
    );
    expect(ha.dashboards).toHaveLength(1);
  });

  test("AC-6: the dashboard holds the desired configuration", async () => {
    const { ha, run } = setup();

    await run();

    expect(ha.dashboardConfigs[desiredState.DASHBOARD_URL_PATH]).toEqual(
      desiredState.desiredDashboardConfig(),
    );
  });

  test("AC-6: the test entity is created with state and attributes of the desired state", async () => {
    const { ha, run } = setup();

    await run();

    expect(ha.states[TEST_ENTITY]).toEqual(desiredState.TEST_ENTITY_STATE);
  });

  test("AC-6: the demo temperature is set to 21", async () => {
    const { ha, run } = setup({ states: { [DEMO_TEMPERATURE]: { state: "25", attributes: {} } } });

    await run();

    expect(demoTemperature(ha)).toBe("21");
  });

  test("AC-6: the steps run in the order build, resource, dashboard, test entity", async () => {
    const { ha, run } = setup();

    await run();

    const order = [
      "deploy",
      "ws lovelace/resources/create",
      "ws lovelace/dashboards/create",
      "ws lovelace/config/save",
      `rest POST /api/states/${TEST_ENTITY}`,
    ].map((call) => ha.calls.indexOf(call));
    expect(
      order.every((position) => position >= 0),
      `positions ${order.join(", ")}`,
    ).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  test("AC-6: input_boolean.demo_light is never touched", async () => {
    const { ha, run } = setup();

    await run();

    expect(ha.calls.filter((call) => call.includes("input_boolean"))).toEqual([]);
  });
});

test.describe("AC-7: existing state with deviations is corrected", () => {
  const resource = (id: string, url: string, type = "module") => ({ id, type, url });

  test("AC-7: duplicate resources are reduced to exactly one", async () => {
    const { ha, run } = setup({
      resources: [resource("a", RESOURCE), resource("b", RESOURCE), resource("c", RESOURCE)],
    });

    await run();

    expect(ha.resources.filter((entry) => entry.url === RESOURCE)).toHaveLength(1);
  });

  test("AC-7: the remaining resource has the type module", async () => {
    const { ha, run } = setup({
      resources: [resource("a", RESOURCE, "js"), resource("b", RESOURCE)],
    });

    await run();

    expect(ha.resources.find((entry) => entry.url === RESOURCE)?.type).toBe("module");
  });

  test("AC-7: the first resource is updated instead of recreated", async () => {
    const { ha, run } = setup({ resources: [resource("a", RESOURCE, "js")] });

    await run();

    expect(ha.resources.map((entry) => entry.id)).toEqual(["a"]);
  });

  test("AC-7: resources with other paths stay untouched", async () => {
    const other = resource("x", "/local/other-card.js", "js");
    const { ha, run } = setup({ resources: [other, resource("a", RESOURCE)] });

    await run();

    expect(ha.resources.find((entry) => entry.id === "x")).toEqual(other);
  });

  test("AC-7: a resource with a query on the path is not treated as a duplicate", async () => {
    const withQuery = resource("q", `${RESOURCE}?v=1`);
    const { ha, run } = setup({ resources: [resource("a", RESOURCE), withQuery] });

    await run();

    expect(ha.resources.find((entry) => entry.id === "q")).toEqual(withQuery);
  });

  test("AC-7: a resource with a query does not count as the one resource", async () => {
    const { ha, run } = setup({ resources: [resource("q", `${RESOURCE}?v=1`)] });

    await run();

    expect(ha.resources.filter((entry) => entry.url === RESOURCE)).toHaveLength(1);
  });

  test("AC-7: an existing dashboard with another title is updated, not duplicated", async () => {
    const { ha, run } = setup({
      dashboards: [
        {
          id: "e2e-raumtemperatur",
          url_path: "e2e-raumtemperatur",
          title: "Alt",
          mode: "storage",
          require_admin: false,
          show_in_sidebar: false,
        },
      ],
    });

    await run();

    expect(ha.dashboards).toHaveLength(1);
    expect(ha.dashboards[0]).toMatchObject({ title: "E2E Raumtemperatur", require_admin: true });
  });

  test("AC-7: an old configuration with /dashboard-e2e/ziel is overwritten", async () => {
    const { ha, run } = setup({
      dashboards: [
        { id: "e2e-raumtemperatur", url_path: "e2e-raumtemperatur", title: "E2E Raumtemperatur" },
      ],
      dashboardConfigs: {
        "e2e-raumtemperatur": {
          views: [
            { path: "karten", cards: [{ tap_action: { navigation_path: "/dashboard-e2e/ziel" } }] },
          ],
        },
      },
    });

    await run();

    expect(ha.dashboardConfigs["e2e-raumtemperatur"]).toEqual(
      desiredState.desiredDashboardConfig(),
    );
  });

  test("AC-7: a leftover test entity is replaced by the base state", async () => {
    const { ha, run } = setup({
      states: { [TEST_ENTITY]: { state: "99", attributes: { friendly_name: "Rest" } } },
    });

    await run();

    expect(ha.states[TEST_ENTITY]).toEqual(desiredState.TEST_ENTITY_STATE);
  });

  test("AC-7: running twice gives the same state as running once", async () => {
    const { ha, run } = setup();
    await run();
    const once = structuredClone({
      resources: ha.resources,
      dashboards: ha.dashboards,
      configs: ha.dashboardConfigs,
      states: ha.states,
    });

    await run();

    expect({
      resources: ha.resources,
      dashboards: ha.dashboards,
      configs: ha.dashboardConfigs,
      states: ha.states,
    }).toEqual(once);
  });
});

test.describe("AC-8: the instance serves the build of the current source", () => {
  test("AC-8: the card is built and delivered exactly once per run", async () => {
    const { ha, run } = setup();

    await run();

    expect(ha.calls.filter((call) => call === "deploy")).toHaveLength(1);
  });

  test("AC-8: the served file is compared after the deploy", async () => {
    const { ha, run } = setup();

    await run();

    expect(ha.calls.indexOf("deploy")).toBeLessThan(ha.calls.indexOf(`rest GET ${RESOURCE}`));
  });

  test("AC-8: an older build on the instance aborts with the step name", async () => {
    const { run } = setup({ served: "export const card = 'old build';" });

    const message = await rejectionMessage(run());

    expect(message).toContain("Karte bauen und ausliefern");
  });

  test("AC-8: an older build points to the build, the volume and a restart", async () => {
    const { run } = setup({ served: "export const card = 'old build';" });

    const message = await rejectionMessage(run());

    expect(message).toContain("Neustart");
  });

  test("AC-8: status 404 for the card file aborts and points to a restart", async () => {
    const { run } = setup({ served: undefined });

    const message = await rejectionMessage(run());

    expect(message).toContain("Karte bauen und ausliefern");
    expect(message).toContain("Neustart");
  });

  test("AC-8: a build that parses as JSON is compared as raw text and matches", async () => {
    const jsonBuild = '{"card": "current build"}';
    const { run } = setup({}, undefined, jsonBuild);

    const message = await rejectionMessage(run());

    expect(message).toBe("");
  });

  test("AC-8: a build that only differs in trailing whitespace is not the current build", async () => {
    const { run } = setup({ served: `${BUILD}\n` });

    const message = await rejectionMessage(run());

    expect(message).toContain("Karte bauen und ausliefern");
  });

  test("AC-8: a JSON build that only differs in whitespace is not the current build", async () => {
    const { run } = setup(
      { served: '{ "card":  "current build" }' },
      undefined,
      '{"card":"current build"}',
    );

    const message = await rejectionMessage(run());

    expect(message).toContain("Karte bauen und ausliefern");
  });

  test("AC-8: an older build stops before resource and dashboard are touched", async () => {
    const { ha, run } = setup({ served: "old" });

    await rejectionMessage(run());

    expect(ha.calls.filter((call) => call.startsWith("ws lovelace/"))).toEqual([]);
  });

  test("AC-8: a failing deploy aborts with the step name before anything is compared", async () => {
    const { ha, run } = setup({}, new Error("vite build failed"));

    const message = await rejectionMessage(run());

    expect(message).toContain("Karte bauen und ausliefern");
    expect(ha.calls).not.toContain(`rest GET ${RESOURCE}`);
  });
});

test.describe("AC-9: a failing step is named and the setup cleans up", () => {
  const failures: Array<{ step: (typeof STEPS)[number]; failOn: string }> = [
    { step: "Ressource", failOn: "ws lovelace/resources" },
    { step: "Dashboard", failOn: "ws lovelace/dashboards/list" },
    { step: "Dashboard", failOn: "ws lovelace/config/save" },
    { step: "Testentität", failOn: `rest POST /api/states/${TEST_ENTITY}` },
    { step: "Testentität", failOn: "rest POST /api/services/input_number/set_value" },
  ];

  for (const { step, failOn } of failures) {
    test(`AC-9: a failure of ${failOn} names the step ${step}`, async () => {
      const { run } = setup({ failOn: [failOn] });

      const message = await rejectionMessage(run());

      expect(message).toContain(step);
    });
  }

  test("AC-9: a failing dashboard step does not name the later step Testentität", async () => {
    const { run } = setup({ failOn: ["ws lovelace/dashboards/list"] });

    const message = await rejectionMessage(run());

    expect(message).not.toContain("Testentität");
  });

  test("AC-9: after a failing dashboard step the test entity is deleted", async () => {
    const { ha, run } = setup({
      failOn: ["ws lovelace/dashboards/list"],
      states: { [TEST_ENTITY]: { state: "99", attributes: {} } },
    });

    await rejectionMessage(run());

    expect(TEST_ENTITY in ha.states).toBe(false);
  });

  test("AC-9: after a failing dashboard step the demo temperature is back at 21", async () => {
    const { ha, run } = setup({
      failOn: ["ws lovelace/dashboards/list"],
      states: { [DEMO_TEMPERATURE]: { state: "25", attributes: {} } },
    });

    await rejectionMessage(run());

    expect(demoTemperature(ha)).toBe("21");
  });

  test("AC-9: after a failing build step the setup cleans up as well", async () => {
    const { ha, run } = setup(
      { states: { [TEST_ENTITY]: { state: "99", attributes: {} } } },
      new Error("vite build failed"),
    );

    await rejectionMessage(run());

    expect(TEST_ENTITY in ha.states).toBe(false);
  });

  test("AC-9: a failing cleanup does not hide the failed step", async () => {
    const { run } = setup({
      failOn: ["ws lovelace/dashboards/list", `rest DELETE /api/states/${TEST_ENTITY}`],
    });

    const message = await rejectionMessage(run());

    expect(message).toContain("Dashboard");
  });

  test("AC-9: a failing cleanup is reported in the message next to the step", async () => {
    const { run } = setup({
      failOn: ["ws lovelace/dashboards/list", `rest DELETE /api/states/${TEST_ENTITY}`],
    });

    const message = await rejectionMessage(run());

    expect(message).toContain("Aufräumen ebenfalls fehlgeschlagen");
  });

  test("AC-9: a failing cleanup keeps the error of the step in the message", async () => {
    const { run } = setup({
      failOn: ["ws lovelace/dashboards/list", `rest DELETE /api/states/${TEST_ENTITY}`],
    });

    const message = await rejectionMessage(run());

    expect(message).toContain("simulated failure of ws lovelace/dashboards/list");
  });

  test("AC-9: a successful cleanup does not claim that it failed", async () => {
    const { run } = setup({ failOn: ["ws lovelace/dashboards/list"] });

    const message = await rejectionMessage(run());

    expect(message).not.toContain("Aufräumen ebenfalls fehlgeschlagen");
  });

  const unexpectedShapes: Array<{ step: string; type: string }> = [
    { step: "Ressource", type: "lovelace/resources" },
    { step: "Dashboard", type: "lovelace/dashboards/list" },
  ];

  for (const { step, type } of unexpectedShapes) {
    for (const answer of [{ message: "not a list" }, null]) {
      test(`AC-9: ${type} answering ${JSON.stringify(answer)} names step and command`, async () => {
        const { run } = setup({ wsResults: { [type]: answer } });

        const message = await rejectionMessage(run());

        expect(message).toContain(step);
        expect(message).toContain(type);
        expect(message).toContain("unerwartete Antwort");
      });
    }

    test(`AC-9: ${type} answering a non-array does not leak a TypeError`, async () => {
      const { run } = setup({ wsResults: { [type]: { message: "not a list" } } });

      const message = await rejectionMessage(run());

      expect(message).not.toContain("is not a function");
    });
  }

  test("AC-9: a test entity POST answered with status 500 names the step Testentität", async () => {
    const { run } = setup({ statusOn: { [`rest POST /api/states/${TEST_ENTITY}`]: 500 } });

    const message = await rejectionMessage(run());

    expect(message).toContain("Testentität");
  });

  test("AC-9: a test entity POST answered with status 500 mentions the status", async () => {
    const { run } = setup({ statusOn: { [`rest POST /api/states/${TEST_ENTITY}`]: 500 } });

    const message = await rejectionMessage(run());

    expect(message).toContain("500");
  });

  test("AC-9: a successful run does not delete the test entity", async () => {
    const { ha, run } = setup();

    await run();

    expect(ha.calls).not.toContain(`rest DELETE /api/states/${TEST_ENTITY}`);
  });
});
