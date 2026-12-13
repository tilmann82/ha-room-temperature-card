import type { HaClient, RestResponse } from "../support/ha-client";

// Stateful in-memory stand-in for the parts of Home Assistant that the provisioning touches
// (ADR 0004, steps 5 to 8): Lovelace resources and dashboards over WebSocket, the served card file
// and the states API over REST. Unknown requests throw, so a provisioning that talks to something
// the ADR does not name fails loudly instead of silently passing.

export const RESOURCE = "/local/cards/room-temperature-card.js";
export const TEST_ENTITY = "sensor.e2e_raumtemperatur";
export const DEMO_TEMPERATURE = "input_number.demo_temperature";

export interface FakeResource {
  id: string;
  type: string;
  url: string;
}

export interface FakeDashboard {
  id: string;
  url_path: string;
  title: string;
  mode?: string;
  require_admin?: boolean;
  show_in_sidebar?: boolean;
  icon?: string;
}

export interface FakeState {
  state: string;
  attributes: Record<string, unknown>;
}

export interface FakeProvisionOptions {
  resources?: FakeResource[];
  dashboards?: FakeDashboard[];
  /** Saved Lovelace configs by url_path. */
  dashboardConfigs?: Record<string, unknown>;
  states?: Record<string, FakeState>;
  /** Text the instance serves under the resource url. Default: undefined, status 404. */
  served?: string;
  /** Requests that fail: "ws <type>" or "rest <METHOD> <path>". They throw, as the client does. */
  failOn?: string[];
  /** REST requests that answer with a fixed status and no body: "rest <METHOD> <path>" -> status. */
  statusOn?: Record<string, number>;
  /** WebSocket commands that answer with a fixed result, e.g. a wrong shape: type -> result. */
  wsResults?: Record<string, unknown>;
}

/**
 * What the real client answers: `body` is parsed when the text is JSON, `text` is always the raw
 * text (contract for increment 4 fixes: `RestResponse` gets the field `text: string`).
 */
export interface FakeRestResponse extends RestResponse {
  text: string;
}

export interface FakeProvisionHa {
  client: Pick<HaClient, "rest" | "callWs">;
  /** Every request in order: "ws <type>" or "rest <METHOD> <path>". */
  calls: string[];
  resources: FakeResource[];
  dashboards: FakeDashboard[];
  dashboardConfigs: Record<string, unknown>;
  states: Record<string, FakeState>;
}

type WsCommand = Record<string, unknown>;

export function fakeProvisionHa(options: FakeProvisionOptions = {}): FakeProvisionHa {
  const calls: string[] = [];
  const resources = structuredClone(options.resources ?? []);
  const dashboards = structuredClone(options.dashboards ?? []);
  const dashboardConfigs = structuredClone(options.dashboardConfigs ?? {});
  const states = structuredClone(options.states ?? {});
  const failOn = new Set(options.failOn ?? []);
  let nextId = 100;

  function enter(label: string): void {
    calls.push(label);
    if (failOn.has(label)) throw new Error(`simulated failure of ${label}`);
  }

  async function callWs(message: WsCommand): Promise<unknown> {
    const type = String(message.type);
    enter(`ws ${type}`);
    if (options.wsResults && type in options.wsResults) return options.wsResults[type];
    switch (type) {
      case "lovelace/resources":
        return structuredClone(resources);
      case "lovelace/resources/create": {
        nextId += 1;
        const created: FakeResource = {
          id: `r${nextId}`,
          type: String(message.res_type),
          url: String(message.url),
        };
        resources.push(created);
        return created;
      }
      case "lovelace/resources/update": {
        const found = resources.find((resource) => resource.id === message.resource_id);
        if (!found) throw new Error("resource not found");
        if (message.res_type !== undefined) found.type = String(message.res_type);
        if (message.url !== undefined) found.url = String(message.url);
        return found;
      }
      case "lovelace/resources/delete": {
        const index = resources.findIndex((resource) => resource.id === message.resource_id);
        if (index === -1) throw new Error("resource not found");
        resources.splice(index, 1);
        return null;
      }
      case "lovelace/dashboards/list":
        return structuredClone(dashboards);
      case "lovelace/dashboards/create": {
        const { type: _type, ...fields } = message;
        const created = { id: String(message.url_path), ...fields } as unknown as FakeDashboard;
        dashboards.push(created);
        return created;
      }
      case "lovelace/dashboards/update": {
        const found = dashboards.find((dashboard) => dashboard.id === message.dashboard_id);
        if (!found) throw new Error("dashboard not found");
        const { type: _type, dashboard_id: _id, ...fields } = message;
        Object.assign(found, fields);
        return found;
      }
      case "lovelace/config":
        return structuredClone(dashboardConfigs[String(message.url_path)] ?? null);
      case "lovelace/config/save":
        dashboardConfigs[String(message.url_path)] = structuredClone(message.config);
        return null;
      default:
        throw new Error(`unexpected WebSocket command ${type}`);
    }
  }

  function reply(status: number, body: unknown): FakeRestResponse {
    const text = body === null ? "" : typeof body === "string" ? body : JSON.stringify(body);
    return { status, body, text };
  }

  function serveText(text: string): FakeRestResponse {
    try {
      return { status: 200, body: JSON.parse(text) as unknown, text };
    } catch {
      return { status: 200, body: text, text };
    }
  }

  async function rest(method: string, path: string, body?: unknown): Promise<RestResponse> {
    const label = `rest ${method} ${path}`;
    enter(label);
    const forcedStatus = options.statusOn?.[label];
    if (forcedStatus !== undefined) return reply(forcedStatus, null);
    if (method === "GET" && path === RESOURCE) {
      return options.served === undefined
        ? reply(404, "404: Not Found")
        : serveText(options.served);
    }
    const statePath = /^\/api\/states\/(.+)$/.exec(path);
    if (statePath?.[1]) {
      const entityId = statePath[1];
      if (method === "GET") {
        const found = states[entityId];
        return found ? reply(200, structuredClone(found)) : reply(404, null);
      }
      if (method === "POST") {
        const existed = entityId in states;
        const { state, attributes } = body as FakeState;
        states[entityId] = structuredClone({ state, attributes: attributes ?? {} });
        return reply(existed ? 200 : 201, states[entityId]);
      }
      if (method === "DELETE") {
        if (!(entityId in states)) return reply(404, null);
        delete states[entityId];
        return reply(200, null);
      }
    }
    if (method === "POST" && path === "/api/services/input_number/set_value") {
      const { entity_id, value } = body as { entity_id: string; value: number };
      states[entity_id] = { state: String(value), attributes: states[entity_id]?.attributes ?? {} };
      return reply(200, []);
    }
    const toggle = /^\/api\/services\/input_boolean\/(turn_on|turn_off)$/.exec(path);
    if (method === "POST" && toggle?.[1]) {
      const { entity_id } = body as { entity_id: string };
      states[entity_id] = {
        state: toggle[1] === "turn_on" ? "on" : "off",
        attributes: states[entity_id]?.attributes ?? {},
      };
      return reply(200, []);
    }
    throw new Error(`unexpected request ${method} ${path}`);
  }

  return { client: { rest, callWs }, calls, resources, dashboards, dashboardConfigs, states };
}
