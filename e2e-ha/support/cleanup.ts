import { DEMO_TEMPERATURE_BASELINE, DEMO_TEMPERATURE_ID, TEST_ENTITY_ID } from "./desired-state";
import type { HaClient } from "./ha-client";

/** Räumt Testentität und Demo-Temperatur auf; idempotent, andere Fehler werden geworfen. */
export async function cleanupTestState(client: Pick<HaClient, "rest">): Promise<void> {
  const removal = await client.rest("DELETE", `/api/states/${TEST_ENTITY_ID}`);
  if (removal.status !== 200 && removal.status !== 404) {
    throw new Error(`Aufräumen: Testentität löschen scheiterte (HTTP ${removal.status}).`);
  }
  await setDemoTemperatureBaseline(client);
}

/** Liest den Zustand einer Entität; `undefined`, wenn sie nicht existiert (404). */
export async function readEntityState(
  client: Pick<HaClient, "rest">,
  entityId: string,
): Promise<string | undefined> {
  const response = await client.rest("GET", `/api/states/${entityId}`);
  if (response.status === 404) return undefined;
  const { state } = (response.body ?? {}) as { state?: unknown };
  if (response.status !== 200 || typeof state !== "string") {
    throw new Error(`${entityId} lässt sich nicht lesen (HTTP ${response.status}).`);
  }
  return state;
}

/** Setzt die Demo-Temperatur auf den Basiswert. */
export async function setDemoTemperatureBaseline(client: Pick<HaClient, "rest">): Promise<void> {
  const response = await client.rest("POST", "/api/services/input_number/set_value", {
    entity_id: DEMO_TEMPERATURE_ID,
    value: DEMO_TEMPERATURE_BASELINE,
  });
  if (response.status !== 200) {
    throw new Error(`Demo-Temperatur zurücksetzen scheiterte (HTTP ${response.status}).`);
  }
}
