import { cleanupTestState, setDemoTemperatureBaseline } from "./cleanup";
import {
  DASHBOARD_META,
  DASHBOARD_URL_PATH,
  desiredDashboardConfig,
  RESOURCE_TYPE,
  RESOURCE_URL,
  TEST_ENTITY_ID,
  TEST_ENTITY_STATE,
} from "./desired-state";
import type { HaClient } from "./ha-client";

export interface ProvisionOptions {
  client: Pick<HaClient, "rest" | "callWs">;
  /** Führt `pnpm run deploy:dev` im Kartenpaket aus und schlägt bei Fehlern fehl. */
  deploy: () => Promise<void>;
  /** Inhalt von dist/room-temperature-card.js nach dem Deploy. */
  readBuild: () => Promise<string>;
}

type Client = ProvisionOptions["client"];

interface ListedResource {
  id: string;
  url: string;
}

interface ListedDashboard {
  id: string;
  url_path: string;
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Ruft einen Listenbefehl auf und prüft, dass die Antwort ein Array ist. */
async function callWsList<T>(client: Client, type: string): Promise<T[]> {
  const answer = await client.callWs({ type });
  if (!Array.isArray(answer)) {
    throw new Error(`HA-WebSocket (${type}): unerwartete Antwort.`);
  }
  return answer as T[];
}

async function buildAndDeliver({ client, deploy, readBuild }: ProvisionOptions): Promise<void> {
  await deploy();
  const served = await client.rest("GET", RESOURCE_URL);
  if (served.status !== 200 || served.text !== (await readBuild())) {
    throw new Error(
      `Die Instanz liefert nicht den aktuellen Build von ${RESOURCE_URL} aus (HTTP ${served.status}). ` +
        "Build, Volume-Einbindung (dev/homeassistant) und einen Neustart von Home Assistant prüfen.",
    );
  }
}

async function ensureResource(client: Client): Promise<void> {
  const listed = await callWsList<ListedResource>(client, "lovelace/resources");
  const [first, ...duplicates] = listed.filter((entry) => entry.url === RESOURCE_URL);
  if (first) {
    await client.callWs({
      type: "lovelace/resources/update",
      resource_id: first.id,
      res_type: RESOURCE_TYPE,
      url: RESOURCE_URL,
    });
  } else {
    await client.callWs({
      type: "lovelace/resources/create",
      res_type: RESOURCE_TYPE,
      url: RESOURCE_URL,
    });
  }
  for (const duplicate of duplicates) {
    await client.callWs({ type: "lovelace/resources/delete", resource_id: duplicate.id });
  }
}

async function ensureDashboard(client: Client): Promise<void> {
  const listed = await callWsList<ListedDashboard>(client, "lovelace/dashboards/list");
  const existing = listed.find((entry) => entry.url_path === DASHBOARD_URL_PATH);
  if (existing) {
    const { title, require_admin, show_in_sidebar } = DASHBOARD_META;
    await client.callWs({
      type: "lovelace/dashboards/update",
      dashboard_id: existing.id,
      title,
      require_admin,
      show_in_sidebar,
    });
  } else {
    await client.callWs({ type: "lovelace/dashboards/create", ...DASHBOARD_META });
  }
  await client.callWs({
    type: "lovelace/config/save",
    url_path: DASHBOARD_URL_PATH,
    config: desiredDashboardConfig(),
  });
}

async function ensureTestEntity(client: Client): Promise<void> {
  const created = await client.rest("POST", `/api/states/${TEST_ENTITY_ID}`, TEST_ENTITY_STATE);
  if (created.status !== 200 && created.status !== 201) {
    throw new Error(`Testentität anlegen scheiterte (HTTP ${created.status}).`);
  }
  await setDemoTemperatureBaseline(client);
}

/** Setup-Schritte 5 bis 8 (ADR 0004); räumt bei einem Fehler auf und wirft den Fehler des Schritts. */
export async function provision(options: ProvisionOptions): Promise<void> {
  const { client } = options;
  const steps: Array<[string, () => Promise<void>]> = [
    ["Karte bauen und ausliefern", () => buildAndDeliver(options)],
    ["Ressource", () => ensureResource(client)],
    ["Dashboard", () => ensureDashboard(client)],
    ["Testentität", () => ensureTestEntity(client)],
  ];
  for (const [name, run] of steps) {
    try {
      await run();
    } catch (error) {
      const cleanupFailure = await cleanupTestState(client).then(
        () => "",
        (cleanupError: unknown) => ` Aufräumen ebenfalls fehlgeschlagen: ${describe(cleanupError)}`,
      );
      throw new Error(
        `Setup-Schritt „${name}“ fehlgeschlagen: ${describe(error)}${cleanupFailure}`,
      );
    }
  }
}
