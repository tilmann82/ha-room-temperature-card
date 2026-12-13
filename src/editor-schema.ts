export interface EditorField {
  name: string;
  required?: boolean;
  selector: Record<string, unknown>;
}

export interface ConfigForm {
  schema: EditorField[];
  computeLabel: (field: { name: string }) => string;
}

const SCHEMA: EditorField[] = [
  {
    name: "entity",
    required: true,
    selector: {
      entity: { filter: { domain: "sensor", device_class: ["temperature", "humidity"] } },
    },
  },
  { name: "name", selector: { text: {} } },
  {
    name: "tap_action",
    selector: {
      ui_action: {
        actions: ["more-info", "navigate", "url", "none"],
        default_action: "more-info",
      },
    },
  },
];

const LABELS: Record<string, string> = {
  entity: "Entität",
  name: "Name",
  tap_action: "Tap-Aktion",
};

export function getConfigForm(): ConfigForm {
  return {
    schema: SCHEMA,
    computeLabel: ({ name }) => LABELS[name] ?? name,
  };
}
