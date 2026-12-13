// Zählt Renderings der Karten von außen (ADR 0004, "Rendering-Zählung", AC-28/AC-29): ohne
// Hilfscode im Produktivcode der Karte. Die Funktionen `installRenderCounter`, `readRenderCounts`
// und `hassHasState` laufen im Browser (page.evaluate / waitForFunction) und dürfen deshalb nichts
// aus dem Modul referenzieren; alle Hilfen stehen innerhalb der Funktion.

export interface RenderSnapshot {
  cards: { entity: string; renders: number }[];
  connections: number;
}

const ELEMENT = "room-temperature-card";

/**
 * Umhüllt `render` und `connectedCallback` am Prototyp der Karte und zählt ab jetzt pro Instanz.
 * Liefert die Zahl der gefundenen Karten. Läuft im Browser.
 */
export async function installRenderCounter(): Promise<number> {
  const name = "room-temperature-card";
  const g = globalThis as unknown as Record<string, unknown>;
  const ctor = (
    g.customElements as { get(n: string): { prototype: Record<string, unknown> } | undefined }
  ).get(name);
  if (!ctor) {
    throw new Error(`Das Element ${name} ist im Browser nicht registriert.`);
  }

  type Node = {
    localName?: string;
    shadowRoot?: Node | null;
    querySelectorAll(selector: string): Iterable<Node>;
  };
  const cards: Node[] = [];
  const roots: Node[] = [g.document as Node];
  for (let root = roots.pop(); root; root = roots.pop()) {
    for (const el of root.querySelectorAll("*")) {
      if (el.localName === name) cards.push(el);
      if (el.shadowRoot) roots.push(el.shadowRoot);
    }
  }
  if (cards.length === 0) {
    throw new Error(`Auf der Seite gibt es keine ${name}.`);
  }

  const mark = { counts: new WeakMap<object, number>(), connections: 0 };
  const originalRender = ctor.prototype.render as (this: unknown, ...a: unknown[]) => unknown;
  const originalConnected = ctor.prototype.connectedCallback as
    | ((this: unknown, ...a: unknown[]) => unknown)
    | undefined;
  ctor.prototype.render = function (this: object, ...args: unknown[]) {
    mark.counts.set(this, (mark.counts.get(this) ?? 0) + 1);
    return originalRender.apply(this, args);
  };
  ctor.prototype.connectedCallback = function (this: object, ...args: unknown[]) {
    mark.connections += 1;
    return originalConnected?.apply(this, args);
  };
  g.__e2eRender = mark;
  return cards.length;
}

/** Wartet auf `updateComplete` aller Karten und liest die Zähler. Läuft im Browser. */
export async function readRenderCounts(): Promise<RenderSnapshot> {
  const name = "room-temperature-card";
  const g = globalThis as unknown as Record<string, unknown>;
  const mark = g.__e2eRender as
    | { counts: WeakMap<object, number>; connections: number }
    | undefined;
  if (!mark) throw new Error("Der Render-Zähler ist nicht installiert (installRenderCounter).");

  type Node = {
    localName?: string;
    shadowRoot?: Node | null;
    updateComplete?: Promise<unknown>;
    _config?: { entity?: string };
    querySelectorAll(selector: string): Iterable<Node>;
  };
  const cards: Node[] = [];
  const roots: Node[] = [g.document as Node];
  for (let root = roots.pop(); root; root = roots.pop()) {
    for (const el of root.querySelectorAll("*")) {
      if (el.localName === name) cards.push(el);
      if (el.shadowRoot) roots.push(el.shadowRoot);
    }
  }
  await Promise.all(cards.map((card) => card.updateComplete));
  return {
    cards: cards.map((card) => ({
      entity: card._config?.entity ?? "(unbekannt)",
      renders: mark.counts.get(card) ?? 0,
    })),
    connections: mark.connections,
  };
}

/** Wahr, wenn `hass` jeder Karte den erwarteten Zustand der Entität enthält. Läuft im Browser. */
export function hassHasState(expected: { entityId: string; state: string }): boolean {
  const name = "room-temperature-card";
  const g = globalThis as unknown as Record<string, unknown>;
  type Node = {
    localName?: string;
    shadowRoot?: Node | null;
    hass?: { states?: Record<string, { state?: string } | undefined> };
    querySelectorAll(selector: string): Iterable<Node>;
  };
  const cards: Node[] = [];
  const roots: Node[] = [g.document as Node];
  for (let root = roots.pop(); root; root = roots.pop()) {
    for (const el of root.querySelectorAll("*")) {
      if (el.localName === name) cards.push(el);
      if (el.shadowRoot) roots.push(el.shadowRoot);
    }
  }
  const same = (actual: string | undefined): boolean =>
    actual === expected.state ||
    (actual !== undefined &&
      expected.state.trim() !== "" &&
      Number.isFinite(Number(expected.state)) &&
      Number(actual) === Number(expected.state));
  return cards.length > 0 && cards.every((c) => same(c.hass?.states?.[expected.entityId]?.state));
}

/** AC-28: keine Karte hat gerendert; neu verbundene Karten werden getrennt gemeldet. */
export function assertNoRenders(snapshot: RenderSnapshot): void {
  if (snapshot.cards.length === 0) {
    throw new Error(`Die Zählung fand keine ${ELEMENT}, die Messung ist wertlos.`);
  }
  const problems: string[] = [];
  const rendered = snapshot.cards.filter((card) => card.renders > 0);
  if (rendered.length > 0) {
    problems.push(
      `Karten haben erneut gerendert: ${rendered.map((c) => `${c.entity} (${c.renders}x)`).join(", ")}.`,
    );
  }
  if (snapshot.connections > 0) {
    problems.push(
      `HA hat ${snapshot.connections} Karte(n) neu erzeugt/neu verbunden (kein Render-Fehler der Karte).`,
    );
  }
  if (problems.length > 0) throw new Error(problems.join(" "));
}

/** AC-29: die Karte zur Entität hat mindestens einmal gerendert (Gegenprobe der Zählung). */
export function assertRendered(snapshot: RenderSnapshot, entity: string): void {
  const matching = snapshot.cards.filter((card) => card.entity === entity);
  if (matching.length === 0) {
    throw new Error(`Keine ${ELEMENT} für ${entity} gefunden, die Zählung ist wertlos.`);
  }
  if (!matching.some((card) => card.renders > 0)) {
    throw new Error(
      `Die Karte für ${entity} hat nach der Änderung nicht gerendert (0 Renderings): die Zählung funktioniert nicht.`,
    );
  }
}
