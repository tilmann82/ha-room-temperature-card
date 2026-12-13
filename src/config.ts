import type { Hass, RoomTemperatureCardConfig, TapAction } from "./types";

const DEFAULT_CARD_TYPE = "custom:room-temperature-card";
const ENTITY_ID_PATTERN = /^[a-z0-9_]+\.[a-z0-9_]+$/;
const TAP_ACTIONS = ["more-info", "navigate", "url", "none"] as const;

function isTapActionName(value: unknown): value is TapAction["action"] {
  return TAP_ACTIONS.some((action) => action === value);
}

function validateEntity(entity: unknown): string {
  if (typeof entity !== "string" || !ENTITY_ID_PATTERN.test(entity)) {
    throw new Error("Bitte eine Entität angeben, z. B. entity: sensor.temperatur");
  }
  if (!entity.startsWith("sensor.")) {
    throw new Error(
      `Die Entität „${entity}“ ist kein Sensor. Bitte eine Entität der Domäne sensor. angeben, z. B. sensor.temperatur`,
    );
  }
  return entity;
}

function validateTapAction(tapAction: unknown): TapAction {
  if (tapAction === undefined) {
    return { action: "more-info" };
  }
  const action = (tapAction as { action?: unknown } | null)?.action;
  if (!isTapActionName(action)) {
    throw new Error(
      `Nicht unterstützte Aktion bei 'tap_action'. Erlaubt sind: ${TAP_ACTIONS.join(", ")}`,
    );
  }
  return tapAction as TapAction;
}

const THRESHOLD_EXAMPLES = { warn_above: 60, warn_below: 18 } as const;

/** Leer (undefined, null, "") gilt als nicht gesetzt; sonst nur endliche Zahlen. */
function validateThreshold(
  key: keyof typeof THRESHOLD_EXAMPLES,
  value: unknown,
): number | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  throw new Error(`'${key}' muss eine Zahl sein, z. B. ${key}: ${THRESHOLD_EXAMPLES[key]}`);
}

/** Liefert die erste Sensor-Entität (Domäne sensor) mit passender device_class. */
export function findSensorByDeviceClass(
  hass: Hass | undefined,
  deviceClass: string,
): string | undefined {
  const states = hass?.states;
  if (!states) return undefined;
  return Object.keys(states).find(
    (entityId) =>
      entityId.startsWith("sensor.") &&
      Object.hasOwn(states, entityId) &&
      states[entityId]?.attributes?.device_class === deviceClass,
  );
}

/** Liefert die erste Temperatur-Sensor-Entität (Domäne sensor, device_class temperature). */
export function findTemperatureEntity(hass?: Hass): string | undefined {
  return findSensorByDeviceClass(hass, "temperature");
}

/** Prüft die YAML-/UI-Konfiguration und liefert verständliche Fehlermeldungen. */
export function validateConfig(config: unknown): RoomTemperatureCardConfig {
  if (typeof config !== "object" || config === null) {
    throw new Error("Ungültige Konfiguration");
  }
  const { entity, name, type, tap_action, warn_above, warn_below } = config as Record<
    string,
    unknown
  >;
  const validEntity = validateEntity(entity);
  if (name !== undefined && typeof name !== "string") {
    throw new Error("'name' muss Text sein");
  }
  // Der Editor sendet beim Leeren des Feldes "" – leerer Name gilt als nicht gesetzt.
  const hasName = name !== undefined && name.trim() !== "";
  const validTapAction = validateTapAction(tap_action);
  const above = validateThreshold("warn_above", warn_above);
  const below = validateThreshold("warn_below", warn_below);
  if (above !== undefined && below !== undefined && below >= above) {
    throw new Error("'warn_below' muss kleiner als 'warn_above' sein");
  }
  return {
    type: String(type ?? DEFAULT_CARD_TYPE),
    entity: validEntity,
    name: hasName ? name : undefined,
    tap_action: validTapAction,
    ...(above !== undefined && { warn_above: above }),
    ...(below !== undefined && { warn_below: below }),
  };
}
