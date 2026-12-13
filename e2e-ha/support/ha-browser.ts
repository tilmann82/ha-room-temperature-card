export interface HassTokens {
  hassUrl: string;
  clientId: string;
  access_token: string;
  refresh_token: string;
  token_type: "Bearer";
  expires_in: number;
  expires: number;
}

export interface HassTokenPayload {
  origin: string;
  tokens: HassTokens;
}

/** Liest den `exp`-Claim (Sekunden) des JWT. Meldungen nennen nie das Token. */
function readExpSeconds(token: string): number {
  const parts = token.split(".");
  const unreadable = new Error(
    "Das Token enthält keinen lesbaren exp-Claim (JWT erwartet), hassTokens nicht erzeugt.",
  );
  if (parts.length !== 3) throw unreadable;
  let exp: unknown;
  try {
    exp = (
      JSON.parse(Buffer.from(parts[1] ?? "", "base64url").toString("utf8")) as { exp?: unknown }
    ).exp;
  } catch {
    throw unreadable;
  }
  if (typeof exp !== "number" || !Number.isFinite(exp)) throw unreadable;
  return exp;
}

/** Baut den Inhalt von `localStorage.hassTokens` (ADR 0004, Option 2A). */
export function buildHassTokens(options: {
  url: string;
  token: string;
  now?: number;
}): HassTokenPayload {
  const { url, token, now = Date.now() } = options;
  const origin = new URL(url).origin;
  const exp = readExpSeconds(token);
  if (exp * 1000 <= now) {
    throw new Error("Token abgelaufen: neues Langzeit-Token erzeugen und HA_E2E_TOKEN ersetzen.");
  }
  return {
    origin,
    tokens: {
      hassUrl: origin,
      clientId: `${origin}/`,
      access_token: token,
      refresh_token: "",
      token_type: "Bearer",
      expires_in: exp - now / 1000,
      expires: exp * 1000,
    },
  };
}

/** Init-Skript (läuft im Browser, daher ohne Verweis auf Modulinhalt): schreibt nur auf dem HA-Ursprung. */
export function installHassTokens(payload: HassTokenPayload): void {
  if (location.origin !== payload.origin) return;
  localStorage.setItem("hassTokens", JSON.stringify(payload.tokens));
}

export function assertLoggedIn(currentUrl: string): void {
  if (new URL(currentUrl).pathname.startsWith("/auth/authorize")) {
    throw new Error(
      "Anmeldung im Browser fehlgeschlagen, Format von hassTokens prüfen (ADR 0004, Risiko 1)",
    );
  }
}

export function assertGermanFrontend(language: string | null | undefined): void {
  if (language !== "de" && language !== "de-DE") {
    throw new Error(
      "Das HA-Frontend muss auf Deutsch stehen (Profil des Nutzers e2e oder Browser-Locale de-DE im Projekt ha), sonst stimmen die Zahlenformate nicht.",
    );
  }
}

export interface RenderWaitPage {
  locator(selector: string): {
    first(): { waitFor(options: { state: "visible"; timeout: number }): Promise<unknown> };
  };
  waitForURL(predicate: (url: URL) => boolean, options: { timeout: number }): Promise<unknown>;
}

/** Wartet auf Karte, sichtbare Fehlerkarte oder Anmeldeseite, mit eigenem Timeout und klarer Meldung. */
export async function waitForFirstRender(page: RenderWaitPage, timeoutMs: number): Promise<void> {
  try {
    await Promise.any([
      page
        .locator("room-temperature-card:visible, hui-error-card:visible")
        .first()
        .waitFor({ state: "visible", timeout: timeoutMs }),
      page.waitForURL((url) => url.pathname.startsWith("/auth/authorize"), {
        timeout: timeoutMs,
      }),
    ]);
  } catch (error) {
    throw new Error(
      `Nach ${timeoutMs} ms war weder Karte noch Fehlerkarte sichtbar (und keine Anmeldeseite erreicht).`,
      { cause: error },
    );
  }
}

export function assertNoCardError(errorCardCount: number): void {
  if (errorCardCount > 0) {
    throw new Error(
      "HA zeigt eine Fehlerkarte: Build der Karte und Ressource /local/cards/room-temperature-card.js prüfen.",
    );
  }
}
