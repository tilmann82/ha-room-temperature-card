import { expect, test } from "@playwright/test";
import {
  assertNoRenders,
  assertRendered,
  hassHasState,
  installRenderCounter,
  readRenderCounts,
} from "../support/render-count";
import { rejectionMessage } from "./fixtures";

// Harness test for the render counter in e2e-ha/support/render-count.ts (ADR 0004, "Rendering-Zählung",
// AC-28/AC-29). The browser functions run in the page, so the tests give them fake globals
// (`document`, `customElements`) and a fake card class.
//
// Contract the tests pin down:
//   installRenderCounter() -> Promise<number>   number of cards found (deep search through shadow roots);
//     wraps `render` on the prototype of customElements.get("room-temperature-card") and counts per
//     instance, plus connectedCallback calls (re-created cards); only counts from the call on.
//     Rejects with a message containing "room-temperature-card" if the element is not defined or no card exists.
//   readRenderCounts() -> Promise<{ cards: {entity, renders}[]; connections }>   awaits updateComplete of
//     all cards first; entity comes from the card's `_config.entity`.
//   hassHasState({ entityId, state }) -> boolean   true when every card's hass.states[entityId].state matches.
//   assertNoRenders(snapshot) / assertRendered(snapshot, entity)   throw Errors with clear messages.

interface FakeHass {
  states: Record<string, { state: string }>;
}

class FakeCard {
  localName = "room-temperature-card";
  shadowRoot = null;
  _config: { entity: string };
  hass?: FakeHass;
  connected = 0;
  pendingRendersOnUpdate = 0;

  constructor(entity: string) {
    this._config = { entity };
  }

  querySelectorAll() {
    return [];
  }

  connectedCallback() {
    this.connected += 1;
  }

  render() {
    return `rendered ${this._config.entity}`;
  }

  get updateComplete() {
    for (let i = 0; i < this.pendingRendersOnUpdate; i += 1) this.render();
    this.pendingRendersOnUpdate = 0;
    return Promise.resolve(true);
  }
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;
const saved = { document: g.document, customElements: g.customElements, mark: g.__e2eRender };

function mount(cards: FakeCard[], options: { nested?: boolean } = {}) {
  const host = {
    localName: "div",
    shadowRoot: { querySelectorAll: () => cards },
    querySelectorAll: () => [],
  };
  g.document = { querySelectorAll: () => (options.nested ? [host] : cards) };
  g.customElements = {
    get: (name: string) => (name === "room-temperature-card" ? FakeCard : undefined),
  };
}

test.afterEach(() => {
  g.document = saved.document;
  g.customElements = saved.customElements;
  g.__e2eRender = saved.mark;
  // The tests patch FakeCard.prototype; each file run starts with a fresh module, but tests share it.
  delete (FakeCard.prototype as unknown as G).render;
  delete (FakeCard.prototype as unknown as G).connectedCallback;
  FakeCard.prototype.render = function (this: FakeCard) {
    return `rendered ${this._config.entity}`;
  };
  FakeCard.prototype.connectedCallback = function (this: FakeCard) {
    this.connected += 1;
  };
});

test("installRenderCounter reports the number of cards it found", async () => {
  mount([new FakeCard("sensor.a"), new FakeCard("sensor.b")]);

  expect(await installRenderCounter()).toBe(2);
});

test("installRenderCounter finds cards inside shadow roots", async () => {
  mount([new FakeCard("sensor.a")], { nested: true });

  expect(await installRenderCounter()).toBe(1);
});

test("installRenderCounter rejects with a clear message when the element is not defined", async () => {
  mount([]);
  g.customElements = { get: () => undefined };

  const message = await rejectionMessage(installRenderCounter());

  expect(message).toContain("room-temperature-card");
});

test("installRenderCounter rejects with a clear message when no card is on the page", async () => {
  mount([]);

  const message = await rejectionMessage(installRenderCounter());

  expect(message).toContain("room-temperature-card");
});

test("renders after the install are counted per instance", async () => {
  const [a, b] = [new FakeCard("sensor.a"), new FakeCard("sensor.b")] as [FakeCard, FakeCard];
  mount([a, b]);
  await installRenderCounter();

  a.render();
  a.render();
  const snapshot = await readRenderCounts();

  expect(snapshot.cards).toEqual([
    { entity: "sensor.a", renders: 2 },
    { entity: "sensor.b", renders: 0 },
  ]);
});

test("renders before the install are not counted", async () => {
  const a = new FakeCard("sensor.a");
  mount([a]);
  a.render();
  await installRenderCounter();

  const snapshot = await readRenderCounts();

  expect(snapshot.cards).toEqual([{ entity: "sensor.a", renders: 0 }]);
});

test("the wrapped render still returns the original result", async () => {
  const a = new FakeCard("sensor.a");
  mount([a]);
  await installRenderCounter();

  expect(a.render()).toBe("rendered sensor.a");
});

test("readRenderCounts waits for updateComplete before reading", async () => {
  const a = new FakeCard("sensor.a");
  mount([a]);
  await installRenderCounter();
  a.pendingRendersOnUpdate = 1;

  const snapshot = await readRenderCounts();

  expect(snapshot.cards).toEqual([{ entity: "sensor.a", renders: 1 }]);
});

test("connections counts cards that were connected again after the install", async () => {
  const a = new FakeCard("sensor.a");
  mount([a]);
  await installRenderCounter();

  a.connectedCallback();
  const snapshot = await readRenderCounts();

  expect(snapshot.connections).toBe(1);
});

test("connections is 0 when no card was connected again", async () => {
  mount([new FakeCard("sensor.a")]);
  await installRenderCounter();

  expect((await readRenderCounts()).connections).toBe(0);
});

test("hassHasState is true when every card has the expected state", () => {
  const a = new FakeCard("sensor.a");
  const b = new FakeCard("sensor.b");
  a.hass = { states: { "input_boolean.x": { state: "on" } } };
  b.hass = { states: { "input_boolean.x": { state: "on" } } };
  mount([a, b]);

  expect(hassHasState({ entityId: "input_boolean.x", state: "on" })).toBe(true);
});

test("hassHasState is false when one card still has the old state", () => {
  const a = new FakeCard("sensor.a");
  const b = new FakeCard("sensor.b");
  a.hass = { states: { "input_boolean.x": { state: "on" } } };
  b.hass = { states: { "input_boolean.x": { state: "off" } } };
  mount([a, b]);

  expect(hassHasState({ entityId: "input_boolean.x", state: "on" })).toBe(false);
});

test("hassHasState is false when a card has no hass yet", () => {
  mount([new FakeCard("sensor.a")]);

  expect(hassHasState({ entityId: "input_boolean.x", state: "on" })).toBe(false);
});

test("hassHasState compares numeric states by value", () => {
  const a = new FakeCard("sensor.a");
  a.hass = { states: { "input_number.t": { state: "23.50" } } };
  mount([a]);

  expect(hassHasState({ entityId: "input_number.t", state: "23.5" })).toBe(true);
});

test("assertNoRenders passes when no card rendered and none was connected again", () => {
  expect(() =>
    assertNoRenders({ cards: [{ entity: "sensor.a", renders: 0 }], connections: 0 }),
  ).not.toThrow();
});

test("assertNoRenders names the card and the count when a card rendered", () => {
  const snapshot = {
    cards: [
      { entity: "sensor.a", renders: 0 },
      { entity: "sensor.b", renders: 3 },
    ],
    connections: 0,
  };

  expect(() => assertNoRenders(snapshot)).toThrow(/sensor\.b.*3/);
});

test("assertNoRenders reports re-created cards separately from renders", () => {
  const snapshot = { cards: [{ entity: "sensor.a", renders: 1 }], connections: 2 };

  expect(() => assertNoRenders(snapshot)).toThrow(/neu (erzeugt|verbunden)/);
});

test("assertNoRenders rejects an empty snapshot", () => {
  expect(() => assertNoRenders({ cards: [], connections: 0 })).toThrow(/room-temperature-card/);
});

test("assertRendered passes when the card for the entity rendered at least once", () => {
  const snapshot = {
    cards: [
      { entity: "sensor.a", renders: 1 },
      { entity: "sensor.b", renders: 0 },
    ],
    connections: 0,
  };

  expect(() => assertRendered(snapshot, "sensor.a")).not.toThrow();
});

test("assertRendered fails naming the entity when its card did not render", () => {
  const snapshot = { cards: [{ entity: "sensor.a", renders: 0 }], connections: 0 };

  expect(() => assertRendered(snapshot, "sensor.a")).toThrow(/sensor\.a/);
});

test("assertRendered fails when no card shows the entity", () => {
  const snapshot = { cards: [{ entity: "sensor.a", renders: 4 }], connections: 0 };

  expect(() => assertRendered(snapshot, "sensor.zzz")).toThrow(/sensor\.zzz/);
});
