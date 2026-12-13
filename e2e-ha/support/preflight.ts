import { EXPECTED_HA_VERSION } from "./desired-state";
import type { HaClient } from "./ha-client";

export type AuthVerdict =
  | { ok: true }
  | {
      ok: false;
      reason: "invalid-token" | "not-admin" | "unexpected-status";
      message: string;
    };

/** Unterscheidet ungültiges Token, fehlende Admin-Rechte und unerwartete Antworten. */
export function classifyAuth(input: { status: number; isAdmin?: boolean }): AuthVerdict {
  const { status, isAdmin } = input;
  if (status === 401 || status === 403) {
    return {
      ok: false,
      reason: "invalid-token",
      message: `Token ungültig: Die Instanz lehnt es ab (HTTP ${status}). HA_E2E_TOKEN prüfen.`,
    };
  }
  if (status !== 200) {
    return {
      ok: false,
      reason: "unexpected-status",
      message: `Unerwartete Antwort der Instanz (HTTP ${status}).`,
    };
  }
  if (isAdmin === false) {
    return {
      ok: false,
      reason: "not-admin",
      message: "Nutzer ist kein Admin: Das Token gehört zu einem Nutzer ohne Administratorrechte.",
    };
  }
  return { ok: true };
}

/** Warnung bei abweichender HA-Version, sonst `null`. */
export function versionWarning(found: string, expected: string): string | null {
  if (found === expected) return null;
  return `Warnung: HA-Version ${found} statt erwartet ${expected}. Tests laufen weiter, Abweichungen sind möglich.`;
}

export interface PreflightResult {
  version: string;
  warning: string | null;
}

function assertAuth(verdict: AuthVerdict): void {
  if (!verdict.ok) throw new Error(verdict.message);
}

/** Preflight in vier Schritten; stoppt beim ersten Fehler. */
export async function runPreflight(
  client: Pick<HaClient, "rest" | "currentUser">,
  url: string,
): Promise<PreflightResult> {
  const unreachable = (detail: string): Error =>
    new Error(`HA-Instanz unter ${url} ${detail}. Läuft sie? Start mit \`pnpm ha:up\`.`);

  let status: number;
  try {
    ({ status } = await client.rest("GET", "/api/"));
  } catch {
    throw unreachable("nicht erreichbar");
  }
  if (status >= 500) throw unreachable(`antwortet mit Serverfehler (HTTP ${status})`);
  assertAuth(classifyAuth({ status }));

  const stepFailed = (step: string, detail: string): Error =>
    new Error(
      `Preflight-Schritt „${step}“ fehlgeschlagen: ${detail} (${url}). Läuft die Instanz? Start mit \`pnpm ha:up\`.`,
    );

  let isAdmin: boolean;
  try {
    isAdmin = (await client.currentUser()).is_admin;
  } catch (error) {
    throw stepFailed("Admin", error instanceof Error ? error.message : "unbekannter Fehler");
  }
  assertAuth(classifyAuth({ status: 200, isAdmin }));

  let config: Awaited<ReturnType<HaClient["rest"]>>;
  try {
    config = await client.rest("GET", "/api/config");
  } catch (error) {
    throw stepFailed("Version", error instanceof Error ? error.message : "unbekannter Fehler");
  }
  if (config.status !== 200) {
    throw stepFailed("Version", `Unerwartete Antwort (HTTP ${config.status})`);
  }
  const version = (config.body as { version?: unknown } | null)?.version;
  if (typeof version !== "string") {
    throw new Error("Die HA-Konfiguration enthält keine Versionsangabe.");
  }
  return { version, warning: versionWarning(version, EXPECTED_HA_VERSION) };
}
