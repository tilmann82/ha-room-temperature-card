import { expect, test } from "@playwright/test";
import type * as HaBrowser from "../support/ha-browser";
import { FAKE_TOKEN, rejectionMessage } from "./fixtures";

// Harness tests for e2e-ha/support/ha-browser.ts, the testable parts of the fixture `haPage`
// (ADR 0004, "Anmeldung im Browser", option 2A): AC-19 (login in the browser is the precondition
// of the live-update test), AC-15 and AC-17 (the token must not leak into messages).
//
// Contract the tests pin down:
//   buildHassTokens({ url, token, now? }) -> { origin: string; tokens: HassTokens }
//     origin = origin of `url`. tokens = { hassUrl: origin, clientId: `${origin}/`,
//     access_token: token, refresh_token: "", token_type: "Bearer", expires_in, expires }.
//     `expires` is the `exp` claim of the token (JWT payload) in milliseconds, `expires_in` the
//     remaining seconds relative to `now` (ms, default Date.now()). A token without a readable
//     `exp` claim rejects with a message that does not contain the token.
//   installHassTokens({ origin, tokens }) -> void
//     Init script (runs in the browser, serialised by addInitScript): writes
//     localStorage.hassTokens = JSON.stringify(tokens) only when location.origin === origin.
//   assertLoggedIn(currentUrl: string) -> void
//     Throws when the path is /auth/authorize: "Anmeldung im Browser fehlgeschlagen, Format von
//     hassTokens prüfen (ADR 0004, Risiko 1)".
//   assertGermanFrontend(language: string | null | undefined) -> void
//     Accepts "de" and "de-DE"; otherwise throws naming "Deutsch".
//   assertNoCardError(errorCardCount: number) -> void
//     Throws for a count above 0 with a hint at the build and the resource
//     (/local/cards/room-temperature-card.js) instead of a timeout.

let mod: typeof HaBrowser;
test.beforeAll(async () => {
  mod = await import("../support/ha-browser");
});

const ORIGIN = "http://ha-e2e-test.invalid:8123";
const EXP_SECONDS = 4_102_444_800; // 2100-01-01
const NOW_MS = 1_800_000_000_000;

function fakeJwt(payload: Record<string, unknown>): string {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${encode({ alg: "HS256", typ: "JWT" })}.${encode(payload)}.${FAKE_TOKEN}`;
}

const JWT = fakeJwt({ iss: "abc", iat: 1, exp: EXP_SECONDS });

test.describe("AC-19: buildHassTokens", () => {
  test("AC-19: uses the origin of the URL as hassUrl", () => {
    const { origin, tokens } = mod.buildHassTokens({ url: `${ORIGIN}/`, token: JWT, now: NOW_MS });

    expect(origin).toBe(ORIGIN);
    expect(tokens.hassUrl).toBe(ORIGIN);
  });

  test("AC-19: uses origin plus slash as clientId", () => {
    const { tokens } = mod.buildHassTokens({ url: ORIGIN, token: JWT, now: NOW_MS });

    expect(tokens.clientId).toBe(`${ORIGIN}/`);
  });

  test("AC-19: sets access token, empty refresh token and Bearer type", () => {
    const { tokens } = mod.buildHassTokens({ url: ORIGIN, token: JWT, now: NOW_MS });

    expect([tokens.access_token, tokens.refresh_token, tokens.token_type]).toEqual([
      JWT,
      "",
      "Bearer",
    ]);
  });

  test("AC-19: takes expires from the exp claim in milliseconds", () => {
    const { tokens } = mod.buildHassTokens({ url: ORIGIN, token: JWT, now: NOW_MS });

    expect(tokens.expires).toBe(EXP_SECONDS * 1000);
  });

  test("AC-19: derives expires_in as remaining seconds", () => {
    const { tokens } = mod.buildHassTokens({ url: ORIGIN, token: JWT, now: NOW_MS });

    expect(tokens.expires_in).toBe(EXP_SECONDS - NOW_MS / 1000);
  });

  test("AC-19: drops path and port-less defaults of the URL (origin only)", () => {
    const { origin } = mod.buildHassTokens({
      url: "http://ha-e2e-test.invalid:8123/lovelace/0?x=1",
      token: JWT,
      now: NOW_MS,
    });

    expect(origin).toBe(ORIGIN);
  });

  test("AC-17: a token without exp claim is rejected without naming the token", async () => {
    const token = fakeJwt({ iss: "abc" });

    const message = await rejectionMessage(
      Promise.resolve().then(() => mod.buildHassTokens({ url: ORIGIN, token, now: NOW_MS })),
    );

    expect(message).not.toBe("");
    expect(message).not.toContain(token);
  });

  test("AC-19: an expired token is reported as expired without naming the token", async () => {
    const token = fakeJwt({ iss: "abc", exp: NOW_MS / 1000 - 60 });

    const message = await rejectionMessage(
      Promise.resolve().then(() => mod.buildHassTokens({ url: ORIGIN, token, now: NOW_MS })),
    );

    expect(message).toContain("Token abgelaufen");
    expect(message).not.toContain(token);
    expect(message).not.toContain(FAKE_TOKEN);
  });

  test("AC-17: a token that is no JWT is rejected without naming the token", async () => {
    const message = await rejectionMessage(
      Promise.resolve().then(() =>
        mod.buildHassTokens({ url: ORIGIN, token: FAKE_TOKEN, now: NOW_MS }),
      ),
    );

    expect(message).not.toBe("");
    expect(message).not.toContain(FAKE_TOKEN);
  });
});

test.describe("AC-19: installHassTokens (init script)", () => {
  interface FakeBrowser {
    storage: Map<string, string>;
    restore: () => void;
  }

  function installFakeBrowser(origin: string): FakeBrowser {
    const storage = new Map<string, string>();
    const globals = globalThis as Record<string, unknown>;
    const previous = { location: globals.location, localStorage: globals.localStorage };
    globals.location = { origin };
    globals.localStorage = {
      setItem: (key: string, value: string) => storage.set(key, value),
      getItem: (key: string) => storage.get(key) ?? null,
    };
    return {
      storage,
      restore: () => {
        globals.location = previous.location;
        globals.localStorage = previous.localStorage;
      },
    };
  }

  test("AC-19: writes hassTokens on the HA origin", () => {
    const payload = mod.buildHassTokens({ url: ORIGIN, token: JWT, now: NOW_MS });
    const browser = installFakeBrowser(ORIGIN);
    try {
      mod.installHassTokens(payload);

      expect(JSON.parse(browser.storage.get("hassTokens") ?? "null")).toEqual(payload.tokens);
    } finally {
      browser.restore();
    }
  });

  test("AC-17: writes nothing on a foreign origin", () => {
    const payload = mod.buildHassTokens({ url: ORIGIN, token: JWT, now: NOW_MS });
    const browser = installFakeBrowser("https://example.org");
    try {
      mod.installHassTokens(payload);

      expect(browser.storage.size).toBe(0);
    } finally {
      browser.restore();
    }
  });
});

test.describe("AC-19: preconditions of haPage", () => {
  test("AC-19: accepts a dashboard URL after login", () => {
    expect(() => mod.assertLoggedIn(`${ORIGIN}/e2e-raumtemperatur/karten`)).not.toThrow();
  });

  test("AC-19: names hassTokens and ADR risk 1 when the page is on /auth/authorize", () => {
    expect(() =>
      mod.assertLoggedIn(`${ORIGIN}/auth/authorize?response_type=code&client_id=x`),
    ).toThrow(
      "Anmeldung im Browser fehlgeschlagen, Format von hassTokens prüfen (ADR 0004, Risiko 1)",
    );
  });

  test("AC-19: the login message does not contain the URL query", () => {
    const message = (() => {
      try {
        mod.assertLoggedIn(`${ORIGIN}/auth/authorize?state=${FAKE_TOKEN}`);
      } catch (error) {
        return error instanceof Error ? error.message : String(error);
      }
      return "";
    })();

    expect(message).not.toBe("");
    expect(message).not.toContain(FAKE_TOKEN);
  });

  for (const language of ["de", "de-DE"]) {
    test(`AC-19: accepts the frontend language ${language}`, () => {
      expect(() => mod.assertGermanFrontend(language)).not.toThrow();
    });
  }

  for (const language of ["en", "", null, undefined]) {
    test(`AC-19: rejects the frontend language ${JSON.stringify(language)} naming Deutsch`, () => {
      expect(() => mod.assertGermanFrontend(language)).toThrow(/Deutsch/);
    });
  }

  test("AC-19: accepts a page without HA error card", () => {
    expect(() => mod.assertNoCardError(0)).not.toThrow();
  });

  test("AC-19: an HA error card points at build and resource instead of a timeout", () => {
    expect(() => mod.assertNoCardError(1)).toThrow(
      /(?=.*Build)(?=.*\/local\/cards\/room-temperature-card\.js)/s,
    );
  });
});
