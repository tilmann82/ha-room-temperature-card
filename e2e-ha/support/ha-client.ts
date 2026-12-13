export interface HaUser {
  id: string;
  name: string;
  is_owner: boolean;
  is_admin: boolean;
}

export interface RestResponse {
  status: number;
  /** Geparster JSON-Inhalt, sonst der Rohtext bzw. `null` bei leerer Antwort. */
  body: unknown;
  /** Rohtext der Antwort. */
  text: string;
}

export interface HaClient {
  rest(method: string, path: string, body?: unknown): Promise<RestResponse>;
  callWs(message: Record<string, unknown>): Promise<unknown>;
  currentUser(): Promise<HaUser>;
}

export interface HaClientOptions {
  url: string;
  token: string;
  webSocket?: typeof WebSocket;
  /** Obergrenze pro Anfrage bzw. WebSocket-Aufruf, deutlich unter dem Playwright-Testlimit. */
  timeoutMs?: number;
}

/** Standard-Zeitlimit: knapp die Hälfte des Playwright-Testlimits von 30 s. */
const DEFAULT_TIMEOUT_MS = 10_000;

type WsPayload = Record<string, unknown>;

function isTimeout(error: unknown): boolean {
  return error instanceof Error && error.name === "TimeoutError";
}

/** Nur der String-Code der Ursache (z. B. ECONNREFUSED); die Ursache selbst kann Host oder Header enthalten. */
function causeCode(error: unknown): string | undefined {
  const cause = error instanceof Error ? error.cause : undefined;
  const code =
    typeof cause === "object" && cause !== null ? (cause as { code?: unknown }).code : undefined;
  return typeof code === "string" ? code : undefined;
}

function isHaUser(value: unknown): value is HaUser {
  if (typeof value !== "object" || value === null) return false;
  const user = value as Partial<Record<keyof HaUser, unknown>>;
  return (
    typeof user.id === "string" &&
    typeof user.name === "string" &&
    typeof user.is_owner === "boolean" &&
    typeof user.is_admin === "boolean"
  );
}

/**
 * Schlanker HA-Client: REST über fetch, WebSocket für Befehle wie `auth/current_user`.
 * Fehlermeldungen nennen Methode, Pfad bzw. Befehlstyp, nie Token oder Antwortinhalte.
 */
export function createHaClient({
  url,
  token,
  webSocket: WebSocketImpl = WebSocket,
  timeoutMs = DEFAULT_TIMEOUT_MS,
}: HaClientOptions): HaClient {
  const baseUrl = url.replace(/\/+$/, "");
  const socketUrl = `${baseUrl.replace(/^http/, "ws")}/api/websocket`;

  async function rest(method: string, path: string, body?: unknown): Promise<RestResponse> {
    const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    let status: number;
    let text: string;
    try {
      const response = await fetch(`${baseUrl}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
      status = response.status;
      text = await response.text();
    } catch (error) {
      const reason = isTimeout(error) ? "Zeitüberschreitung" : "Netzwerkfehler";
      const code = causeCode(error);
      throw new Error(
        `HA-Anfrage ${method} ${path} fehlgeschlagen (${code ? `${reason}, ${code}` : reason}).`,
      );
    }
    let parsed: unknown = null;
    if (text !== "") {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = text;
      }
    }
    return { status, body: parsed, text };
  }

  function callWs(message: Record<string, unknown>): Promise<unknown> {
    const type = String(message.type);
    return new Promise((resolve, reject) => {
      const socket = new WebSocketImpl(socketUrl);
      const commandId = 1;
      let settled = false;

      const finish = (outcome: () => void): void => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        outcome();
        socket.close();
      };
      const fail = (reason: string): void => {
        finish(() => reject(new Error(`HA-WebSocket (${type}): ${reason}`)));
      };
      const timer = setTimeout(() => fail("Zeitüberschreitung."), timeoutMs);

      socket.onerror = () => fail("Verbindung fehlgeschlagen.");
      socket.onclose = () => fail("Verbindung unerwartet geschlossen.");
      socket.onmessage = (event) => {
        let payload: WsPayload;
        try {
          payload = JSON.parse(String((event as MessageEvent).data)) as WsPayload;
        } catch {
          fail("Ungültige Antwort (kein JSON).");
          return;
        }
        switch (payload.type) {
          case "auth_required":
            socket.send(JSON.stringify({ type: "auth", access_token: token }));
            break;
          case "auth_ok":
            socket.send(JSON.stringify({ ...message, id: commandId }));
            break;
          case "auth_invalid":
            fail("Anmeldung abgelehnt (auth_invalid).");
            break;
          case "result": {
            if (payload.id !== commandId) break;
            if (payload.success === true) {
              finish(() => resolve(payload.result));
              break;
            }
            const code = (payload.error as { code?: unknown } | undefined)?.code;
            fail(`Befehl fehlgeschlagen (${String(code)}).`);
            break;
          }
        }
      };
    });
  }

  async function currentUser(): Promise<HaUser> {
    const user = await callWs({ type: "auth/current_user" });
    if (!isHaUser(user)) {
      throw new Error("HA-WebSocket (auth/current_user): unerwartete Antwort.");
    }
    return user;
  }

  return { rest, callWs, currentUser };
}
