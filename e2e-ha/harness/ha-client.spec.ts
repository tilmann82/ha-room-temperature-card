import { expect, test } from "@playwright/test";
import type * as Client from "../support/ha-client";
import { FAKE_TOKEN, rejectionMessage } from "./fixtures";
import { closedPortUrl, createFakeWebSocket, withFakeHa, withSilentServer } from "./ha-fakes";

// Harness tests for e2e-ha/support/ha-client.ts (ADR 0004, decision 3A): REST with fetch,
// WebSocket handshake and `auth/current_user`. REST runs against a local HTTP server, the
// WebSocket is injected. Used by AC-3 (unreachable), AC-4 (token, admin) and AC-15 (no token in errors).
//
// Contract the tests pin down:
//   createHaClient({ url, token, webSocket?, timeoutMs? }) -> HaClient
//     url: base URL, with or without trailing slash; webSocket: WebSocket implementation (default: global);
//     timeoutMs: upper bound per REST request and per WebSocket call (default 10 s), the failure
//     message then says "Zeitüberschreitung"
//   client.rest(method, path, body?) -> Promise<{ status: number; body: unknown }>
//     Sends `Authorization: Bearer <token>`. HTTP error statuses are returned, not thrown.
//     Network errors reject with a message that names method and path, never the token. When the
//     error has `cause.code` (e.g. ECONNREFUSED, ENOTFOUND), only that code string is appended,
//     never the cause itself (its message may contain host, port or headers).
//   client.callWs(message) -> Promise<unknown>
//     Opens <ws-url>/api/websocket, answers auth_required with {type:"auth", access_token}, sends the
//     message with a numeric `id`, resolves with `result`, closes the socket afterwards.
//     Rejects when auth fails ("auth_invalid" in the message), when the command fails (type and
//     error code in the message) or when the connection fails. Never the token in a message.
//   client.currentUser() -> Promise<{ id: string; name: string; is_owner: boolean; is_admin: boolean }>
//     Same as callWs({ type: "auth/current_user" }).

// The module is loaded in beforeAll, so a missing module fails these tests and not the whole run.
let clientModule: typeof Client;
test.beforeAll(async () => {
  clientModule = await import("../support/ha-client");
});
const createHaClient: typeof Client.createHaClient = (options) =>
  clientModule.createHaClient(options);

const USER = { id: "abc", name: "e2e", is_owner: false, is_admin: true };

// Short injected timeout (option `timeoutMs`): tests wait on the promise, never on a fixed delay.
const SHORT_TIMEOUT_MS = 100;

test.describe("AC-4: REST requests of the client", () => {
  test("AC-4: sends the token as bearer authorization", async () => {
    await withFakeHa(
      () => ({ status: 200, json: { message: "API running." } }),
      async (fake) => {
        const client = createHaClient({ url: fake.url, token: FAKE_TOKEN });

        await client.rest("GET", "/api/");

        expect(fake.requests[0]?.headers.authorization).toBe(`Bearer ${FAKE_TOKEN}`);
      },
    );
  });

  test("AC-4: requests the given method and path", async () => {
    await withFakeHa(
      () => ({ status: 200, json: {} }),
      async (fake) => {
        const client = createHaClient({ url: fake.url, token: FAKE_TOKEN });

        await client.rest("GET", "/api/config");

        expect([fake.requests[0]?.method, fake.requests[0]?.path]).toEqual(["GET", "/api/config"]);
      },
    );
  });

  test("AC-4: a trailing slash on the base url does not double the slash", async () => {
    await withFakeHa(
      () => ({ status: 200, json: {} }),
      async (fake) => {
        const client = createHaClient({ url: `${fake.url}/`, token: FAKE_TOKEN });

        await client.rest("GET", "/api/");

        expect(fake.requests[0]?.path).toBe("/api/");
      },
    );
  });

  test("AC-4: returns status, parsed JSON body and the raw text", async () => {
    await withFakeHa(
      () => ({ status: 200, json: { version: "2026.12.2" } }),
      async (fake) => {
        const client = createHaClient({ url: fake.url, token: FAKE_TOKEN });

        const response = await client.rest("GET", "/api/config");

        expect(response).toEqual({
          status: 200,
          body: { version: "2026.12.2" },
          text: JSON.stringify({ version: "2026.12.2" }),
        });
      },
    );
  });

  test("AC-4: returns status 401 instead of throwing", async () => {
    await withFakeHa(
      () => ({ status: 401, json: { message: "nope" } }),
      async (fake) => {
        const client = createHaClient({ url: fake.url, token: FAKE_TOKEN });

        const response = await client.rest("GET", "/api/");

        expect(response.status).toBe(401);
      },
    );
  });

  test("AC-4: sends a JSON body with POST", async () => {
    await withFakeHa(
      () => ({ status: 200, json: {} }),
      async (fake) => {
        const client = createHaClient({ url: fake.url, token: FAKE_TOKEN });

        await client.rest("POST", "/api/states/sensor.x", { state: "1" });

        const request = fake.requests[0];
        expect([request?.method, request?.headers["content-type"], request?.body]).toEqual([
          "POST",
          "application/json",
          JSON.stringify({ state: "1" }),
        ]);
      },
    );
  });
});

test.describe("AC-3: REST errors name method and path but never the token", () => {
  test("AC-3: an unreachable instance rejects", async () => {
    const client = createHaClient({ url: await closedPortUrl(), token: FAKE_TOKEN });

    await expect(client.rest("GET", "/api/")).rejects.toThrow();
  });

  test("AC-3: rejection message names method and path", async () => {
    const client = createHaClient({ url: await closedPortUrl(), token: FAKE_TOKEN });

    const message = await rejectionMessage(client.rest("GET", "/api/"));

    expect(message).toContain("GET /api/");
  });

  test("AC-15: rejection message does not contain the token", async () => {
    const client = createHaClient({ url: await closedPortUrl(), token: FAKE_TOKEN });

    const message = await rejectionMessage(client.rest("GET", "/api/"));

    expect(message).not.toBe("");
    expect(message.includes(FAKE_TOKEN), "message contains the token").toBe(false);
  });

  test("AC-3: a refused connection appends the error code ECONNREFUSED", async () => {
    const client = createHaClient({ url: await closedPortUrl(), token: FAKE_TOKEN });

    const message = await rejectionMessage(client.rest("GET", "/api/"));

    expect(message).toContain("ECONNREFUSED");
  });

  test("AC-15: only the code of the cause is appended, never the cause message", async () => {
    const original = globalThis.fetch;
    const cause = Object.assign(new Error(`connect failed for ${FAKE_TOKEN} at 10.1.2.3:8123`), {
      code: "ECONNRESET",
    });
    globalThis.fetch = (async () => {
      throw new TypeError("fetch failed", { cause });
    }) as typeof fetch;
    try {
      const client = createHaClient({ url: "http://127.0.0.1:1", token: FAKE_TOKEN });

      const message = await rejectionMessage(client.rest("GET", "/api/"));

      expect(message).toContain("ECONNRESET");
      expect(message.includes(FAKE_TOKEN), "message contains the token").toBe(false);
      expect(message).not.toContain("10.1.2.3");
    } finally {
      globalThis.fetch = original;
    }
  });

  test("AC-3: an error without a cause code still gives method and path", async () => {
    const original = globalThis.fetch;
    globalThis.fetch = (async () => {
      throw new TypeError("fetch failed");
    }) as typeof fetch;
    try {
      const client = createHaClient({ url: "http://127.0.0.1:1", token: FAKE_TOKEN });

      const message = await rejectionMessage(client.rest("GET", "/api/"));

      expect(message).toContain("GET /api/");
    } finally {
      globalThis.fetch = original;
    }
  });
});

test.describe("AC-3: REST request that is never answered", () => {
  // Guards against a client without timeout; the injected timeout is far shorter.
  test.describe.configure({ timeout: 5_000 });

  test("AC-3: rejects with Zeitüberschreitung", async () => {
    await withSilentServer(async (url) => {
      const client = createHaClient({ url, token: FAKE_TOKEN, timeoutMs: SHORT_TIMEOUT_MS });

      const message = await rejectionMessage(client.rest("GET", "/api/"));

      expect(message).toContain("Zeitüberschreitung");
    });
  });

  test("AC-3: the timeout message names method and path", async () => {
    await withSilentServer(async (url) => {
      const client = createHaClient({ url, token: FAKE_TOKEN, timeoutMs: SHORT_TIMEOUT_MS });

      const message = await rejectionMessage(client.rest("GET", "/api/config"));

      expect(message).toContain("GET /api/config");
    });
  });

  test("AC-15: the timeout message does not contain the token", async () => {
    await withSilentServer(async (url) => {
      const client = createHaClient({ url, token: FAKE_TOKEN, timeoutMs: SHORT_TIMEOUT_MS });

      const message = await rejectionMessage(client.rest("GET", "/api/"));

      expect(message).not.toBe("");
      expect(message.includes(FAKE_TOKEN), "message contains the token").toBe(false);
    });
  });
});

test.describe("AC-3: WebSocket that falls silent", () => {
  test.describe.configure({ timeout: 5_000 });
  const BASE = "http://ha.example:8123";

  test("AC-3: no result after auth_ok rejects with Zeitüberschreitung", async () => {
    const socket = createFakeWebSocket({ silence: "no-result" });
    const client = createHaClient({
      url: BASE,
      token: FAKE_TOKEN,
      webSocket: socket.WebSocketImpl,
      timeoutMs: SHORT_TIMEOUT_MS,
    });

    const message = await rejectionMessage(client.callWs({ type: "lovelace/resources" }));

    expect(message).toContain("Zeitüberschreitung");
  });

  test("AC-3: the timeout message names the command type", async () => {
    const socket = createFakeWebSocket({ silence: "no-result" });
    const client = createHaClient({
      url: BASE,
      token: FAKE_TOKEN,
      webSocket: socket.WebSocketImpl,
      timeoutMs: SHORT_TIMEOUT_MS,
    });

    const message = await rejectionMessage(client.callWs({ type: "lovelace/resources" }));

    expect(message).toContain("lovelace/resources");
  });

  test("AC-3: no auth_required at all rejects with Zeitüberschreitung", async () => {
    const socket = createFakeWebSocket({ silence: "no-greeting" });
    const client = createHaClient({
      url: BASE,
      token: FAKE_TOKEN,
      webSocket: socket.WebSocketImpl,
      timeoutMs: SHORT_TIMEOUT_MS,
    });

    const message = await rejectionMessage(client.currentUser());

    expect(message).toContain("Zeitüberschreitung");
  });

  test("AC-3: the socket is closed after a timeout", async () => {
    const socket = createFakeWebSocket({ silence: "no-result" });
    const client = createHaClient({
      url: BASE,
      token: FAKE_TOKEN,
      webSocket: socket.WebSocketImpl,
      timeoutMs: SHORT_TIMEOUT_MS,
    });

    await rejectionMessage(client.callWs({ type: "lovelace/resources" }));

    expect(socket.closed()).toBeGreaterThanOrEqual(1);
  });

  test("AC-15: the timeout message does not contain the token", async () => {
    const socket = createFakeWebSocket({ silence: "no-result" });
    const client = createHaClient({
      url: BASE,
      token: FAKE_TOKEN,
      webSocket: socket.WebSocketImpl,
      timeoutMs: SHORT_TIMEOUT_MS,
    });

    const message = await rejectionMessage(client.callWs({ type: "lovelace/resources" }));

    expect(message).not.toBe("");
    expect(message.includes(FAKE_TOKEN), "message contains the token").toBe(false);
  });
});

test.describe("AC-4: WebSocket frames that cannot be understood", () => {
  test.describe.configure({ timeout: 5_000 });
  const BASE = "http://ha.example:8123";

  test("AC-4: a frame that is not JSON rejects with Ungültige Antwort", async () => {
    const socket = createFakeWebSocket({ malformedFrame: true });
    const client = createHaClient({
      url: BASE,
      token: FAKE_TOKEN,
      webSocket: socket.WebSocketImpl,
    });

    const message = await rejectionMessage(client.currentUser());

    expect(message).toContain("Ungültige Antwort");
  });

  test("AC-15: the message for a broken frame does not contain the token", async () => {
    const socket = createFakeWebSocket({ malformedFrame: true });
    const client = createHaClient({
      url: BASE,
      token: FAKE_TOKEN,
      webSocket: socket.WebSocketImpl,
    });

    const message = await rejectionMessage(client.currentUser());

    expect(message).not.toBe("");
    expect(message.includes(FAKE_TOKEN), "message contains the token").toBe(false);
  });

  test("AC-4: the socket is closed after a broken frame", async () => {
    const socket = createFakeWebSocket({ malformedFrame: true });
    const client = createHaClient({
      url: BASE,
      token: FAKE_TOKEN,
      webSocket: socket.WebSocketImpl,
    });

    await rejectionMessage(client.currentUser());

    expect(socket.closed()).toBeGreaterThanOrEqual(1);
  });

  test("AC-4: a user without a boolean is_admin rejects with unexpected answer", async () => {
    const socket = createFakeWebSocket({
      onCommand: () => ({ result: { id: "abc", name: "e2e", is_owner: false } }),
    });
    const client = createHaClient({
      url: BASE,
      token: FAKE_TOKEN,
      webSocket: socket.WebSocketImpl,
    });

    const message = await rejectionMessage(client.currentUser());

    expect(message).toMatch(/unerwartete Antwort/i);
  });
});

test.describe("AC-4: WebSocket handshake and auth/current_user", () => {
  const BASE = "http://ha.example:8123";

  test("AC-4: connects to /api/websocket with the ws scheme", async () => {
    const socket = createFakeWebSocket({ onCommand: () => ({ result: USER }) });
    const client = createHaClient({
      url: BASE,
      token: FAKE_TOKEN,
      webSocket: socket.WebSocketImpl,
    });

    await client.currentUser();

    expect(socket.urls).toEqual(["ws://ha.example:8123/api/websocket"]);
  });

  test("AC-4: uses wss for an https instance, even with trailing slash", async () => {
    const socket = createFakeWebSocket({ onCommand: () => ({ result: USER }) });
    const client = createHaClient({
      url: "https://ha.example/",
      token: FAKE_TOKEN,
      webSocket: socket.WebSocketImpl,
    });

    await client.currentUser();

    expect(socket.urls).toEqual(["wss://ha.example/api/websocket"]);
  });

  test("AC-4: answers auth_required with the access token", async () => {
    const socket = createFakeWebSocket({ onCommand: () => ({ result: USER }) });
    const client = createHaClient({
      url: BASE,
      token: FAKE_TOKEN,
      webSocket: socket.WebSocketImpl,
    });

    await client.currentUser();

    expect(socket.sent[0]).toEqual({ type: "auth", access_token: FAKE_TOKEN });
  });

  test("AC-4: sends auth/current_user with a numeric id after auth", async () => {
    const socket = createFakeWebSocket({ onCommand: () => ({ result: USER }) });
    const client = createHaClient({
      url: BASE,
      token: FAKE_TOKEN,
      webSocket: socket.WebSocketImpl,
    });

    await client.currentUser();

    const command = socket.sent[1];
    expect([command?.type, typeof command?.id]).toEqual(["auth/current_user", "number"]);
  });

  test("AC-4: resolves with the user of the result, including is_admin", async () => {
    const socket = createFakeWebSocket({ onCommand: () => ({ result: USER }) });
    const client = createHaClient({
      url: BASE,
      token: FAKE_TOKEN,
      webSocket: socket.WebSocketImpl,
    });

    const user = await client.currentUser();

    expect(user).toEqual(USER);
  });

  test("AC-4: callWs resolves with the result of any command", async () => {
    const socket = createFakeWebSocket({ onCommand: () => ({ result: [{ id: "r1" }] }) });
    const client = createHaClient({
      url: BASE,
      token: FAKE_TOKEN,
      webSocket: socket.WebSocketImpl,
    });

    const result = await client.callWs({ type: "lovelace/resources" });

    expect(result).toEqual([{ id: "r1" }]);
  });

  test("AC-4: closes the socket after the call", async () => {
    const socket = createFakeWebSocket({ onCommand: () => ({ result: USER }) });
    const client = createHaClient({
      url: BASE,
      token: FAKE_TOKEN,
      webSocket: socket.WebSocketImpl,
    });

    await client.currentUser();

    expect(socket.closed()).toBeGreaterThanOrEqual(1);
  });

  test("AC-4: rejected authentication names auth_invalid", async () => {
    const socket = createFakeWebSocket({ auth: "invalid" });
    const client = createHaClient({
      url: BASE,
      token: FAKE_TOKEN,
      webSocket: socket.WebSocketImpl,
    });

    const message = await rejectionMessage(client.currentUser());

    expect(message).toContain("auth_invalid");
  });

  test("AC-15: rejected authentication does not leak the token", async () => {
    const socket = createFakeWebSocket({ auth: "invalid" });
    const client = createHaClient({
      url: BASE,
      token: FAKE_TOKEN,
      webSocket: socket.WebSocketImpl,
    });

    const message = await rejectionMessage(client.currentUser());

    expect(message).not.toBe("");
    expect(message.includes(FAKE_TOKEN), "message contains the token").toBe(false);
  });

  test("AC-4: a failed command names type and error code", async () => {
    const socket = createFakeWebSocket({
      onCommand: () => ({ error: { code: "unauthorized", message: "Unauthorized" } }),
    });
    const client = createHaClient({
      url: BASE,
      token: FAKE_TOKEN,
      webSocket: socket.WebSocketImpl,
    });

    const message = await rejectionMessage(client.callWs({ type: "lovelace/resources" }));

    expect(message).toContain("lovelace/resources");
    expect(message).toContain("unauthorized");
  });

  test("AC-3: a failing connection rejects with a message that names the WebSocket", async () => {
    const socket = createFakeWebSocket({ connect: "error" });
    const client = createHaClient({
      url: BASE,
      token: FAKE_TOKEN,
      webSocket: socket.WebSocketImpl,
    });

    const message = await rejectionMessage(client.currentUser());

    expect(message).toContain("WebSocket");
  });

  test("AC-15: a failing connection does not leak the token", async () => {
    const socket = createFakeWebSocket({ connect: "error" });
    const client = createHaClient({
      url: BASE,
      token: FAKE_TOKEN,
      webSocket: socket.WebSocketImpl,
    });

    const message = await rejectionMessage(client.currentUser());

    expect(message).not.toBe("");
    expect(message.includes(FAKE_TOKEN), "message contains the token").toBe(false);
  });
});
