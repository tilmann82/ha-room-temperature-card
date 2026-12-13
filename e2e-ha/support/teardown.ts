import { cleanupTestState, readEntityState } from "./cleanup";
import { DEMO_TEMPERATURE_BASELINE, DEMO_TEMPERATURE_ID, TEST_ENTITY_ID } from "./desired-state";
import { readHaEnv } from "./env";
import type { HaClient } from "./ha-client";

export interface TeardownOptions {
  env: NodeJS.ProcessEnv;
  createClient: (options: { url: string; token: string }) => HaClient;
}

/** Klebecode des Projekts `ha-teardown`: aufräumen und prüfen; idempotent, liest nichts aus dem Setup. */
export async function runTeardown({ env, createClient }: TeardownOptions): Promise<void> {
  const client = createClient(readHaEnv(env));
  await cleanupTestState(client);

  if ((await readEntityState(client, TEST_ENTITY_ID)) !== undefined) {
    throw new Error(`Aufräumen: ${TEST_ENTITY_ID} existiert nach dem Löschen noch.`);
  }
  const demo = await readEntityState(client, DEMO_TEMPERATURE_ID);
  if (demo === undefined || Number(demo) !== DEMO_TEMPERATURE_BASELINE) {
    throw new Error(
      `Aufräumen: ${DEMO_TEMPERATURE_ID} hat den Zustand „${demo ?? "nicht vorhanden"}“ statt „${DEMO_TEMPERATURE_BASELINE}“.`,
    );
  }
}
