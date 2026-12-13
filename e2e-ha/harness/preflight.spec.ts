import { expect, test } from "@playwright/test";
import type * as DesiredState from "../support/desired-state";
import type * as Client from "../support/ha-client";
import type * as Preflight from "../support/preflight";
import { FAKE_TOKEN, FAKE_URL, rejectionMessage } from "./fixtures";
import {
  closedPortUrl,
  createFakeWebSocket,
  fakeClient,
  withFakeHa,
  withSilentServer,
} from "./ha-fakes";

// Harness tests for e2e-ha/support/preflight.ts (ADR 0004, preflight steps 1 to 4).
//
// Contract the tests pin down:
//   classifyAuth({ status, isAdmin? }) ->
//     { ok: true } | { ok: false; reason: "invalid-token" | "not-admin" | "unexpected-status"; message: string }
//     401/403 -> invalid-token ("Token ungültig"); 200 + isAdmin false -> not-admin ("Nutzer ist kein Admin");
//     200 + isAdmin true -> ok; any other status -> unexpected-status (message names the status).
//   versionWarning(found, expected) -> string | null
//     null when equal, otherwise a German warning that names both versions.
//   runPreflight(client: Pick<HaClient, "rest" | "currentUser">, url: string)
//       -> Promise<{ version: string; warning: string | null }>
//     Step 1 GET /api/ (network error -> reject with url and `pnpm ha:up`), step 2 status of that
//     response (-> classifyAuth message), step 3 currentUser().is_admin, step 4 GET /api/config.
//     Stops at the first failing step. A version mismatch does not reject, it sets `warning`.
//   EXPECTED_HA_VERSION (support/desired-state.ts) is "2026.12.2".

// The modules are loaded in beforeAll, so a missing module fails these tests and not the whole run.
let preflight: typeof Preflight;
let clientModule: typeof Client;
let desiredState: typeof DesiredState;
test.beforeAll(async () => {
  preflight = await import("../support/preflight");
  clientModule = await import("../support/ha-client");
  desiredState = await import("../support/desired-state");
});
const classifyAuth: typeof Preflight.classifyAuth = (input) => preflight.classifyAuth(input);
const versionWarning: typeof Preflight.versionWarning = (found, expected) =>
  preflight.versionWarning(found, expected);
const runPreflight: typeof Preflight.runPreflight = (client, url) =>
  preflight.runPreflight(client, url);
const createHaClient: typeof Client.createHaClient = (options) =>
  clientModule.createHaClient(options);

// Short injected timeout (option `timeoutMs` of createHaClient): the tests wait on the promise,
// never on a fixed delay. The test timeout below only guards against a client that never gives up.
const SHORT_TIMEOUT_MS = 100;

test.describe("AC-5: expected version", () => {
  test("AC-5: the pinned version is 2026.12.2", () => {
    expect(desiredState.EXPECTED_HA_VERSION).toBe("2026.12.2");
  });
});

test.describe("AC-4: classifyAuth distinguishes token and admin", () => {
  test("AC-4: status 401 is an invalid token", () => {
    const verdict = classifyAuth({ status: 401 });

    expect(verdict).toMatchObject({ ok: false, reason: "invalid-token" });
  });

  test("AC-4: status 403 is an invalid token", () => {
    const verdict = classifyAuth({ status: 403 });

    expect(verdict).toMatchObject({ ok: false, reason: "invalid-token" });
  });

  test("AC-4: invalid token message says Token ungültig and not kein Admin", () => {
    const verdict = classifyAuth({ status: 401 });

    expect(verdict.ok).toBe(false);
    if (verdict.ok) return;
    expect(verdict.message).toContain("Token ungültig");
    expect(verdict.message).not.toContain("kein Admin");
  });

  test("AC-4: a valid token of a non-admin is reported as not-admin", () => {
    const verdict = classifyAuth({ status: 200, isAdmin: false });

    expect(verdict).toMatchObject({ ok: false, reason: "not-admin" });
  });

  test("AC-4: not-admin message says Nutzer ist kein Admin and not Token ungültig", () => {
    const verdict = classifyAuth({ status: 200, isAdmin: false });

    expect(verdict.ok).toBe(false);
    if (verdict.ok) return;
    expect(verdict.message).toContain("Nutzer ist kein Admin");
    expect(verdict.message).not.toContain("Token ungültig");
  });

  test("AC-4: a valid token of an admin is ok", () => {
    expect(classifyAuth({ status: 200, isAdmin: true })).toEqual({ ok: true });
  });

  test("AC-4: an unexpected status is neither invalid token nor not-admin", () => {
    const verdict = classifyAuth({ status: 500 });

    expect(verdict).toMatchObject({ ok: false, reason: "unexpected-status" });
  });

  test("AC-4: unexpected status message names the status", () => {
    const verdict = classifyAuth({ status: 500 });

    expect(verdict.ok).toBe(false);
    if (verdict.ok) return;
    expect(verdict.message).toContain("500");
  });
});

test.describe("AC-5: versionWarning", () => {
  test("AC-5: equal versions give no warning", () => {
    expect(versionWarning("2026.12.2", "2026.12.2")).toBeNull();
  });

  test("AC-5: a different version names the found version", () => {
    expect(versionWarning("2026.11.0", "2026.12.2")).toContain("2026.11.0");
  });

  test("AC-5: a different version names the expected version", () => {
    expect(versionWarning("2026.11.0", "2026.12.2")).toContain("2026.12.2");
  });

  test("AC-5: the message is marked as a warning", () => {
    expect(versionWarning("2026.11.0", "2026.12.2")).toMatch(/warnung/i);
  });
});

test.describe("AC-3: preflight step 1, reachability", () => {
  test("AC-3: an unreachable instance rejects with the url in the message", async () => {
    const { client } = fakeClient({ apiError: new TypeError("fetch failed") });

    const message = await rejectionMessage(runPreflight(client, FAKE_URL));

    expect(message).toContain(FAKE_URL);
  });

  test("AC-3: an unreachable instance points to pnpm ha:up", async () => {
    const { client } = fakeClient({ apiError: new TypeError("fetch failed") });

    const message = await rejectionMessage(runPreflight(client, FAKE_URL));

    expect(message).toContain("pnpm ha:up");
  });

  test("AC-3: an unreachable instance is not reported as invalid token", async () => {
    const { client } = fakeClient({ apiError: new TypeError("fetch failed") });

    const message = await rejectionMessage(runPreflight(client, FAKE_URL));

    expect(message).not.toBe("");
    expect(message).not.toContain("Token ungültig");
  });

  test("AC-3: no further step runs after an unreachable instance", async () => {
    const { client, calls } = fakeClient({ apiError: new TypeError("fetch failed") });

    await rejectionMessage(runPreflight(client, FAKE_URL));

    expect(calls).toEqual(["GET /api/"]);
  });

  test("AC-3: the real client against a closed port gives url and pnpm ha:up", async () => {
    const url = await closedPortUrl();
    const client = createHaClient({ url, token: FAKE_TOKEN });

    const message = await rejectionMessage(runPreflight(client, url));

    expect(message).toContain(url);
    expect(message).toContain("pnpm ha:up");
  });

  test("AC-3: the message for an unreachable instance does not contain the token", async () => {
    const url = await closedPortUrl();
    const client = createHaClient({ url, token: FAKE_TOKEN });

    const message = await rejectionMessage(runPreflight(client, url));

    expect(message).not.toBe("");
    expect(message.includes(FAKE_TOKEN), "message contains the token").toBe(false);
  });
});

test.describe("AC-3: preflight step 1, instance that does not answer in time", () => {
  test.describe.configure({ timeout: 5_000 });

  test("AC-3: a timeout in step 1 names the url", async () => {
    await withSilentServer(async (url) => {
      const client = createHaClient({ url, token: FAKE_TOKEN, timeoutMs: SHORT_TIMEOUT_MS });

      const message = await rejectionMessage(runPreflight(client, url));

      expect(message).toContain(url);
    });
  });

  test("AC-3: a timeout in step 1 points to pnpm ha:up", async () => {
    await withSilentServer(async (url) => {
      const client = createHaClient({ url, token: FAKE_TOKEN, timeoutMs: SHORT_TIMEOUT_MS });

      const message = await rejectionMessage(runPreflight(client, url));

      expect(message).toContain("pnpm ha:up");
    });
  });

  test("AC-15: a timeout in step 1 does not contain the token", async () => {
    await withSilentServer(async (url) => {
      const client = createHaClient({ url, token: FAKE_TOKEN, timeoutMs: SHORT_TIMEOUT_MS });

      const message = await rejectionMessage(runPreflight(client, url));

      expect(message).not.toBe("");
      expect(message.includes(FAKE_TOKEN), "message contains the token").toBe(false);
    });
  });
});

test.describe("AC-3: preflight step 2, instance answers with a server error", () => {
  test("AC-3: a 5xx status names the url", async () => {
    const { client } = fakeClient({ apiStatus: 503 });

    const message = await rejectionMessage(runPreflight(client, FAKE_URL));

    expect(message).toContain(FAKE_URL);
  });

  test("AC-3: a 5xx status points to pnpm ha:up", async () => {
    const { client } = fakeClient({ apiStatus: 503 });

    const message = await rejectionMessage(runPreflight(client, FAKE_URL));

    expect(message).toContain("pnpm ha:up");
  });

  test("AC-4: a 5xx status is not reported as invalid token", async () => {
    const { client } = fakeClient({ apiStatus: 503 });

    const message = await rejectionMessage(runPreflight(client, FAKE_URL));

    expect(message).not.toBe("");
    expect(message).not.toContain("Token ungültig");
  });
});

test.describe("AC-4: preflight step 3, answer of auth/current_user", () => {
  test("AC-4: a user without a boolean is_admin aborts with unexpected answer", async () => {
    const socket = createFakeWebSocket({
      onCommand: () => ({ result: { id: "abc", name: "e2e", is_owner: false } }),
    });
    await withFakeHa(
      () => ({ status: 200, json: { message: "API running.", version: "2026.12.2" } }),
      async (fake) => {
        const client = createHaClient({
          url: fake.url,
          token: FAKE_TOKEN,
          webSocket: socket.WebSocketImpl,
        });

        const message = await rejectionMessage(runPreflight(client, fake.url));

        expect(message).toMatch(/unerwartete Antwort/i);
      },
    );
  });

  test("AC-4: a user without a boolean is_admin is not silently treated as admin", async () => {
    const socket = createFakeWebSocket({
      onCommand: () => ({ result: { id: "abc", name: "e2e", is_owner: false, is_admin: "yes" } }),
    });
    await withFakeHa(
      () => ({ status: 200, json: { message: "API running.", version: "2026.12.2" } }),
      async (fake) => {
        const client = createHaClient({
          url: fake.url,
          token: FAKE_TOKEN,
          webSocket: socket.WebSocketImpl,
        });

        const message = await rejectionMessage(runPreflight(client, fake.url));

        expect(message).not.toBe("");
        expect(message).not.toContain("kein Admin");
      },
    );
  });
});

test.describe("AC-4: preflight steps 2 and 3, token and admin", () => {
  test("AC-4: status 401 rejects with Token ungültig", async () => {
    const { client } = fakeClient({ apiStatus: 401 });

    const message = await rejectionMessage(runPreflight(client, FAKE_URL));

    expect(message).toContain("Token ungültig");
    expect(message).not.toContain("kein Admin");
  });

  test("AC-4: status 403 rejects with Token ungültig", async () => {
    const { client } = fakeClient({ apiStatus: 403 });

    const message = await rejectionMessage(runPreflight(client, FAKE_URL));

    expect(message).toContain("Token ungültig");
  });

  test("AC-4: an invalid token stops before the admin check and the version check", async () => {
    const { client, calls } = fakeClient({ apiStatus: 401 });

    await rejectionMessage(runPreflight(client, FAKE_URL));

    expect(calls).toEqual(["GET /api/"]);
  });

  test("AC-4: a non-admin rejects with Nutzer ist kein Admin", async () => {
    const { client } = fakeClient({ isAdmin: false });

    const message = await rejectionMessage(runPreflight(client, FAKE_URL));

    expect(message).toContain("Nutzer ist kein Admin");
    expect(message).not.toContain("Token ungültig");
  });

  test("AC-4: a non-admin stops before the version check", async () => {
    const { client, calls } = fakeClient({ isAdmin: false });

    await rejectionMessage(runPreflight(client, FAKE_URL));

    expect(calls).toEqual(["GET /api/", "currentUser"]);
  });

  test("AC-4: the real client against a rejecting server never leaks the token", async () => {
    await withFakeHa(
      () => ({ status: 401, json: { message: "401: Unauthorized" } }),
      async (fake) => {
        const client = createHaClient({ url: fake.url, token: FAKE_TOKEN });

        const message = await rejectionMessage(runPreflight(client, fake.url));

        expect(message).toContain("Token ungültig");
        expect(message.includes(FAKE_TOKEN), "message contains the token").toBe(false);
      },
    );
  });

  test("AC-4: the real client reports a non-admin from auth/current_user", async () => {
    const socket = createFakeWebSocket({
      onCommand: () => ({
        result: { id: "abc", name: "e2e", is_owner: false, is_admin: false },
      }),
    });
    await withFakeHa(
      () => ({ status: 200, json: { message: "API running." } }),
      async (fake) => {
        const client = createHaClient({
          url: fake.url,
          token: FAKE_TOKEN,
          webSocket: socket.WebSocketImpl,
        });

        const message = await rejectionMessage(runPreflight(client, fake.url));

        expect(message).toContain("Nutzer ist kein Admin");
      },
    );
  });
});

// Contract extension (AC-9, review findings H-B, H-C): failures of steps 3 and 4 name the step
// ("Admin", "Version"), the url and `pnpm ha:up`; an /api/config status other than 200 is
// reported as "Unerwartete Antwort (HTTP n)".
test.describe("AC-9: preflight step 3, WebSocket failure", () => {
  const failing = () =>
    fakeClient({ currentUserError: new Error("HA-WebSocket (auth/current_user): Verbindung") });

  test("AC-9: the message names the step Admin", async () => {
    const message = await rejectionMessage(runPreflight(failing().client, FAKE_URL));

    expect(message).toContain("Admin");
  });

  test("AC-3: the message names the url and pnpm ha:up", async () => {
    const message = await rejectionMessage(runPreflight(failing().client, FAKE_URL));

    expect(message).toContain(FAKE_URL);
    expect(message).toContain("pnpm ha:up");
  });

  test("AC-9: the version check does not run after the failure", async () => {
    const { client, calls } = failing();

    await rejectionMessage(runPreflight(client, FAKE_URL));

    expect(calls).not.toContain("GET /api/config");
  });
});

test.describe("AC-9: preflight step 4, /api/config failure", () => {
  test("AC-9: a transport error names the step Version, the url and pnpm ha:up", async () => {
    const { client } = fakeClient({ configError: new TypeError("fetch failed") });

    const message = await rejectionMessage(runPreflight(client, FAKE_URL));

    expect(message).toContain("Version");
    expect(message).toContain(FAKE_URL);
    expect(message).toContain("pnpm ha:up");
  });

  test("AC-9: status 500 is reported as Unerwartete Antwort (HTTP 500)", async () => {
    const { client } = fakeClient({ configStatus: 500 });

    const message = await rejectionMessage(runPreflight(client, FAKE_URL));

    expect(message).toMatch(/Unerwartete Antwort.*\(HTTP 500\)/);
  });

  test("AC-9: status 404 is reported as Unerwartete Antwort (HTTP 404)", async () => {
    const { client } = fakeClient({ configStatus: 404 });

    const message = await rejectionMessage(runPreflight(client, FAKE_URL));

    expect(message).toMatch(/Unerwartete Antwort.*\(HTTP 404\)/);
  });

  test("AC-9: a bad status names the step Version", async () => {
    const { client } = fakeClient({ configStatus: 503 });

    const message = await rejectionMessage(runPreflight(client, FAKE_URL));

    expect(message).toContain("Version");
  });
});

test.describe("AC-5: preflight step 4, version", () => {
  test("AC-5: the expected version resolves without a warning", async () => {
    const { client } = fakeClient({ version: "2026.12.2" });

    const result = await runPreflight(client, FAKE_URL);

    expect(result).toEqual({ version: "2026.12.2", warning: null });
  });

  test("AC-5: a different version resolves instead of aborting", async () => {
    const { client } = fakeClient({ version: "2026.11.0" });

    const result = await runPreflight(client, FAKE_URL);

    expect(result.version).toBe("2026.11.0");
  });

  test("AC-5: a different version yields a warning with found and expected version", async () => {
    const { client } = fakeClient({ version: "2026.11.0" });

    const result = await runPreflight(client, FAKE_URL);

    expect(result.warning).toContain("2026.11.0");
    expect(result.warning).toContain("2026.12.2");
  });

  test("AC-5: all four steps run in order for a healthy instance", async () => {
    const { client, calls } = fakeClient();

    await runPreflight(client, FAKE_URL);

    expect(calls).toEqual(["GET /api/", "currentUser", "GET /api/config"]);
  });
});
