import { fileURLToPath } from "node:url";
import { contrastRatio, luminance, parseAlpha, parseRgb, type Rgb } from "../../test-support/color";

// Helpers for the appearance specs (ADR 0004, "Darstellung (AC-30 bis AC-34)").
// The functions `readCardHostChains`, `readDeepActive`, `readFocusedCard`, `readCardBackground`,
// `readCardLayout` and `readPixels` run in the browser (page.evaluate) and must not reference
// anything from this module; all helpers they need are defined inside. The rest is pure and is
// covered by the harness tests.

const ELEMENT = "room-temperature-card";
const MIN_RING_CONTRAST = 3;
const MIN_LUMINANCE_GAP = 0.2;
const WIDTH_TOLERANCE = 0.1;
const MIN_VIEWPORT = 100;
const MAX_CALIBRATION_STEPS = 6;

export interface AxeResultLike {
  violations: { id: string; nodes: { target: unknown }[] }[];
  incomplete: { id: string; nodes: { target: unknown }[] }[];
  passes: { nodes: unknown[] }[];
}

export interface FocusState {
  focusVisible: boolean;
  insideClip: boolean;
  edge: { left: Rgb; right: Rgb; top: Rgb; bottom: Rgb };
  ring: Rgb;
  background: Rgb;
}

export interface CardLayout {
  hostOverflows: boolean;
  cardOverflows: boolean;
  valueOverflows: boolean;
  titleInside: boolean;
  valueInside: boolean;
  valueWidth: number;
}

export interface FocusedCard {
  focusVisible: boolean;
  insideClip: boolean;
  /** Computed color of `--primary-text-color` (the ring color of the card). */
  ring: string;
  background: string;
  rect: { x: number; y: number; width: number; height: number };
}

export function uniqueHostChains(chains: string[][]): string[][] {
  const seen = new Set<string>();
  const unique: string[][] = [];
  for (const chain of chains) {
    const key = chain.join(" > ");
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(chain);
  }
  if (unique.length === 0) {
    throw new Error(`Auf der Seite gibt es keine ${ELEMENT}, die Prüfung wäre leer.`);
  }
  return unique;
}

/** Axe-Bereich für eine Host-Kette (ADR 0004, Option 5-vi); eine Kette ohne Host ist ein einfacher Selektor. */
export function axeInclude(
  chain: string[],
): string | { fromShadowDom: [string, string, ...string[]] } {
  const [first, second, ...rest] = chain;
  if (first === undefined) throw new Error("Eine leere Host-Kette lässt sich nicht prüfen.");
  if (second === undefined) return first;
  return { fromShadowDom: [first, second, ...rest] };
}

export function assertNoContrastViolations(results: AxeResultLike, scope: string): void {
  if (results.violations.length > 0) {
    const lines = results.violations.map((v) => `${v.id} (${v.nodes.length} Knoten)`);
    throw new Error(`Kontrastverstoß (${scope}): ${lines.join(", ")}.`);
  }
  // `incomplete` = axe konnte den Kontrast nicht berechnen (z. B. Hintergrundbild, Überlagerung): kein Nachweis.
  const undecided = results.incomplete
    .filter((rule) => rule.id === "color-contrast")
    .flatMap((rule) => rule.nodes.map((node) => `${rule.id} ${JSON.stringify(node.target)}`));
  if (undecided.length > 0) {
    throw new Error(
      `Kontrast nicht entscheidbar (${scope}): axe meldet incomplete für ${undecided.join(", ")}.`,
    );
  }
  const checked = results.passes.reduce((sum, rule) => sum + rule.nodes.length, 0);
  if (checked === 0) {
    throw new Error(`Die Kontrastprüfung (${scope}) hat 0 Knoten geprüft: kein Nachweis.`);
  }
}

export function assertDarkerThan(dark: string, light: string): void {
  for (const [name, value] of [
    ["dunklen", dark],
    ["hellen", light],
  ] as const) {
    if (parseAlpha(value) < 1) {
      throw new Error(
        `Der Kartenhintergrund im ${name} Modus (${value}) ist nicht deckend (transparent, alpha < 1): der Luminanzvergleich wäre wertlos.`,
      );
    }
  }
  const darkLuminance = luminance(parseRgb(dark));
  const lightLuminance = luminance(parseRgb(light));
  if (darkLuminance >= lightLuminance) {
    throw new Error(
      `Der Kartenhintergrund im dunklen Modus (${dark}) ist nicht dunkler als im hellen (${light}): HA wendet das dunkle Theme nicht an.`,
    );
  }
  if (lightLuminance - darkLuminance < MIN_LUMINANCE_GAP) {
    throw new Error(
      `Der Luminanz-Abstand der Kartenhintergründe (${dark} gegen ${light}) beträgt nur ${(lightLuminance - darkLuminance).toFixed(3)}, verlangt sind ${MIN_LUMINANCE_GAP}: kein echter Themenwechsel.`,
    );
  }
}

export async function pressTabUntil<T>(options: {
  press: () => Promise<void>;
  read: () => Promise<T>;
  isTarget: (value: T) => boolean;
  max: number;
}): Promise<number> {
  const { press, read, isTarget, max } = options;
  let last = await read();
  for (let presses = 0; presses <= max; presses += 1) {
    if (isTarget(last)) return presses;
    if (presses === max) break;
    await press();
    last = await read();
  }
  throw new Error(
    `Nach ${max} Tab-Tasten hatte die Zielkarte den Fokus nicht (zuletzt: ${JSON.stringify(last)}).`,
  );
}

export function assertFocusIndicator(state: FocusState): void {
  if (!state.focusVisible) {
    throw new Error(
      "Die Karte passt nicht auf :focus-visible, obwohl sie per Tastatur fokussiert wurde.",
    );
  }
  if (!state.insideClip) {
    throw new Error(
      "Ein übergeordnetes Element schneidet die Karte ab (clip): Fokusring nicht sichtbar.",
    );
  }
  for (const side of ["left", "right", "top", "bottom"] as const) {
    if (state.edge[side].join(",") !== state.ring.join(",")) {
      throw new Error(
        `Fokusring am Rand ${side} nicht gemalt: Pixel rgb(${state.edge[side].join(", ")}), erwartet rgb(${state.ring.join(", ")}).`,
      );
    }
  }
  const ratio = contrastRatio(state.ring, state.background);
  if (ratio < MIN_RING_CONTRAST) {
    throw new Error(
      `Fokusring hat ${ratio.toFixed(2)}:1 Kontrast zum Kartenhintergrund, verlangt sind 3:1.`,
    );
  }
}

export function assertCardFits(layout: CardLayout, label: string): void {
  const problems: string[] = [];
  for (const key of ["hostOverflows", "cardOverflows", "valueOverflows"] as const) {
    if (layout[key]) problems.push(key);
  }
  for (const key of ["titleInside", "valueInside"] as const) {
    if (!layout[key]) problems.push(`${key} ist false`);
  }
  if (!(layout.valueWidth > 0)) problems.push("der Wert (value) hat keine Breite");
  if (problems.length > 0) {
    throw new Error(`Layout bei ${label}: ${problems.join(", ")}.`);
  }
}

/**
 * Sucht die Fensterbreite, bei der die Karte etwa `target` px breit ist (ADR 0004, Option 5-iii).
 * `apply` setzt die Fensterbreite und liefert die gemessene Kartenbreite.
 */
export async function calibrateViewportWidth(options: {
  target: number;
  start: number;
  apply: (viewport: number) => Promise<number>;
}): Promise<{ viewport: number; cardWidth: number }> {
  const { target, apply } = options;
  let viewport = options.start;
  let cardWidth = await apply(viewport);
  for (let step = 0; step < MAX_CALIBRATION_STEPS; step += 1) {
    if (Math.abs(cardWidth - target) <= target * WIDTH_TOLERANCE) return { viewport, cardWidth };
    viewport = Math.max(MIN_VIEWPORT, Math.round(viewport + (target - cardWidth)));
    cardWidth = await apply(viewport);
  }
  if (Math.abs(cardWidth - target) <= target * WIDTH_TOLERANCE) return { viewport, cardWidth };
  throw new Error(
    `Die Kartenbreite ${target} px ließ sich nicht herstellen: zuletzt ${cardWidth} px bei Fensterbreite ${viewport} px.`,
  );
}

export function screenshotPath(scheme: "light" | "dark"): string {
  const name = scheme === "light" ? "karten-hell.png" : "karten-dunkel.png";
  return fileURLToPath(new URL(`../../ha-e2e-results/screenshots/${name}`, import.meta.url));
}

/** Wartet, bis `isVisible` false liefert (Overlay entfernt oder ausgeblendet); sonst Fehler mit `what` und Timeout. */
export async function waitUntilGone(options: {
  isVisible: () => Promise<boolean>;
  what: string;
  timeoutMs: number;
  intervalMs: number;
}): Promise<void> {
  const { isVisible, what, timeoutMs, intervalMs } = options;
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    if (!(await isVisible())) return;
    if (Date.now() >= deadline) break;
    await new Promise<void>((resolve) => setTimeout(resolve, intervalMs));
  }
  throw new Error(`${what} ist nach ${timeoutMs} ms noch sichtbar.`);
}

/** Foto erst nach dem Ausblenden des Overlays; danach wird erneut geprüft, dass es nicht zurückkam. */
export async function shootWithoutOverlay<T>(options: {
  isVisible: () => Promise<boolean>;
  shoot: () => Promise<T>;
  what: string;
  timeoutMs: number;
  intervalMs: number;
}): Promise<T> {
  const { isVisible, shoot, what, timeoutMs, intervalMs } = options;
  await waitUntilGone({ isVisible, what, timeoutMs, intervalMs });
  const result = await shoot();
  if (await isVisible()) {
    throw new Error(`${what} war beim Foto sichtbar: das Bild ist unbrauchbar.`);
  }
  return result;
}

/** Ob das HA-Ladeoverlay `#ha-launch-screen` (auch im Shadow-DOM) vorhanden und sichtbar ist. Läuft im Browser. */
export function isLaunchScreenVisible(): boolean {
  type Node = {
    shadowRoot?: Node | null;
    querySelector(selector: string): Element | null;
    querySelectorAll(selector: string): Iterable<Node>;
  };
  const roots: Node[] = [document as unknown as Node];
  for (let root = roots.pop(); root; root = roots.pop()) {
    const found = root.querySelector("#ha-launch-screen");
    if (found?.isConnected) {
      const style = getComputedStyle(found);
      const box = found.getBoundingClientRect();
      const shown =
        style.display !== "none" &&
        style.visibility !== "hidden" &&
        Number(style.opacity) > 0 &&
        box.width > 0 &&
        box.height > 0;
      if (shown) return true;
    }
    for (const el of root.querySelectorAll("*")) {
      if (el.shadowRoot) roots.push(el.shadowRoot);
    }
  }
  return false;
}

/** Kette der Shadow-Hosts (Tag-Namen, außen nach innen) bis zu jeder Karte. Läuft im Browser. */
export function readCardHostChains(): string[][] {
  type Node = {
    localName?: string;
    shadowRoot?: Node | null;
    getRootNode(): { host?: Node };
    querySelectorAll(selector: string): Iterable<Node>;
  };
  const cards: Node[] = [];
  const roots: Node[] = [document as unknown as Node];
  for (let root = roots.pop(); root; root = roots.pop()) {
    for (const el of root.querySelectorAll("*")) {
      if (el.localName === "room-temperature-card") cards.push(el);
      if (el.shadowRoot) roots.push(el.shadowRoot);
    }
  }
  return cards.map((card) => {
    const chain: string[] = [];
    for (let node: Node | undefined = card; node; node = node.getRootNode().host) {
      chain.unshift(node.localName ?? "");
    }
    return chain;
  });
}

/** Das tiefste fokussierte Element: ob es die `ha-card` einer Raumtemperatur-Karte ist, und ihr Label. Läuft im Browser. */
export function readDeepActive(): { isCard: boolean; label: string | null } {
  let el: Element | null = document.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  if (!el) return { isCard: false, label: null };
  const host = (el.getRootNode() as ShadowRoot).host;
  return {
    isCard: el.localName === "ha-card" && host?.localName === "room-temperature-card",
    label: el.getAttribute("aria-label"),
  };
}

/**
 * Wartet, bis die Übergänge der fokussierten `ha-card` beendet sind. Die echte `ha-card` setzt
 * `transition: 0.3s ease-out`; direkt nach dem Fokus stehen Ring und Schatten noch auf Zwischenwerten.
 * Läuft im Browser.
 */
export async function settleFocusedCard(): Promise<void> {
  let el: Element | null = document.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  if (!el) throw new Error("Es ist kein Element fokussiert.");
  const target = el;
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  await Promise.all(
    target.getAnimations().map((animation) => animation.finished.catch(() => null)),
  );
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
}

/** Zustand der fokussierten `ha-card` (Fokus, Abschneiden durch Vorfahren, Farben, Rechteck). Läuft im Browser. */
export function readFocusedCard(): FocusedCard {
  let el: Element | null = document.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  if (el?.localName !== "ha-card") {
    throw new Error("Es ist keine ha-card fokussiert.");
  }
  const rect = el.getBoundingClientRect();
  let left = 0;
  let top = 0;
  let right = window.innerWidth;
  let bottom = window.innerHeight;
  // Zusammengesetzter Baum: Slot-Zuweisung, sonst Elternelement, sonst Host des Shadow-Roots.
  const parentOf = (node: Element): Element | null =>
    node.assignedSlot ?? node.parentElement ?? (node.getRootNode() as ShadowRoot).host ?? null;
  for (let node = parentOf(el); node; node = parentOf(node)) {
    const style = getComputedStyle(node);
    if (style.overflowX === "visible" && style.overflowY === "visible") continue;
    const box = node.getBoundingClientRect();
    if (style.overflowX !== "visible") {
      left = Math.max(left, box.left);
      right = Math.min(right, box.right);
    }
    if (style.overflowY !== "visible") {
      top = Math.max(top, box.top);
      bottom = Math.min(bottom, box.bottom);
    }
  }
  const slack = 0.5;
  const style = getComputedStyle(el);
  const probe = document.createElement("span");
  probe.style.color = "var(--primary-text-color)";
  el.parentNode?.appendChild(probe);
  const ring = getComputedStyle(probe).color;
  probe.remove();
  return {
    focusVisible: el.matches(":focus-visible"),
    insideClip:
      rect.left >= left - slack &&
      rect.right <= right + slack &&
      rect.top >= top - slack &&
      rect.bottom <= bottom + slack,
    ring,
    background: style.backgroundColor,
    rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
  };
}

/** Berechnete Hintergrundfarbe der `ha-card` der ersten Karte. Läuft im Browser. */
export function readCardBackground(): string {
  type Node = {
    localName?: string;
    shadowRoot?: Node | null;
    querySelector(selector: string): Element | null;
    querySelectorAll(selector: string): Iterable<Node>;
  };
  const roots: Node[] = [document as unknown as Node];
  for (let root = roots.pop(); root; root = roots.pop()) {
    for (const el of root.querySelectorAll("*")) {
      if (el.localName === "room-temperature-card") {
        const card = el.shadowRoot?.querySelector("ha-card");
        if (!card) throw new Error("Die Karte hat keine ha-card im Shadow-DOM.");
        return getComputedStyle(card).backgroundColor;
      }
      if (el.shadowRoot) roots.push(el.shadowRoot);
    }
  }
  throw new Error("Auf der Seite gibt es keine room-temperature-card.");
}

/** Layout der ersten Karte: Überlauf und Lage von Titel und Wert. Läuft im Browser. */
export function readCardLayout(): CardLayout {
  type Node = {
    localName?: string;
    shadowRoot?: (Node & ShadowRoot) | null;
    querySelectorAll(selector: string): Iterable<Node>;
  };
  const roots: Node[] = [document as unknown as Node];
  for (let root = roots.pop(); root; root = roots.pop()) {
    for (const el of root.querySelectorAll("*")) {
      if (el.localName === "room-temperature-card") {
        const host = el as unknown as HTMLElement;
        const card = host.shadowRoot?.querySelector<HTMLElement>("ha-card");
        const title = host.shadowRoot?.querySelector<HTMLElement>(".title");
        const value = host.shadowRoot?.querySelector<HTMLElement>(".value");
        if (!card || !title || !value) throw new Error("Karte ohne ha-card, Titel oder Wert.");
        const c = card.getBoundingClientRect();
        const t = title.getBoundingClientRect();
        const v = value.getBoundingClientRect();
        return {
          hostOverflows: host.scrollWidth > host.clientWidth,
          cardOverflows: card.scrollWidth > card.clientWidth,
          valueOverflows: value.scrollWidth > value.clientWidth,
          titleInside: t.left >= c.left && t.right <= c.right,
          valueInside: v.left >= c.left && v.right <= c.right,
          valueWidth: v.width,
        };
      }
      if (el.shadowRoot) roots.push(el.shadowRoot);
    }
  }
  throw new Error("Auf der Seite gibt es keine room-temperature-card.");
}

/** Breite der ersten Karte in px (`ha-card`). Läuft im Browser. */
export function readCardWidth(): number {
  type Node = {
    localName?: string;
    shadowRoot?: Node | null;
    getBoundingClientRect(): DOMRect;
    querySelector(selector: string): Node | null;
    querySelectorAll(selector: string): Iterable<Node>;
  };
  const roots: Node[] = [document as unknown as Node];
  for (let root = roots.pop(); root; root = roots.pop()) {
    for (const el of root.querySelectorAll("*")) {
      if (el.localName === "room-temperature-card") {
        const card = el.shadowRoot?.querySelector("ha-card");
        if (!card) throw new Error("Die Karte hat keine ha-card im Shadow-DOM.");
        return card.getBoundingClientRect().width;
      }
      if (el.shadowRoot) roots.push(el.shadowRoot);
    }
  }
  throw new Error("Auf der Seite gibt es keine room-temperature-card.");
}

/** Liest Pixel (RGB) aus einem PNG (Base64). Läuft im Browser. */
export async function readPixels(input: {
  base64: string;
  points: Record<string, number[]>;
}): Promise<Record<string, Rgb>> {
  const image = new Image();
  image.src = `data:image/png;base64,${input.base64}`;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Kein 2d-Kontext.");
  context.drawImage(image, 0, 0);
  const result: Record<string, Rgb> = {};
  for (const [name, [x = 0, y = 0]] of Object.entries(input.points)) {
    const [r, g, b] = context.getImageData(x, y, 1, 1).data;
    result[name] = [r ?? 0, g ?? 0, b ?? 0];
  }
  return result;
}
