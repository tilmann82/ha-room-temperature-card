import { readEntityState, setDemoTemperatureBaseline } from "./cleanup";
import {
  DEMO_TEMPERATURE_BASELINE,
  DEMO_TEMPERATURE_ID,
  TEST_ENTITY_ID,
  TEST_ENTITY_STATE,
} from "./desired-state";
import type { HaClient } from "./ha-client";

type Client = Pick<HaClient, "rest">;

const LIGHT_ID = "input_boolean.demo_light";

export interface StateSnapshot {
  light: "on" | "off";
}

/** Prüft, dass eine Entität den erwarteten Zustand hat; Zahlen zählen numerisch (21.0 gleich 21). */
async function expectState(client: Client, entityId: string, expected: string): Promise<void> {
  const actual = await readEntityState(client, entityId);
  const same =
    actual === expected ||
    (actual !== undefined &&
      Number.isFinite(Number(expected)) &&
      Number(actual) === Number(expected));
  if (!same) {
    throw new Error(
      `Wiederherstellen: ${entityId} hat den Zustand „${actual ?? "nicht vorhanden"}“ statt „${expected}“.`,
    );
  }
}

/** Merkt sich den Zustand des Lichts vor dem Test (nur lesend). */
export async function snapshotState(client: Client): Promise<StateSnapshot> {
  const light = await readEntityState(client, LIGHT_ID);
  if (light !== "on" && light !== "off") {
    throw new Error(
      `Snapshot: ${LIGHT_ID} hat keinen lesbaren Zustand (${light ?? "nicht vorhanden"}).`,
    );
  }
  return { light };
}

/** Stellt Demo-Temperatur, Licht und Testentität wieder her und prüft das Ergebnis; idempotent. */
export async function restoreState(client: Client, snapshot: StateSnapshot): Promise<void> {
  await setDemoTemperatureBaseline(client);
  const service = snapshot.light === "on" ? "turn_on" : "turn_off";
  const toggled = await client.rest("POST", `/api/services/input_boolean/${service}`, {
    entity_id: LIGHT_ID,
  });
  if (toggled.status !== 200) {
    throw new Error(`Wiederherstellen: ${LIGHT_ID} schalten scheiterte (HTTP ${toggled.status}).`);
  }
  const created = await client.rest("POST", `/api/states/${TEST_ENTITY_ID}`, TEST_ENTITY_STATE);
  if (created.status !== 200 && created.status !== 201) {
    throw new Error(
      `Wiederherstellen: ${TEST_ENTITY_ID} anlegen scheiterte (HTTP ${created.status}).`,
    );
  }

  await expectState(client, DEMO_TEMPERATURE_ID, String(DEMO_TEMPERATURE_BASELINE));
  await expectState(client, LIGHT_ID, snapshot.light);
  await expectState(client, TEST_ENTITY_ID, TEST_ENTITY_STATE.state);
}

/**
 * Führt `body` zwischen Snapshot und Wiederherstellung aus; der Fehler von `body` hat Vorrang.
 * Scheitert zusätzlich die Wiederherstellung, geht dieser Fehler nicht verloren: Bei einem
 * `Error` ohne eigene Ursache hängt er als `cause` am geworfenen Fehler. Wirft `body` etwas anderes
 * als einen `Error` (oder hat der Fehler schon eine `cause`), wird ein `AggregateError` geworfen,
 * dessen `errors` den Wert von `body` und den Restore-Fehler enthalten.
 */
export async function withRestore<T>(client: Client, body: () => Promise<T>): Promise<T> {
  const snapshot = await snapshotState(client);
  let result: T;
  try {
    result = await body();
  } catch (error) {
    try {
      await restoreState(client, snapshot);
    } catch (restoreError) {
      if (error instanceof Error && error.cause === undefined) {
        error.cause = restoreError;
      } else {
        throw new AggregateError(
          [error, restoreError],
          "Der Test und das Wiederherstellen sind beide fehlgeschlagen.",
        );
      }
    }
    throw error;
  }
  await restoreState(client, snapshot);
  return result;
}
