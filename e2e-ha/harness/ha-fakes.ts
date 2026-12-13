import { createServer, type IncomingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";
import type { HaClient } from "../support/ha-client";

// Test doubles for the harness tests of increment 3 (ADR 0004, `ha-client` and preflight).
// No real Home Assistant, no real network beyond 127.0.0.1.

export type WsMessage = Record<string, unknown>;

export interface RecordedRequest {
  method: string;
  path: string;
  headers: IncomingHttpHeaders;
  body: string;
}

export interface FakeHaResponse {
  status: number;
  json?: unknown;
}

export interface FakeHa {
  /** Base URL without trailing slash, e.g. http://127.0.0.1:41234 */
  url: string;
  requests: RecordedRequest[];
}

/** Runs `run` against a local HTTP server that answers every request through `respond`. */
export async function withFakeHa<T>(
  respond: (request: RecordedRequest) => FakeHaResponse,
  run: (fake: FakeHa) => Promise<T>,
): Promise<T> {
  const requests: RecordedRequest[] = [];
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      const recorded: RecordedRequest = {
        method: req.method ?? "",
        path: req.url ?? "",
        headers: req.headers,
        body: Buffer.concat(chunks).toString("utf8"),
      };
      requests.push(recorded);
      const answer = respond(recorded);
      res.statusCode = answer.status;
      res.setHeader("content-type", "application/json");
      res.end(answer.json === undefined ? "" : JSON.stringify(answer.json));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  try {
    return await run({ url: `http://127.0.0.1:${port}`, requests });
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

export type PreflightClient = Pick<HaClient, "rest" | "currentUser">;

export interface FakeClient {
  client: PreflightClient;
  calls: string[];
}

export interface FakeClientOptions {
  apiStatus?: number;
  apiError?: Error;
  isAdmin?: boolean;
  version?: string;
  /** Status of GET /api/config. Default: 200. */
  configStatus?: number;
  /** GET /api/config rejects with this error (transport failure). */
  configError?: Error;
  /** currentUser() rejects with this error (WebSocket failure). */
  currentUserError?: Error;
}

/** In-memory stand-in for the HA client as the preflight uses it; records the calls in order. */
export function fakeClient(options: FakeClientOptions = {}): FakeClient {
  const calls: string[] = [];
  const client: PreflightClient = {
    rest: async (method, path) => {
      calls.push(`${method} ${path}`);
      if (path === "/api/") {
        if (options.apiError) throw options.apiError;
        const body = { message: "API running." };
        return { status: options.apiStatus ?? 200, body, text: JSON.stringify(body) };
      }
      if (options.configError) throw options.configError;
      const body = { version: options.version ?? "2026.12.2" };
      return { status: options.configStatus ?? 200, body, text: JSON.stringify(body) };
    },
    currentUser: async () => {
      calls.push("currentUser");
      if (options.currentUserError) throw options.currentUserError;
      return { id: "abc", name: "e2e", is_owner: false, is_admin: options.isAdmin ?? true };
    },
  };
  return { client, calls };
}

/** Runs `run` against a local HTTP server that accepts requests but never answers them. */
export async function withSilentServer<T>(run: (url: string) => Promise<T>): Promise<T> {
  const server = createServer(() => {
    // Intentionally no response: the client has to give up on its own.
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  try {
    return await run(`http://127.0.0.1:${port}`);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

/** URL of a local port nobody listens on: connecting fails immediately with ECONNREFUSED. */
export async function closedPortUrl(): Promise<string> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return `http://127.0.0.1:${port}`;
}

export interface FakeSocketScript {
  /** Answer to the auth message. Default: "ok". */
  auth?: "ok" | "invalid";
  /** "error": the connection cannot be established. Default: "ok". */
  connect?: "ok" | "error";
  /**
   * "no-greeting": the socket opens but the server never sends auth_required.
   * "no-result": auth succeeds but the command is never answered.
   */
  silence?: "no-greeting" | "no-result";
  /** The server greets with a frame that is not valid JSON. */
  malformedFrame?: boolean;
  /** Answer to a command after auth. Default: success with result null. */
  onCommand?: (
    command: WsMessage,
  ) => { result: unknown } | { error: { code: string; message: string } };
}

export interface FakeWebSocketHandle {
  /** Pass this as the WebSocket implementation of the client. */
  WebSocketImpl: typeof WebSocket;
  urls: string[];
  /** Every message the client sent, parsed, in order. */
  sent: WsMessage[];
  closed: () => number;
}

type Handler = ((event: Event) => void) | null;

/** Scripted stand-in for the WebSocket of Home Assistant (auth_required, auth, command, result). */
export function createFakeWebSocket(script: FakeSocketScript = {}): FakeWebSocketHandle {
  const urls: string[] = [];
  const sent: WsMessage[] = [];
  let closed = 0;

  class FakeWebSocket extends EventTarget {
    readyState = 0;
    private readonly handlers = new Map<string, { handler: Handler; listener: EventListener }>();

    constructor(url: string | URL) {
      super();
      urls.push(String(url));
      queueMicrotask(() => this.start());
    }

    get onopen(): Handler {
      return this.handlerFor("open");
    }
    set onopen(handler: Handler) {
      this.setHandler("open", handler);
    }
    get onmessage(): Handler {
      return this.handlerFor("message");
    }
    set onmessage(handler: Handler) {
      this.setHandler("message", handler);
    }
    get onerror(): Handler {
      return this.handlerFor("error");
    }
    set onerror(handler: Handler) {
      this.setHandler("error", handler);
    }
    get onclose(): Handler {
      return this.handlerFor("close");
    }
    set onclose(handler: Handler) {
      this.setHandler("close", handler);
    }

    send(data: string): void {
      const message = JSON.parse(data) as WsMessage;
      sent.push(message);
      queueMicrotask(() => this.answer(message));
    }

    close(): void {
      closed += 1;
      this.readyState = 3;
      queueMicrotask(() => this.dispatchEvent(new Event("close")));
    }

    private handlerFor(type: string): Handler {
      return this.handlers.get(type)?.handler ?? null;
    }

    private setHandler(type: string, handler: Handler): void {
      const previous = this.handlers.get(type);
      if (previous) this.removeEventListener(type, previous.listener);
      if (!handler) {
        this.handlers.delete(type);
        return;
      }
      const listener: EventListener = (event) => handler(event);
      this.handlers.set(type, { handler, listener });
      this.addEventListener(type, listener);
    }

    private start(): void {
      if (script.connect === "error") {
        this.readyState = 3;
        this.dispatchEvent(new Event("error"));
        this.dispatchEvent(new Event("close"));
        return;
      }
      this.readyState = 1;
      this.dispatchEvent(new Event("open"));
      if (script.silence === "no-greeting") return;
      if (script.malformedFrame) {
        this.dispatchEvent(new MessageEvent("message", { data: "{not valid json" }));
        return;
      }
      this.reply({ type: "auth_required", ha_version: "2026.12.2" });
    }

    private answer(message: WsMessage): void {
      if (message.type === "auth") {
        this.reply(
          script.auth === "invalid"
            ? { type: "auth_invalid", message: "Invalid access token or password" }
            : { type: "auth_ok", ha_version: "2026.12.2" },
        );
        return;
      }
      if (script.silence === "no-result") return;
      const outcome = script.onCommand?.(message) ?? { result: null };
      if ("error" in outcome) {
        this.reply({ id: message.id, type: "result", success: false, error: outcome.error });
        return;
      }
      this.reply({ id: message.id, type: "result", success: true, result: outcome.result });
    }

    private reply(payload: WsMessage): void {
      this.dispatchEvent(new MessageEvent("message", { data: JSON.stringify(payload) }));
    }
  }

  return {
    WebSocketImpl: FakeWebSocket as unknown as typeof WebSocket,
    urls,
    sent,
    closed: () => closed,
  };
}
