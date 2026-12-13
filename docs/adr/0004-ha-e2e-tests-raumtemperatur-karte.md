# ADR 0004: E2E-Tests der Raumtemperatur-Karte gegen die HA-Dev-Instanz

> **Pfadhinweis:** Aus der Software Factory übernommen. `cards/room-temperature/` entspricht hier
> dem Repo-Wurzelverzeichnis (Entscheidung: ADR 0005).

- **Status:** Akzeptiert
- **Datum:** 2026-12-12
- **Spec:** docs/specs/room-temperature-card-ha-e2e.md
- **Nachtrag nach Review Inkrement 1 (2026-12-13):** Setup-Projekte statt `globalSetup`/`globalTeardown`
  (Option 8), Maskierer als neues Inkrement 2 vorgezogen (Entscheidung des Menschen), Pfad in
  `.gitignore` präzisiert. Betroffene Stellen sind mit „Nachtrag“ markiert.
- **Nachtrag nach Review Inkrement 2 (2026-12-13):** Signalweitergabe in `run.mjs` (Schritt 4):
  Kind in eigener Prozessgruppe, jedes Signal genau einmal an die Gruppe (Entscheidung des Menschen).
- **Nachtrag nach Review Inkrement 4 (2026-12-13):** Build-Vergleich (Option 3-i, Setup-Schritt 5)
  über den Rohtext statt SHA-256; Reihenfolge in Setup-Schritt 8 an die Umsetzung angepasst
  (erst Testentität, dann 21; fachlich gleichwertig).
- **Nachtrag nach Review Inkrement 6 (2026-12-13):** Nachkontrolle (Wrapper, Schritte 3 und 5) über
  `git status --porcelain -uall` vorher/nachher, verglichen werden ganze Statuszeilen
  (`newStatusEntries`). Ist `git status` nicht lesbar, wird der Lauf rot (fail-closed).
  *Bekannte Einschränkung (akzeptiert):* Eine schon vor dem Lauf geänderte Datei (z. B. ` M x`), die
  währenddessen erneut geändert wird, bleibt unentdeckt, weil die Statuszeile gleich bleibt. Ein
  Inhalts-Hash würde das schließen, ist aber bewusst nicht umgesetzt: Token-Suche in Dateien (AC-17)
  und Artefaktprüfung (AC-16) decken die Leckpfade ab. Der Argumentfilter ist eine Allowlist;
  Umgebungsvariablen wie `PW_*`, `PWTEST_*` und `DEBUG` erbt das Kind weiterhin, ihre Folgen fangen
  Maskierer und Nachkontrolle ab (bewusst offen, siehe Risiko 5). `run.mjs` lädt `guard.mjs` erst
  nach der Variablenprüfung per `import()`, weil die Startup-Tests nur `run.mjs` und `redact.mjs`
  kopieren. Der Nachweis für AC-15 am echten Lauf ist inzwischen erbracht (siehe Nachtrag
  „Beleg Läufe gegen die echte Instanz“).
- **Nachtrag Beleg Läufe gegen die echte Instanz (2026-12-13):** Vier Läufe gegen die lokale
  Testinstanz (`localhost:8123`, Image 2026.12.2). Lauf 1 (`pnpm test:ha`): Exit 0, 431 Tests grün;
  belegt sind Preflight, Provisionierung mit echtem `deploy:dev`, Build-Vergleich (AC-8),
  `restore.spec.ts` (erwarteter Fehlschlag, Wiederherstellung grün) und ein grüner Teardown. Lauf 2:
  Abbruch per SIGINT nach ca. 20 s; der Runner endet sauber, Teardown-Lauf 4a läuft und besteht, keine
  Restprozesse, `git status` sauber (Beleg für Strg+C). Lauf 3: zweiter voller Lauf direkt danach,
  Exit 0, 431 grün (AC-14). Lauf 4 (AC-15): temporärer, normal fehlschlagender Test im Projekt `ha`
  (Request gegen die Instanz plus `page.goto`); Exit 1 allein wegen dieses Tests (1 failed,
  431 passed), Teardown grün. Token-Suche (ohne Ausgabe des Tokens) in Log, `ha-e2e-results/`,
  `dist/`, `dev/homeassistant/config/www/cards/` und `test-results/`: 0 Treffer; Testdatei danach
  entfernt, `git status` leer. *Grenze:* Die Belege stammen aus einem einmaligen Durchgang gegen eine
  lokale Docker-Instanz; `pnpm check` und Prüfstand-Lauf waren grün. Weiterhin offen für spätere
  Inkremente: H12.

## Kontext

Die Raumtemperatur-Karte (ADR 0003) ist durch Unit-, Komponenten- und Browser-Tests abgedeckt. Die
Browser-Tests (ADR 0003, Entscheidung 5A) laufen gegen eine Fixture ohne Home Assistant. Live-Update
mit einem echten Sensor, Kartenauswahl, Zustände mit echten HA-Daten, die Stabilität der Referenz
von `hass.locale` (ADR 0003, Punkt 8, offen) und die Darstellung mit echter `ha-card` und echtem
Theme sind bisher nur von Hand oder gar nicht geprüft.

Randbedingungen aus der Spec:

- Nur lokal, von Hand gestartet, gegen die Docker-Instanz (`pnpm ha:up`). Nicht in `pnpm check`,
  `pnpm test:e2e` und CI (AC-1).
- Zugang über `HA_E2E_URL` und `HA_E2E_TOKEN` in `.env.local` im Repo-Wurzelverzeichnis. Das Token
  gehört dem Admin-Nutzer `e2e` und darf in keiner Ausgabe und keiner erzeugten Datei auftauchen
  (AC-15 bis AC-17). Kein Trace, kein Video, kein HTML-Report (AC-16).
- Die Tests richten die Instanz selbst ein und räumen auf, auch nach Fehlschlägen (AC-6 bis AC-14).
- Keine Laufzeitabhängigkeit der Karte, keine Hilfshaken im Produktivcode (AC-28), neue
  Dev-Abhängigkeiten nur mit Begründung.
- Image fest auf Home Assistant 2026.12.2 (bestätigt in der Spec).

Zu entscheiden sind sieben Punkte: Ort und Zuschnitt, Anmeldung im Browser und Schutz des Tokens,
Einrichtung und Aufräumen über die HA-API, Zählen der Renderings, Hell/Dunkel, Breiten und axe in
echter HA, Image-Version und die Form dieses ADR. Der Nachtrag nach Review Inkrement 1 ergänzt als
achten Punkt, wie Vorbereitung und Aufräumen in Playwright eingehängt werden.

## Optionen

### 1. Ort, Zuschnitt und Start

**Option 1A: Eigenes Playwright-Config und eigenes Verzeichnis im Kartenpaket.**
`cards/room-temperature/playwright.ha.config.ts` und `cards/room-temperature/e2e-ha/`, gestartet
über ein eigenes Skript `test:ha`.
- **Vorteile:** Das bestehende `playwright.config.ts` (`testDir: "e2e"`) findet die Dateien nicht,
  `pnpm test:e2e` und CI bleiben unberührt. Nutzt die vorhandenen Dev-Abhängigkeiten (Playwright,
  axe) und den vorhandenen Build. Kein neues Paket.
- **Nachteile:** Eine zweite Playwright-Konfiguration im Paket.
- **Aufwand:** S.
- **Risiken:** Wer `playwright test` ohne `-c` startet, bekommt die Fixture-Tests, nicht diese. Das
  ist gewollt.

**Option 1B: Eigenes Paket (z. B. `packages/ha-e2e` oder `e2e/room-temperature-ha`).**
- **Vorteile:** Saubere Trennung, später für mehrere Karten nutzbar.
- **Nachteile:** Verstößt gegen die Regel „nach `packages/` erst, wenn zweimal gebraucht“. Eigenes
  `package.json`, eigene Abhängigkeiten, Pfade zum Build der Karte über Paketgrenzen.
- **Aufwand:** M.

**Option 1C: Zusätzliches Projekt im bestehenden `playwright.config.ts`, gesteuert über eine
Umgebungsvariable.**
- **Vorteile:** Eine Datei.
- **Nachteile:** `pnpm test:e2e` und CI müssten das Projekt still überspringen. Das widerspricht
  „nie still übersprungen“ und macht AC-1 von einer Variablen abhängig.
- **Aufwand:** S.
- **Risiken:** Versehentliche Ausführung in CI.

**Laden von `.env.local`:**

- **Option 1-i: `process.loadEnvFile()` im Startskript (Node ≥ 21.7, im Stack Node 22).** Fehlt die
  Datei, fängt das Skript den Fehler ab und meldet AC-2 selbst. Bereits gesetzte Variablen der Shell
  haben Vorrang (Verhalten von Node). Keine Abhängigkeit. Aufwand S.
- **Option 1-ii: `node --env-file=…`.** Bei fehlender Datei bricht Node mit eigener Meldung ab, die
  AC-2 nicht erfüllt. `--env-file-if-exists` gibt es erst ab Node 22.9, `engines` erlaubt `>=22`.
- **Option 1-iii: `dotenv`.** Neue Abhängigkeit ohne Mehrwert gegenüber 1-i. Verworfen.

### 2. Anmeldung im Browser und Schutz des Tokens

**Option 2A: Token per `context.addInitScript` in `localStorage.hassTokens` schreiben.** Das
Init-Skript schreibt nur, wenn `location.origin` dem Ursprung von `HA_E2E_URL` entspricht:
`{ hassUrl: <origin>, clientId: "<origin>/", access_token: <Token>, refresh_token: "",
token_type: "Bearer", expires_in, expires }`. `expires` stammt aus dem `exp`-Claim des Tokens (in
Millisekunden), damit das Frontend keinen Refresh versucht.
- **Vorteile:** Braucht nur das Token, das die Spec vorsieht. Keine Datei, keine Änderung an der
  Instanz. Der Browserkontext ist flüchtig.
- **Nachteile:** `hassTokens` ist ein internes Detail des Frontends. Es gibt einen Bericht über ein
  Scheitern dieses Wegs unter HA 2026.9.3 (Ursache ungeklärt, vermutlich falscher `hassUrl` oder
  Schreiben vor dem Wechsel auf den HA-Ursprung). Andere Projekte nutzen den Weg ab HA 2026.10.
- **Aufwand:** S.
- **Risiken:** Bricht bei einer HA-Version, die das Format ändert. Gemildert durch die feste Version
  und eine eindeutige Fehlermeldung (siehe Entscheidung).

**Option 2B: `storageState`-Datei mit vorbereitetem `localStorage`.**
- Verworfen. Schreibt das Token in eine Datei und gefährdet AC-17.

**Option 2C: Login-Formular oder Login-Flow-API mit Passwort.**
- **Vorteile:** Offizieller Weg, echte Refresh-Tokens.
- **Nachteile:** Braucht ein Passwort, das die Spec nicht vorsieht (neue Variable, neuer Schutzbedarf).
- **Aufwand:** M.

**Option 2D: Auth-Provider `trusted_networks` in `configuration.yaml`.**
- Verworfen. Ändert die Sicherheitskonfiguration der Instanz für alle Zugriffe aus dem Netz und
  geht über „Die Tests ändern nur, was diese Spec nennt“ hinaus.

**Schutz der Ausgabe:**

- **Option 2-i: Startskript als Wrapper.** `run.mjs` startet Playwright als Kindprozess, maskiert
  das Token zeilenweise in stdout und stderr und prüft nach dem Lauf die erzeugten Dateien. Jede
  gefundene Stelle macht den Lauf rot. Aufwand S.
- **Option 2-ii: Nur Disziplin im Code** (kein Logging, eigener HTTP-Client, Trace aus) und eine
  manuelle Prüfung. Billiger, aber AC-15 und AC-17 wären nur durch Code-Lesen belegt. Lecks über
  `DEBUG=pw:*` (Protokoll-Logs enthalten das Init-Skript) oder über Call-Logs von Playwrights
  `request` (enthalten Request-Header) blieben unentdeckt.

### 3. Einrichtung und Aufräumen über die HA-API

**Option 3A: Eigener kleiner Client, WebSocket wo nötig, REST wo einfacher.**
- WebSocket (globales `WebSocket` von Node 22): `auth/current_user` (Admin-Prüfung),
  `lovelace/dashboards/list|create|update`, `lovelace/config`, `lovelace/config/save`,
  `lovelace/resources`, `lovelace/resources/create|update|delete`. Für diese Funktionen gibt es
  keine REST-Endpunkte.
- REST (`fetch`): `GET /api/` (erreichbar, Token gültig), `GET /api/config` (Version),
  `POST`/`DELETE /api/states/<id>` (virtuelle Testentität, über WebSocket nicht möglich),
  `POST /api/services/<domain>/<service>`, `GET /api/states/<id>`.
- **Vorteile:** Keine Abhängigkeit, wenig Code. Fehlermeldungen kontrolliert ohne Header und Token.
- **Nachteile:** Eigene kleine Implementierung des WebSocket-Handshakes (auth, id-Zählung).
- **Aufwand:** M.

**Option 3B: Bibliothek `home-assistant-js-websocket` als Dev-Abhängigkeit.**
- **Vorteile:** Fertige Verbindung und Typen.
- **Nachteile:** Neue Abhängigkeit. REST für `/api/states` bleibt trotzdem nötig.
- **Aufwand:** S bis M.

**Option 3C: Einrichtung im Browser über das `hass`-Objekt des Frontends (`callWS`).**
- **Vorteile:** Keine eigene WebSocket-Verbindung.
- **Nachteile:** Koppelt die Einrichtung an Interna des Frontends und braucht vor dem ersten Test
  schon einen angemeldeten Browser. AC-3 und AC-4 lassen sich so schlechter unterscheiden.
- **Aufwand:** M.

**Virtuelle Testentität:** States-API (`POST /api/states/sensor.e2e_raumtemperatur`) statt Helper.
Ein Helper (Template über Config-Flow) erzeugt Einträge in der Registry und braucht ein
aufwendigeres Aufräumen. Die States-API-Entität verschwindet mit `DELETE` und spätestens beim
Neustart von HA.

**Aktueller Build in der Instanz (AC-8):**

- **Option 3-i: Vorhandenes `deploy:dev` in der Vorbereitung ausführen und danach den ausgelieferten
  Stand prüfen.** Das Setup vergleicht den Inhalt von `dist/room-temperature-card.js` mit dem, was
  `GET <HA_E2E_URL>/local/cards/room-temperature-card.js` liefert. Aufwand S. (Nachtrag) Verglichen
  wird der Rohtext direkt (`RestResponse.text`, nicht der geparste Body) statt eines SHA-256. Das ist
  mindestens so streng und sichert dasselbe Ziel: gleiche Auslieferung.
- **Option 3-ii: Cache-Busting über einen Query-Parameter an der Ressource.** Widerspricht dem genau
  benannten Ressourcenpfad und erzwingt bei jedem Lauf eine Änderung der Ressource. Nicht nötig, weil
  jeder Lauf einen frischen Browserkontext ohne HTTP-Cache nutzt.

### 4. Zählen der Renderings von außen (AC-28, AC-29)

**Option 4A: Prototyp-Patch von `render` über `page.evaluate`.** Nach dem Laden ersetzt der Test
`customElements.get("room-temperature-card").prototype.render` durch eine Hülle, die pro Instanz
(WeakMap) zählt und das Original aufruft. `render` ist öffentliche Lit-API und wird im
minifizierten Build nicht umbenannt.
- **Vorteile:** Misst genau „hat gerendert“, denn Lit ruft `render` nur auf, wenn `shouldUpdate`
  wahr liefert. Kein Code in der Karte.
- **Nachteile:** Greift in den Prototyp der geladenen Klasse ein (nur im Testbrowser).
- **Aufwand:** S.

**Option 4B: `MutationObserver` auf den Shadow Roots.**
- Verworfen. Lit verändert das DOM nicht, wenn ein Rendering dieselben Werte liefert. Ein
  überflüssiges Rendering bliebe unsichtbar, AC-28 wäre nicht belegt.

**Option 4C: Performance-Marker oder Debug-Haken in der Karte.**
- Verworfen. Hilfscode im Produktivcode, ausdrücklich ausgeschlossen.

**Option 4D: Zählen über CDP (Debugger-Breakpoints oder Profiler).**
- **Nachteile:** Aufwendig und am minifizierten Bundle fehleranfällig.
- **Aufwand:** L.

### 5. Hell/Dunkel, Breiten und axe in echter HA

**Hell/Dunkel:**

- **Option 5-i: Farbschema des Browsers emulieren** (`colorScheme: "light" | "dark"` im
  Browserkontext). Ein frischer Kontext hat kein `selectedTheme` und folgt damit dem
  Default-Theme im Modus „Auto“. Keine Änderung an der Instanz. Aufwand S.
- **Option 5-ii: Theme im Profil oder per `localStorage.selectedTheme` erzwingen.** Greift in
  Nutzerdaten oder Frontend-Interna ein und prüft nicht das in der Spec genannte Szenario
  „Browser im dunklen Farbschema“.

**Kartenbreiten 150 und 600 px:**

- **Option 5-iii: Eigene Panel-Ansicht `breite` mit einer Karte, Breite über die Fenstergröße.**
  In einer Panel-Ansicht füllt die Karte die Breite. Der Test misst einmal den Abstand zwischen
  Fensterbreite und Kartenbreite, setzt die Fensterbreite so, dass die Karte etwa 150 bzw. 600 px
  breit ist, und prüft das als Vorbedingung (Toleranz ±10 %). Aufwand S bis M.
- **Option 5-iv: Sections-Ansicht mit `grid_options.columns`.** Die Breite hängt von Version,
  Fenster und Abständen ab. 600 px sind nicht erreichbar, weil eine Section nur etwa 500 px breit
  wird.
- **Option 5-v: `horizontal-stack` mit Füllkarten.** Mehr Konfiguration, fremde Karten im Test,
  Breite trotzdem ungenau.

**axe in der echten Oberfläche:**

- **Option 5-vi: `AxeBuilder.include({ fromShadowDom: [...] })` pro Karte, nur Regel
  `color-contrast`.** Die Kette der Host-Elemente berechnet der Test im Browser, indem er von jeder
  `room-temperature-card` über `getRootNode().host` nach oben läuft. Selektoren je Ebene sind
  Tag-Namen. Zusätzlich gilt: Es muss mindestens einen geprüften Knoten geben (kein leerer Erfolg).
  Unterstützt ab `@axe-core/playwright` 4.6, im Paket ist 4.14. Aufwand S.
- **Option 5-vii: Ganze Seite prüfen und HA-Bereiche ausschließen.** Meldet Verstöße der
  HA-Oberfläche, die außerhalb der Spec liegen.
- **Option 5-viii: `axe-core` selbst injizieren und `axe.run(element)` aufrufen.** Bräuchte
  `axe-core` als direkte Abhängigkeit (heute nur transitiv).

### 6. Image-Version

- **Option 6A: Tag `ghcr.io/home-assistant/home-assistant:2026.12.2`.** Der Tag existiert
  (Sicherheitsrelease vom 10.12.2026, aktuelle Version). HA-Version-Tags werden nicht neu
  vergeben. Aufwand S.
- **Option 6B: Tag mit Digest (`:2026.12.2@sha256:…`).** Bitgenau reproduzierbar, aber der Digest
  muss der Multi-Arch-Index sein und jedes Update braucht zwei Werte. Kaum Mehrwert für eine lokale
  Instanz.
- **Option 6C: Bei `stable` bleiben und nur warnen.** Widerspricht der bestätigten Spec.

### 7. Form der Dokumentation

- **Option 7A: Neues ADR 0004.** Neue Testebene mit eigenen Entscheidungen, eigene Spec. ADR 0003
  bleibt lesbar und verweist nur.
- **Option 7B: Nachtrag zu ADR 0003.** ADR 0003 ist schon lang und akzeptiert. Ein Nachtrag mit
  sieben Entscheidungen würde es unübersichtlich machen.

### 8. Einhängen von Vorbereitung und Aufräumen (Nachtrag nach Review Inkrement 1, 2026-12-13)

Die erste Fassung sah `globalSetup`/`globalTeardown` und zusätzlich die Projekte `harness` (ohne HA)
und `ha` (hängt von `harness` ab) vor. Das widerspricht sich: `globalSetup` steht auf Ebene der
Konfiguration und läuft vor allen Projekten, auch bei `--project=harness`. Damit bräuchte `harness`
doch eine erreichbare Instanz, und ein roter `harness` verhinderte die Provisionierung nicht, weil
das Setup schon gelaufen ist.

Playwright-Doku (Projects, Global setup and teardown): Hängt ein Projekt von einem anderen ab und
schlägt ein Test der Abhängigkeit fehl, laufen die abhängigen Tests nicht. Ein Teardown-Projekt
„läuft, nachdem alle abhängigen Projekte gelaufen sind“. `--no-deps` ignoriert Abhängigkeiten und
Teardowns. Datei- und `--grep`-Filter wählen nur die eigentlichen Tests aus, Abhängigkeiten laufen
vollständig. Die Doku nennt Setup-Projekte den empfohlenen Weg. Nicht ausdrücklich dokumentiert
ist, ob das Teardown-Projekt auch nach fehlgeschlagenen abhängigen Tests und nach Strg+C läuft. Das
gilt für `globalTeardown` genauso.

**Option 8A: Bei `globalSetup`/`globalTeardown` bleiben, `harness` in eine eigene Konfiguration
oder hinter eine Variable verschieben.**
- **Vorteile:** Kleinste Änderung am Text. Die erste Fassung bleibt fast gleich.
- **Nachteile:** Entweder eine dritte Playwright-Konfiguration oder ein Schalter, der Teile still
  überspringt. „`ha` hängt von `harness` ab“ ginge verloren, ein roter Prüfstand verhinderte die
  Provisionierung nicht. Ein Fehler im Global-Setup ist kein Test im Bericht, und ob danach
  `globalTeardown` läuft, ist nicht dokumentiert.
- **Aufwand:** S.
- **Risiken:** AC-9 und AC-11 hängen an nicht dokumentiertem Verhalten.

**Option 8B: Setup-Projekte.** Projekte in `playwright.ha.config.ts`:
- `harness`: Prüfstand ohne HA, ohne Abhängigkeiten.
- `ha-setup`: `dependencies: ["harness"]`, `teardown: "ha-teardown"`. Enthält genau einen Test,
  der als erstes den Runner-Marker prüft, dann Preflight und Vorbereitung ausführt.
- `ha-teardown`: Aufräumen mit Prüfung (Testentität weg, 21 gesetzt).
- `ha`: `dependencies: ["ha-setup"]`, die eigentlichen Tests (ohne und mit Browser).
- **Vorteile:** Der Widerspruch verschwindet. `--project=harness` läuft ohne HA und ohne Setup. Ein
  roter `harness` verhindert die Provisionierung. Ein Fehler in der Vorbereitung ist ein roter Test
  mit Meldung im `list`-Reporter, `ha` läuft dann nicht (AC-9). Ein Fehler im Aufräumen (Testentität
  noch da) ist ebenfalls ein roter Test, der Lauf wird rot (AC-11). `--grep` und Dateifilter können
  Setup und Teardown nicht überspringen. Fixtures stehen in Setup und Teardown zur Verfügung.
- **Nachteile:** Setup und Teardown zählen im Bericht als Tests. Das Setup braucht ein eigenes,
  längeres Timeout, weil es `deploy:dev` ausführt. `--no-deps` würde Prüfstand, Setup und Teardown
  überspringen und muss abgefangen werden.
- **Aufwand:** S.
- **Risiken:** Teardown nach Fehlschlag oder Strg+C ist auch hier nicht ausdrücklich dokumentiert
  (siehe Entscheidung, Risiko 2).

**Option 8C: Vorbereitung und Aufräumen in `run.mjs` vor und nach dem Kindprozess.**
- **Vorteile:** Volle Kontrolle über Reihenfolge und Abbruch, unabhängig von Playwright.
- **Nachteile:** `run.mjs` müsste TypeScript-Module laden (`ha-client`, `provision`) oder den Client
  doppelt in JavaScript halten. Kein „`ha` nur, wenn `harness` grün“, ohne zwei Playwright-Läufe.
  Mehr Code im Wrapper, der eigentlich nur schützen soll.
- **Aufwand:** M.

## Entscheidung

Gewählt werden **1A mit 1-i, 2A mit 2-i, 3A mit 3-i, 4A, 5-i, 5-iii, 5-vi, 6A, 7A und (Nachtrag)
8B**. Keine neue Abhängigkeit. Jede Option ist die einfachste, die die Akzeptanzkriterien erfüllt.
8B folgt der Empfehlung des Reviews und der Playwright-Doku, behebt den Widerspruch ohne dritte
Konfiguration und macht Fehler in Vorbereitung und Aufräumen zu sichtbaren, roten Tests.

### Start und Ablauf

- **Befehl:** `pnpm --filter ./cards/room-temperature test:ha`, Skript `"test:ha": "node e2e-ha/run.mjs"`.
  Dokumentiert in `cards/room-temperature/README.md` und im Repo-README (AC-1).
- **`e2e-ha/run.mjs` (Wrapper):**
  1. Lädt `<repo>/.env.local` mit `process.loadEnvFile()`. Fehlt die Datei, gilt das wie fehlende
     Variablen.
  2. Prüft `HA_E2E_URL` und `HA_E2E_TOKEN` auf vorhanden und nicht leer. Fehlt etwas: Meldung mit
     allen fehlenden Namen und `.env.local`, ohne Werte, Exit-Code 1, Playwright startet nicht
     (AC-2).
  3. Merkt sich `git status --porcelain` (Nachtrag Inkrement 6: mit `-uall`, nicht lesbar = rot).
  4. Startet `playwright test -c playwright.ha.config.ts` als Kindprozess mit der Variablen
     `HA_E2E_RUNNER=1`. stdout und stderr laufen zeilenweise durch einen Maskierer, der den
     Tokenwert durch `***` ersetzt. Erlaubte Zusatzargumente sind nur Dateifilter, `--grep`/`-g`
     und (Nachtrag) `--project=harness` bzw. `--project=ha`. `--trace`, `--video`, `--reporter`,
     `--ui`, `--debug` und (Nachtrag) `--no-deps` lehnt das Skript ab; `--no-deps` würde Prüfstand,
     Vorbereitung und Aufräumen überspringen. Strg+C wird an den Kindprozess weitergereicht, das
     Skript wartet auf dessen Ende.
     (Nachtrag nach Review Inkrement 2, 2026-12-13, Entscheidung des Menschen, Variante b) Das Kind
     startet mit `detached: true` in eigener Prozessgruppe und mit stdin `"ignore"`. SIGINT, SIGTERM
     und SIGHUP gehen genau einmal an die Gruppe des Kindes.
     - *Begründung:* Sonst erreicht Strg+C im Terminal die Vordergrundgruppe und zusätzlich den
       Weiterleiter im Wrapper, das Kind bekäme das Signal doppelt. Playwright wertet ein zweites
       SIGINT als harten Abbruch, das gefährdet das geordnete Teardown. `kill -INT <pid>` von außen
       auf den Wrapper wird ebenfalls weitergereicht.
     - *Verworfen:* SIGINT nur ohne TTY weiterreichen (verschluckt Signale von außen);
       Doppelsignal akzeptieren.
     - *Konsequenzen und Risiko:* Bei SIGKILL des Wrappers kann das Kind verwaist weiterlaufen; das
       fängt der Teardown-Lauf 4a (Inkrement 5) ab. Playwright bekommt kein stdin (`--ui` und
       `--debug` sind ohnehin gesperrt). stdout ist eine Pipe, daher keine Farben; die README nennt
       das in Inkrement 12.
  4a. (Nachtrag) Wurde der Lauf durch Strg+C oder ein Signal beendet, startet das Skript danach
     einmal `playwright test -c playwright.ha.config.ts --project=ha-teardown --no-deps` als
     Kindprozess, ebenfalls mit Marker und Maskierung. Das Aufräumen ist idempotent, ein doppelter
     Lauf schadet nicht. So hängt AC-11 („abgebrochen nach erfolgreicher Vorbereitung“) nicht davon
     ab, ob Playwright das Teardown-Projekt bei Strg+C selbst ausführt.
  5. Nachkontrolle, jede Verletzung macht den Lauf rot (Exit-Code ungleich 0) und nennt nur Pfade,
     nie den Wert:
     - Der Maskierer hat etwas ersetzt (AC-15, Befund).
     - Es gibt `trace.zip`, `*.webm` oder einen Ordner `playwright-report` im Paket (AC-16).
     - Eine Datei unter `ha-e2e-results/`, `dist/` oder `dev/homeassistant/config/www/cards/`
       enthält den Tokenwert (AC-17).
     - `git status --porcelain` zeigt neue Einträge gegenüber Schritt 3 (AC-18). (Nachtrag
       Inkrement 6: Vergleich ganzer Statuszeilen, bekannte Einschränkung siehe Kopf.)
  6. Gibt den Exit-Code von Playwright weiter, sofern die Nachkontrolle bestanden ist.
- **Geltungsbereich von AC-17:** Geprüft werden die Ablageorte, in die der Lauf selbst schreibt.
  `dev/homeassistant/config/.storage/` schreibt HA, nicht der Lauf. Es ist gitignoriert, enthält
  ohnehin die Zugangsdaten der Instanz, und HA speichert ein langlebiges Token dort nicht im
  Klartext (nur Refresh-Token und Signaturschlüssel). Der Lauf liest diesen Ordner nicht.
- **`playwright.ha.config.ts`:** `testDir: "e2e-ha"`, `workers: 1`, `fullyParallel: false` (AC-13),
  `retries: 0`, `reporter: "list"`, `use: { trace: "off", video: "off", screenshot:
  "only-on-failure", locale: "de-DE" }` (AC-16), `outputDir: "ha-e2e-results/artifacts"`, kein
  `webServer`. (Nachtrag) Kein `globalSetup` und kein `globalTeardown`, stattdessen vier Projekte
  nach Option 8B:
  - `harness`: Tests ohne HA und ohne Browser für den Prüfstand selbst (AC-1 bis AC-9 auf
    Funktionsebene). Keine Abhängigkeiten. `--project=harness` braucht weder Instanz noch Token.
  - `ha-setup`: `dependencies: ["harness"]`, `teardown: "ha-teardown"`, eigenes Timeout für
    `deploy:dev`. Ein Test: Runner-Marker, Preflight, Vorbereitung.
  - `ha-teardown`: ein Test, Aufräumen mit Prüfung.
  - `ha`: `dependencies: ["ha-setup"]`. Tests gegen die Instanz ohne Browser und mit Browser
    (Chromium).
- **Schutz vor Umgehung (Nachtrag):** Alle Zugriffe auf `HA_E2E_URL` und `HA_E2E_TOKEN` laufen über
  `e2e-ha/support/env.ts`. Dessen Lesefunktion bricht ab, wenn `HA_E2E_RUNNER` fehlt, mit dem Hinweis
  auf den Befehl. Der Test in `ha-setup` ruft sie als ersten Schritt auf. Weil auch die Fixtures sie
  benutzen, greift die Prüfung selbst dann, wenn jemand Playwright direkt mit `--no-deps` startet.
  So läuft die Maskierung immer mit, sobald das Token im Spiel ist. `harness` liest das Token nicht
  und darf direkt gestartet werden.
- **Ablage:** `cards/room-temperature/ha-e2e-results/` mit `artifacts/` (Playwright, bei jedem Lauf
  geleert) und `screenshots/` (Farbmodi, werden überschrieben). Neuer Eintrag
  `cards/room-temperature/ha-e2e-results/` in der `.gitignore` im Repo-Wurzelverzeichnis (AC-18,
  AC-34). Ein eigener Ordner statt `test-results/`, weil Playwright
  `test-results/` beim Lauf der Fixture-Tests leert und die Screenshots sonst verschwänden.
- **`.env.example`** im Repo-Wurzelverzeichnis mit leeren `HA_E2E_URL=` und `HA_E2E_TOKEN=`. Die
  Ausnahme `!.env.example` steht schon in `.gitignore`.

### Vorbereitung (Projekt `ha-setup`) und Aufräumen

Reihenfolge im Test des Projekts `ha-setup` (Nachtrag: vorher Global-Setup). Zuvor prüft er den
Runner-Marker über `env.ts`. Jeder Schritt hat einen deutschen Namen, und jeder Fehler nennt ihn
(AC-9). Schlägt ein Schritt fehl, ist der Setup-Test rot, Playwright führt `ha` nicht aus, der Lauf
endet mit Exit-Code ungleich 0:

1. **Erreichbarkeit** (`GET /api/`): Netzwerkfehler oder Zeitüberschreitung führen zur Meldung mit
   der URL und `pnpm ha:up` (AC-3).
2. **Token** (`GET /api/`): Status 401 oder 403 führt zur Meldung „Token ungültig“ (AC-4).
3. **Admin** (WebSocket `auth/current_user`): Ist `is_admin` falsch, folgt die Meldung „Nutzer ist
   kein Admin“ (AC-4).
4. **Version** (`GET /api/config`): Weicht `version` von `EXPECTED_HA_VERSION` ab, gibt das Setup
   eine deutliche Warnung mit beiden Werten aus und läuft weiter (AC-5).
5. **Karte bauen und ausliefern:** `pnpm run deploy:dev` im Kartenpaket, danach Vergleich der
   Datei in `dist/` mit dem Rohtext (`RestResponse.text`) von `/local/cards/room-temperature-card.js`
   (AC-8, Nachtrag: Rohtext statt SHA-256). Bei Abweichung oder
   Status 404 folgt ein Hinweis auf den Build, das Volume und einen Neustart von HA. HA liefert
   `/local` nur aus, wenn `config/www` beim Start schon existierte.
6. **Ressource:** Liste lesen. Einträge mit dem Pfad `/local/cards/room-temperature-card.js` (ohne
   Query) werden auf genau einen mit Typ `module` reduziert: den ersten aktualisieren, die übrigen
   löschen. Gibt es keinen, wird einer angelegt (AC-6, AC-7). Ressourcen mit anderen Pfaden
   bleiben unberührt.
7. **Dashboard:** Fehlt `e2e-raumtemperatur`, wird es angelegt, sonst werden die Metadaten
   aktualisiert. Danach wird die Konfiguration aus dem Sollzustand vollständig gespeichert
   (`lovelace/config/save`). Dabei werden abweichende Inhalte wie `/dashboard-e2e/ziel`
   überschrieben (AC-6, AC-7).
8. **Ausgangswerte und Testentität:** Die virtuelle Testentität wird mit Grundzustand angelegt,
   danach wird `input_number.demo_temperature` auf 21 gesetzt (Altlasten). (Nachtrag) Die Reihenfolge
   ist fachlich unerheblich, weil `set_value` die Testentität nicht voraussetzt.

Schlägt Schritt 5 oder ein späterer fehl, räumt das Setup selbst auf: Es löscht die Testentität und
setzt 21. Danach wirft es den Fehler weiter. (Nachtrag) Das bleibt auch mit Setup-Projekten so,
weil nicht dokumentiert ist, ob Playwright das Teardown-Projekt nach einem roten Setup ausführt.
Läuft es doch, räumt es ein zweites Mal idempotent auf.

**Aufräumen:**

- **Pro Test (Fixtures):** `input_number.demo_temperature` zurück auf 21 (AC-10).
  `input_boolean.demo_light` zurück auf den vorher gelesenen Zustand (AC-12). Die Testentität zurück
  auf ihren Grundzustand, damit jeder Test gleich startet (AC-14). Das Zurücksetzen läuft im
  Teardown der Fixture, also auch bei Fehlschlag, und prüft das Ergebnis per `GET /api/states`.
- **Projekt `ha-teardown` (Nachtrag: vorher Global-Teardown):** Löscht die Testentität und setzt
  21. Danach prüft es, dass `GET /api/states/sensor.e2e_raumtemperatur` 404 liefert, sonst ist der
  Teardown-Test rot und damit der Lauf (AC-10, AC-11). Playwright führt es nach `ha` aus; bei Strg+C
  sorgt zusätzlich Schritt 4a von `run.mjs` dafür. Der Test liest vorher nichts aus dem Setup, er
  arbeitet nur gegen den Sollzustand und ist idempotent.
- **Was bleibt:** Dashboard und Ressource bleiben nach dem Lauf im Sollzustand. Das ist der
  Ausgangszustand im Sinne der Spec (AC-7 setzt voraus, dass sie vorhanden sein dürfen). Ein harter
  Abbruch (zweites Strg+C, `kill -9` auf `run.mjs`) kann eine Testentität hinterlassen. Der nächste
  Lauf stellt den Sollzustand trotzdem her: Schritt 8 legt die Testentität neu an (überschreibt
  einen Rest) und setzt 21.

### Sollzustand (an einer Stelle: `e2e-ha/support/desired-state.ts`)

Die Spec beschreibt den Sollzustand unter „Daten & Schnittstellen“. Dieser ADR verfeinert ihn an
drei Stellen, damit die Kriterien prüfbar sind: Namen für die `url`- und die `none`-Karte (damit
die Tests sie eindeutig finden), die Ansicht `breite` für AC-33 (Annahme der Spec zu den Breiten)
und einen Grundzustand der Testentität.

| Element | Sollzustand |
|---|---|
| Dashboard | `url_path: e2e-raumtemperatur`, `mode: storage`, Titel „E2E Raumtemperatur“, `require_admin: true`, `show_in_sidebar: true` |
| Ansicht `karten` | `type: sections`, eine Section (`type: grid`) mit sechs Karten in dieser Reihenfolge: Standardkarte `sensor.demo_raumtemperatur`; `name: Bad` mit `navigate` auf `/e2e-raumtemperatur/ziel`; `name: Link` mit `url` auf `https://example.org`; `name: Ohne Aktion` mit `none`; `sensor.gibt_es_nicht`; `sensor.e2e_raumtemperatur` |
| Ansicht `ziel` | leer |
| Ansicht `breite` | `type: panel`, eine Karte zu `sensor.demo_raumtemperatur` mit einem langen Namen (Konstante, wie `LONG_NAME` der Fixture-Tests) |
| Ressource | `/local/cards/room-temperature-card.js`, `res_type: module`, genau einmal |
| Testentität | `sensor.e2e_raumtemperatur`, Grundzustand `21.5`, Attribute `friendly_name: E2E Raumtemperatur`, `device_class: temperature`, `unit_of_measurement: °C` |
| Ausgangswerte | `input_number.demo_temperature = 21`. `input_boolean.demo_light` bleibt, wie es war |
| Version | `EXPECTED_HA_VERSION = "2026.12.2"` |

### Anmeldung im Browser

- Eine Fixture `haPage` liefert eine Seite, deren Kontext das Init-Skript aus 2A hat. Das Token wird
  nur an `addInitScript` übergeben, an keine andere Playwright-API. Insbesondere wird Playwrights
  `request`-Fixture nicht mit dem Token benutzt, weil deren Call-Logs Header enthalten.
  Authentifizierte Aufrufe laufen nur über den eigenen Client mit `fetch`.
- Nach dem Laden prüft die Fixture zwei Vorbedingungen, jeweils mit eigener Meldung:
  - Die Seite steht nicht auf `/auth/authorize`. Sonst: „Anmeldung im Browser fehlgeschlagen,
    Format von hassTokens prüfen (ADR 0004, Risiko 1)“.
  - Die Sprache des Frontends ist Deutsch, sonst stimmen die erwarteten Zahlenformate nicht.
- Erscheint statt einer Karte eine HA-Fehlerkarte, meldet die Fixture einen Hinweis auf Build und
  Ressource statt eines Timeouts (Randfall „Ressource nicht ladbar“).
- **Eskalation:** Lässt sich die Anmeldung über `hassTokens` unter 2026.12.2 nicht herstellen, wird
  nicht eigenmächtig auf 2C oder 2D gewechselt. Das braucht eine Entscheidung des Menschen, weil
  dann ein Passwort in `.env.local` oder eine Änderung an der Instanz nötig wäre.

### Rendering-Zählung (AC-28, AC-29)

1. Dashboard laden und warten, bis alle Karten `updateComplete` gemeldet haben.
2. `render` am Prototyp umhüllen: Zähler pro Instanz in einer WeakMap, dazu die Zahl der neu
   verbundenen Instanzen. Erzeugt HA Karten neu, nennt die Fehlermeldung das getrennt.
3. Entität über die REST-API ändern.
4. Warten, bis die `hass`-Eigenschaft jeder Karte den neuen Zustand der geänderten Entität enthält
   (`waitForFunction`). Damit ist belegt, dass HA die Änderung an das Frontend gemeldet hat.
5. Auf `updateComplete` aller Karten warten, dann die Zähler lesen. AC-28 verlangt bei
   `input_boolean.demo_light` 0 für alle Karten. AC-29 verlangt bei `input_number.demo_temperature`
   mindestens 1 für die Karte zu `sensor.demo_raumtemperatur`.

Ein Fehlschlag von AC-28 ist ein Befund an die Karte (Referenzvergleich in `shouldUpdate`, ADR 0003),
keine Anpassung des Tests.

### Darstellung (AC-30 bis AC-34)

- **Farbmodus:** `test.use({ colorScheme })` je `describe`. Nachweis für das dunkle Theme (AC-31):
  Die berechnete Hintergrundfarbe der `ha-card` unterscheidet sich zwischen hell und dunkel, und die
  dunkle ist weniger hell (relative Luminanz).
- **Kontrast (AC-30, AC-31):** Ansicht `karten` mit der Testentität auf `abc`. Damit sind Zahlenwert,
  „nicht verfügbar“ (`sensor.gibt_es_nicht`) und „ungültiger Wert“ gleichzeitig sichtbar. Geprüft
  wird axe nach 5-vi.
- **Fokus (AC-32):** Karte „Bad“. Tab wird gedrückt, bis das tiefe `activeElement` deren `ha-card`
  ist, mit fester Obergrenze und eigener Meldung. Die Prüfung: `:focus-visible`; ein Rechteck aus
  Outline und Ring, das im Schnitt aller abschneidenden Vorfahren liegt (Lauf über den
  zusammengesetzten Baum); Pixelproben am Rand wie in den Fixture-Tests; zugänglicher Name über
  `getByRole("button", { name: /^Bad, \d+,\d\s?°C$/ })`.
- **Breiten (AC-33):** Ansicht `breite` nach 5-iii, mit denselben Layoutprüfungen wie die
  Fixture-Tests zu Karte AC-31. Die Kalibrierung ist die im Spec-Vorbehalt verlangte gleichwertige
  Annäherung.
- **Screenshots (AC-34):** `ha-e2e-results/screenshots/karten-hell.png` und `karten-dunkel.png`
  (ganze Seite). Es gibt keinen automatischen Vergleich.
- Farb- und Kontrasthelfer (`parseRgb`, `contrastRatio`) werden jetzt zweimal gebraucht. Sie
  wandern aus `e2e/room-temperature-card.spec.ts` in ein gemeinsames Modul im Kartenpaket, nicht
  nach `packages/`.

### Image

`dev/homeassistant/docker-compose.yml`: `image: ghcr.io/home-assistant/home-assistant:2026.12.2`.
Dependabot hat kein `docker`-Ökosystem, also gibt es keine automatischen Updates. Ein Wechsel der
HA-Version ändert immer zusammen das Image-Tag, `EXPECTED_HA_VERSION`, beide READMEs und ADR 0003,
Risiko 2. Danach läuft `test:ha`.

### Modulzuschnitt (`cards/room-temperature`)

| Datei | Verantwortung |
|---|---|
| `playwright.ha.config.ts` | Konfiguration nach oben, Projekte `harness`, `ha-setup`, `ha-teardown` und `ha` (Nachtrag) |
| `e2e-ha/run.mjs` | Einstieg: Env laden, AC-2, Kindprozess, Maskierung, Teardown nach Abbruch (Nachtrag), Nachkontrolle (AC-15 bis AC-18) |
| `e2e-ha/redact.mjs` | Reine Funktionen: zeilenweiser Maskierer (Token über Chunk-Grenzen, zählt Ersetzungen), Weiterleitung eines Streams durch den Maskierer, Token-Suche in Dateien. Mit JSDoc typisiert, `allowJs`/`checkJs` im Paket-`tsconfig` |
| `e2e-ha/support/env.ts` | Liest die Variablen für Setup und Tests aus `process.env`, bricht ohne `HA_E2E_RUNNER` ab (Nachtrag) |
| `e2e-ha/support/ha-client.ts` | Schnittstelle `HaClient` und Umsetzung mit REST und WebSocket. Fehler nennen Methode, Pfad und Status, nie Header |
| `e2e-ha/support/desired-state.ts` | Sollzustand (Tabelle oben) |
| `e2e-ha/support/preflight.ts` | Schritte 1 bis 4 und reine Funktionen `classifyAuth`, `versionWarning` |
| `e2e-ha/support/provision.ts` | Schritte 5 bis 8 gegen `HaClient` (per Parameter, für AC-9 mit Fake testbar) |
| `e2e-ha/support/cleanup.ts` | Idempotentes Aufräumen und Wiederherstellen mit Prüfung |
| `e2e-ha/setup/ha.setup.ts`, `e2e-ha/setup/ha.teardown.ts` (Nachtrag, vorher `global-setup.ts`/`global-teardown.ts`) | Je ein Test für die Projekte `ha-setup` und `ha-teardown`: Ablauf, Runner-Prüfung, Selbstaufräumen bei Fehlschlag bzw. Aufräumen mit Prüfung |
| `e2e-ha/support/fixtures.ts` | `ha` (Client), `haPage` (Anmeldung, Vorbedingungen), `restore` (AC-10, AC-12, Grundzustand der Testentität), `openView(view)` |
| `e2e-ha/support/dom.ts` | Funktionen für den Browser: Karten finden, Render-Zähler, Clip-Rechteck, Shadow-Ketten für axe |
| `e2e-ha/*.spec.ts` | Je eine Datei pro Gruppe der Spec, Titel nennen AC dieser Spec und Karte AC |

### Datenfluss und Zustand

- **Node-Seite:** `run.mjs` setzt die Variablen für den Kindprozess. Setup, Tests und Teardown sprechen
  über `HaClient` mit HA. Testzustand entsteht nur in HA und wird dort zurückgesetzt. Es gibt keine
  Dateien mit Zustand außer Screenshots und Artefakten ohne Token.
- **Browser-Seite:** Das Frontend meldet sich über `hassTokens` an und erhält Zustandsänderungen
  über seine eigene WebSocket-Verbindung (`subscribe_entities`). Es setzt bei jeder Änderung ein neues
  `hass` auf alle Karten der Ansicht. Die Tests lesen nur öffentliche Dinge: Rollen, Text,
  berechnete Styles, die Eigenschaft `hass` der Karte und Lits `updateComplete`.
- **Benutzte Entitäten:** `input_number.demo_temperature` → `sensor.demo_raumtemperatur` (Template,
  Live-Update, Gegenprobe), `input_boolean.demo_light` (fremde Entität), `sensor.e2e_raumtemperatur`
  (Zustände), `sensor.gibt_es_nicht` (fehlende Entität).

## Konsequenzen

**Was einfacher wird**

- Die Aussage „geprüft gegen HA 2026.12.2“ lässt sich mit einem Befehl wiederholen.
- ADR 0003, Punkt 8 (Stabilität von `hass.locale`), ist automatisiert prüfbar.
- Der manuelle Smoke-Test schrumpft auf Tap-Wirkung, Editor und VoiceOver.

**Was schwerer wird**

- Die Tests hängen an Interna von HA: `hassTokens`, Edit-Modus, Dialog „Karte hinzufügen“,
  Shadow-Struktur. Jeder Versionswechsel kann Anpassungen nötig machen. Dafür ist die Version fest.
- Eine zweite Playwright-Konfiguration und ein Wrapper im Kartenpaket wollen gepflegt werden.

**Risiken und was zu beobachten ist**

1. **Anmeldung über `hassTokens`:** Ein Bericht nennt ein Scheitern unter HA 2026.9.3. Die erste
   Browser-Fixture belegt den Weg unter 2026.12.2, bevor die Gruppen E bis I gebaut werden. Scheitert
   er, greift die Eskalation (Entscheidung des Menschen).
2. **Teardown bei Abbruch (Nachtrag neu bewertet):** Dokumentiert ist, dass das Teardown-Projekt
   nach allen abhängigen Projekten läuft. Nicht ausdrücklich dokumentiert ist, ob es nach einem roten
   Setup, nach roten Tests in `ha` oder nach Strg+C läuft. Dagegen helfen vier Dinge, keines verlässt
   sich auf das undokumentierte Verhalten: Selbstaufräumen im Setup bei Fehlschlag, Teardown-Lauf
   durch `run.mjs` nach Abbruch (Schritt 4a), Idempotenz und die Wiederherstellung beim nächsten
   Lauf. Dass das Teardown nach roten Tests in `ha` läuft, belegt das Aufräum-Inkrement mit einem
   absichtlich roten Test (Review-Protokoll). Bleibt nur der harte Abbruch von `run.mjs` selbst.
3. **`/local` nicht ausgeliefert:** Wurde `config/www` erst nach dem Start von HA angelegt, liefert
   HA 404. Der Hash-Vergleich in Schritt 5 meldet das mit Hinweis auf einen Neustart.
4. **Sprache des Nutzers `e2e`:** Die erwarteten Formate („23,5 °C“) setzen Deutsch voraus. Die Fixture
   prüft das, die README nennt es in der Einrichtung.
5. **Lecks über Werkzeuge:** `DEBUG=pw:*` oder Fehlerausgaben könnten das Token enthalten. Die
   Maskierung mit rotem Lauf deckt das ab, und `request` wird nicht mit Token benutzt.
   (Nachtrag Inkrement 6) `PW_*`, `PWTEST_*` und `DEBUG` werden bewusst weiter an das Kind vererbt.
6. **Macht des Tokens:** Ein langlebiges Admin-Token hat vollen Zugriff, zehn Jahre lang. Die README
   empfiehlt, es nur für die Dev-Instanz zu erzeugen und bei Verdacht zu widerrufen.
7. **Breite 150 px über ein schmales Fenster:** HA schaltet dabei in die mobile Ansicht. Für die
   Karte zählt nur die Containerbreite (`cqi`), deshalb ist das gleichwertig. Die Vorbedingung misst
   die tatsächliche Breite.
8. **Parallele Bedienung:** Wird nicht abgefangen. Die README weist darauf hin.

**Folgeaufgaben**

- **Issue: CI-Betrieb** mit HA-Container und Einrichtung per Skript (Onboarding, Nutzer, Token), laut
  Spec ein eigenes Issue. Der Wrapper ist schon über Variablen gesteuert. Neu wären ein Skript für
  das Onboarding und ein Secret-Konzept.
- **ADR 0003 nach der Umsetzung anpassen:** Die Zeile „Manueller Smoke-Test“ der Teststrategie wird
  auf Tap-Wirkung, Editor und VoiceOver reduziert. Punkt 8 und 10 der Umsetzungsreihenfolge bekommen
  das Ergebnis von AC-28.
- **Zweite Karte mit HA-E2E:** Erst dann wandern `ha-client`, Wrapper und Fixtures nach
  `packages/` (Regel „zweimal gebraucht“).

**Erweiterungspunkte und was später teuer wird**

- **Billig:** weitere Tests in `e2e-ha/`, weitere Karten im Sollzustand, weitere Entitäten über die
  States-API.
- **Mittel:** Tests des Editors (AC-27 bis AC-29 der Karte) über `ha-form`, abhängig von HA-Interna.
- **Teuer:** mehrere HA-Versionen als Matrix (Image-Wechsel, Onboarding pro Version) und weitere
  Browser.

## Teststrategie

| Ebene | Inhalt | ACs |
|---|---|---|
| Prüfstand, ohne HA (Projekt `harness`) | `playwright test --list` mit dem Standard-Config enthält keine Datei aus `e2e-ha/`; `ci.yml` und die Skripte `test`/`test:e2e`/`check` rufen `test:ha` nicht auf | AC-1 |
| Prüfstand, ohne HA | `run.mjs` als Kindprozess mit leerem `HA_E2E_TOKEN` und/oder `HA_E2E_URL` (Shell-Werte haben Vorrang vor `.env.local`): Exit-Code ungleich 0, Namen genannt, kein Wert | AC-2 |
| Prüfstand, ohne HA | Preflight gegen eine nicht belegte Adresse: Meldung mit URL und `pnpm ha:up` | AC-3 |
| Prüfstand, reine Funktionen | `classifyAuth` (401 → „Token ungültig“, kein Admin → „Nutzer ist kein Admin“), `versionWarning`, Maskierer (auch über Chunk-Grenzen, Zähler der Ersetzungen), Weiterleitung eines Streams durch den Maskierer, Token-Suche | AC-4, AC-5, AC-15, AC-17 |
| Prüfstand, reine Funktionen (Nachtrag) | Lesefunktion von `env.ts` ohne `HA_E2E_RUNNER`: Abbruch mit Hinweis auf den Befehl, kein Wert in der Meldung; Argumentfilter lehnt `--no-deps` ab und lässt `--project=harness` zu | AC-15 (Schutz vor Umgehung) |
| Prüfstand, mit Fake-`HaClient` | Fehler im Schritt „Dashboard“: Meldung nennt den Schritt, Aufräumen wird aufgerufen | AC-9 |
| Prüfstand, Konfiguration (Nachtrag) | `playwright test -c playwright.ha.config.ts --list --project=harness` enthält nur Prüfstand-Dateien; `--list` ohne Filter zeigt `ha-setup` vor `ha` und `ha-teardown` (Abhängigkeiten aus der geladenen Konfiguration) | AC-9, AC-11 (Verdrahtung) |
| HA-E2E (Projekt `ha`, ohne Browser; Nachtrag: vorher „Prüfstand, mit HA“) | Preflight mit falschem Token gegen die echte Instanz: „Token ungültig“, Token nicht in der Meldung | AC-4 |
| HA-E2E (Projekt `ha`, ohne Browser) | Nach dem Setup gleicht der Zustand dem Sollzustand. Gegenprobe: alten Zielpfad und doppelte Ressource herstellen, `provision` erneut ausführen, danach Sollzustand. Hash des ausgelieferten Builds gleich `dist/` | AC-6, AC-7, AC-8 |
| HA-E2E | Fixture-Wiederherstellung: Wert ändern, Test absichtlich mit Fehler im Callback, danach 21 bzw. vorheriger Zustand | AC-10, AC-12 |
| HA-E2E (Browser) | Live-Update, Kartenauswahl, Zustände, `hass.locale`, Darstellung | AC-19 bis AC-34 |
| Projekt `ha-teardown` (jeder Lauf, Nachtrag) | Testentität weg (404), 21 gesetzt; sonst roter Teardown-Test | AC-10, AC-11 |
| Nachkontrolle in `run.mjs` (jeder Lauf) | Maskierung nicht ausgelöst, keine Traces/Videos/Reports, kein Token in Dateien, `git status` unverändert | AC-15 bis AC-18 |
| Manuell, im Review-Protokoll | Zwei Läufe direkt hintereinander mit gleichem Ergebnis; (Nachtrag) ein Lauf mit absichtlich rotem Test in `ha` und ein Lauf mit Strg+C nach der Vorbereitung, danach jeweils Testentität weg | AC-11, AC-13 (Konfiguration), AC-14 |

**Bewusst nicht getestet:** die Wirkung der Tap-Aktionen, der visuelle Editor, VoiceOver, Vergleiche
von Screenshots, andere HA-Versionen und Browser, ein echter Nutzer ohne Admin-Rechte (nur über
`classifyAuth`; ein solcher Nutzer gehört nicht zur Einrichtung von Hand), das Verhalten nach einem
harten Abbruch (nur die Wiederherstellung im nächsten Lauf) und die Exit-Code-Semantik von Playwright
selbst.

Keine Snapshot-Assertions, kein `any`, keine festen Wartezeiten, lokal keine Wiederholungen.

## Umsetzungsreihenfolge

Jedes Inkrement wird mit `/tdd` umgesetzt und ist für sich lauffähig.

**Nachtrag nach Review Inkrement 1 (2026-12-13):** Der Mensch hat entschieden, den Maskierer als
neues Inkrement 2 vorzuziehen, damit jede Konsolenausgabe mit echtem Token von Beginn an maskiert
ist. Er hat akzeptiert, dass `test:ha` erst nach diesem Inkrement gegen die echte Instanz läuft. Die
folgenden Inkremente verschieben sich um eins. Die Projekte `ha-setup`, `ha-teardown` und `ha`
(Option 8B) entstehen schrittweise in den Inkrementen 3 bis 5.

1. **Gerüst und Einstieg (umgesetzt):** Image auf 2026.12.2, `.gitignore` um
   `cards/room-temperature/ha-e2e-results/`, `.env.example`, `playwright.ha.config.ts` mit Projekt
   `harness`, `run.mjs` mit Env-Prüfung und Runner-Marker, Skript `test:ha`, `tsconfig` um `e2e-ha`
   und `playwright.ha.config.ts` erweitert (AC-1, AC-2, AC-13, AC-16 Konfiguration).
2. **Maskierer und Ausgabefilterung (Nachtrag, neu):** `redact.mjs` mit dem zeilenweisen Maskierer
   als reiner Funktion (Token über Chunk-Grenzen, Zähler der Ersetzungen) und der Weiterleitung
   eines Streams durch den Maskierer. Anbindung in `run.mjs` für stdout und stderr des Kindprozesses.
   Hat der Maskierer etwas ersetzt, wird der Lauf rot und nennt nur, dass maskiert wurde. Das gehört
   zwingend dazu, sonst bliebe ein Leck still verdeckt und seine Ursache unbehoben. Deckt **AC-15
   teilweise** ab: Die Konsolenausgabe von Playwright enthält das Token nicht, belegt durch Tests der
   reinen Funktionen im Projekt `harness`. Aufwand S.
3. **Preflight:** `ha-client` (REST, WebSocket-Auth, `auth/current_user`), Schritte 1 bis 4.
   Projekt `ha-setup` (`dependencies: ["harness"]`) mit Runner-Prüfung über `env.ts` als erstem
   Schritt, Projekt `ha` (`dependencies: ["ha-setup"]`) mit dem Test „falsches Token“ (AC-3, AC-4,
   AC-5).
4. **Vorbereitung:** Sollzustand, `deploy:dev` mit Hash-Prüfung, Ressource genau einmal, Dashboard,
   Testentität, Schrittnamen in Fehlern, Selbstaufräumen, Timeout des Setup-Projekts (AC-6, AC-7,
   AC-8, AC-9).
5. **Aufräumen und Isolation:** Fixture `restore`, Projekt `ha-teardown` mit Prüfung und
   `teardown: "ha-teardown"` an `ha-setup`, Teardown-Lauf in `run.mjs` nach Abbruch (Schritt 4a),
   Beleg im Review-Protokoll für roten Test und Strg+C (AC-10 bis AC-14).
6. **Rest des Token-Schutzes:** Argumentfilter (inklusive `--project`, Ablehnung von `--no-deps`),
   Token-Suche in Dateien, Nachkontrolle auf Traces, Videos und Reports, Vergleich von
   `git status` (AC-16, AC-17, AC-18). Für **AC-15** bleibt hier der Schutz vor Umgehung über den
   Argumentfilter und der Nachweis an einem echten Lauf mit gültigem Token und absichtlich rotem
   Test, dass die gesamte Konsolenausgabe das Token nicht enthält.
7. **Anmeldung im Browser und Live-Update:** Fixture `haPage` mit `hassTokens` und Vorbedingungen,
   danach AC-19 (Karte AC-8). Beweist Risiko 1. Scheitert die Anmeldung, wird hier eskaliert, bevor
   die Inkremente 8 bis 11 beginnen.
   (Nachtrag Inkrement 7, umgesetzt) `haPage`, `openView` und `live-update.spec.ts` laufen grün gegen
   die echte Instanz (`pnpm test:ha`, 2026-12-13): Die Anmeldung über `hassTokens` funktioniert, Risiko 1
   ist belegt. Locale-Entscheidung: Die Profilsprache des Nutzers `e2e` liegt nur im localStorage des
   Menschen-Browsers, nicht in der Instanz; ohne sie nimmt HA die Browsersprache (Playwright-Standard
   en-US, erster Lauf rot). Das Projekt `ha` setzt deshalb `locale: "de-DE"`; die Vorbedingung
   `assertGermanFrontend` prüft weiter `hass.language`. Selektor und Werte „21,0 °C“ und „23,5 °C“
   sind gegen die Instanz bestätigt. H12 (Hinweis aus Inkrement 4) bleibt offen.
8. **Zustände:** AC-23 bis AC-27 (Karte AC-9 bis AC-12).
   (Nachtrag Inkrement 8, umgesetzt) `states.spec.ts` (AC-23 bis AC-27) läuft grün gegen die echte
   Instanz (`pnpm test:ha --project=ha states`, 2026-12-13, mit Vorbereitung und Teardown). Neu:
   `waitForFirstRender(page, timeoutMs)` in `support/ha-browser.ts` ersetzt das `Promise.any` in
   `openView` (30 s Timeout, normaler Fehler „weder Karte noch Fehlerkarte sichtbar“ statt
   `AggregateError`), geprüft durch `harness/wait-for-render.spec.ts`. Nicht belegt: ein zweiter
   Lauf hintereinander (AC-14, Punkt 12) und das Zeitverhalten bei langsamer Instanz. Kartencode
   unverändert. H12 (Hinweis aus Inkrement 4, `callWs`) bleibt offen.
9. **Stabilität von `hass.locale`:** AC-28, AC-29. Schließt ADR 0003, Punkt 8.
   (Nachtrag Inkrement 9, umgesetzt) `render-count.spec.ts` (AC-28, AC-29, Projekt `ha`) läuft grün
   gegen die echte Instanz (`pnpm test:ha --project=ha render-count`, 2026-12-13, mit Vorbereitung
   und Teardown; 469 Tests insgesamt grün). Neu: Helfer `support/render-count.ts`
   (`installRenderCounter`, `readRenderCounts`, `hassHasState`, `assertNoRenders`, `assertRendered`),
   geprüft durch `harness/render-count.spec.ts` (21 Tests, vorher gegen einen Stub rot). Die Tests
   waren sofort grün, weil die Karte AC-28 bereits erfüllt (Referenzvergleich in `shouldUpdate`);
   ADR 0003, Punkt 8, ist damit geschlossen. Kein Befund, Kartencode unverändert. Gegenversuch per
   Test-Mutation (Entitäten vertauscht) macht beide Tests rot. Die Suche durch Shadow-Roots steht in
   den Browserfunktionen bewusst dreifach, weil Playwright sie serialisiert und keine
   Modulreferenzen mitnimmt. Nicht belegt: ein zweiter Lauf hintereinander (AC-14, Punkt 12). H12
   (Hinweis aus Inkrement 4, `callWs`) bleibt offen, da nur REST genutzt wird.
10. **Kartenauswahl:** AC-20 bis AC-22 (Karte AC-25, AC-26).
    (Nachtrag Inkrement 10, umgesetzt) `card-picker.spec.ts` (AC-20, AC-21, AC-22; 5 Tests, Projekt
    `ha`) läuft grün gegen die echte Instanz (`pnpm test:ha --project=ha card-picker`, 2026-12-13, mit
    Vorbereitung und Teardown; 478 Tests insgesamt grün, 5 davon card-picker). Neu: Helfer
    `support/card-picker.ts`, der die HA-Interna kapselt (Dialog „Zum Dashboard hinzufügen“, Reiter
    „Nach Karte“, Community-Karten, Code-Editor `.cm-content`), geprüft durch
    `harness/card-picker.spec.ts` (`parseEntityFromYaml`, `readDashboardConfig`). Die Tests waren
    sofort grün, weil die Karte die ACs erfüllt; kein Befund, Kartencode unverändert. Gegenversuche mit
    absichtlich falschen Erwartungen wurden rot. AC-20: Wegen `preview: true` zeigt HA die
    Beschreibung nicht als Text; sie wird über die Kartensuche mit dem vollen Beschreibungstext
    geprüft, der Name als sichtbarer Button. AC-21: Die Beispielkonfiguration wird aus dem Code-Editor
    gelesen und nennt `sensor.demo_raumtemperatur` (`device_class: temperature` per `/api/states`);
    die Vorschau zeigt „Demo Raumtemperatur“ und einen Wert `\d+,\d °C`, keine `hui-error-card`.
    AC-22: `lovelace/config` wird per `callWs` vorher und nachher gelesen (nur lesen, nie speichern);
    seit Review-Runde 1 wird zusätzlich die Ausgangslage geprüft (Ansichten, Karten, Ziel, Breite aus
    `desiredDashboardConfig()`), damit „leer gleich leer“ nicht besteht. Nicht belegt: dass ein echtes
    Speichern erkannt würde. Die Bindung an HA 2026.12 (`.cm-content`, deutsche Beschriftungen, Locale
    de-DE) ist das bekannte Risiko „Interna von HA“. Der Bearbeitungsmodus `?edit=1` wird nicht
    gespeichert; aufgeräumt wird per `finally` und `restore`. Bewusst nicht umgesetzt (laut Reviewer
    vertretbar), weil fragiler: Suchwort nur aus der Beschreibung (AC-20), Temperaturwert aus
    `/api/states` (AC-21). H12 (Hinweis aus Inkrement 4, `callWs`) bleibt offen: AC-22 braucht nur
    zwei kurze WS-Aufrufe, eine Verbindung pro Aufruf bleibt belassen.
11. **Darstellung:** gemeinsame Farbhelfer extrahieren, AC-30 bis AC-34 (Karte AC-24, AC-30,
    AC-31). Danach sichtet der ui-designer die Screenshots gegen den Designleitfaden.
    (Nachtrag Inkrement 11, umgesetzt) Die Farbhelfer (`parseRgb`, `contrastRatio`, `luminance`, neu
    `parseAlpha`) liegen jetzt in `cards/room-temperature/test-support/color.ts`.
    `e2e-ha/appearance.spec.ts` nutzt `support/appearance.ts`; dessen Helfer sind durch
    `harness/appearance.spec.ts` und `harness/color.spec.ts` geprüft. AC-30/31: axe; `incomplete` der
    Regel `color-contrast` gilt als Fehler (Review-Befund). Der Dunkel-Nachweis verlangt einen
    deckenden Hintergrund (Alpha 1) und einen Luminanzabstand >= 0,2. AC-32 wartet auf die Übergänge
    der echten `ha-card` (`transition 0.3s`, per `getAnimations()`). AC-33: Die Fensterbreite wird auf
    150/600 px kalibriert; konvergiert das nicht, schlägt der Test fehl. AC-34: Screenshots liegen in
    `ha-e2e-results/screenshots/`; der Test wartet, bis `#ha-launch-screen` verschwunden ist (Befund
    der Sichtprüfung). `fullPage` erfasst in HA nur den Viewport. Die Karte blieb unverändert, die
    Sichtprüfung ergab keinen Gestaltungsmangel. Mutationen machten AC-30 (hell), AC-32 und AC-33 (bei
    150 px) rot. Nicht per Mutation geprüft: AC-31-Dunkelnachweis, Fokus-Bezeichnung, Screenshots.
    Offen: README-Erwähnung des Screenshot-Ordners (Inkrement 12); Pixelvergleich am Fokusring über
    zwei Läufe ungeprüft. Ergebnis: 539 Tests grün gegen die echte Instanz.
12. **Abschluss:** Einrichtungsanleitung in den READMEs (Onboarding, Nutzer `e2e`, Token,
    `.env.local`, Sprache Deutsch, Instanz während des Laufs nicht bedienen), ADR 0003 anpassen
    (Folgeaufgaben oben), zwei Läufe hintereinander (AC-14), dann `/spec-review`.
    (Nachtrag Inkrement 12, umgesetzt) `withRestore` wirft bei einem Nicht-Error-Wurf des Tests (oder
    bei bereits belegter `cause`) einen `AggregateError` mit dem Wert des Tests und dem
    Restore-Fehler; JSDoc nennt `cause` und `errors`. `DEBUG_FILE` wird in `run.mjs` aus der
    Kindumgebung entfernt (Entscheidung: Entfernen statt Ablehnen), geprüft durch
    `harness/run-child-env.spec.ts`. Schon abgedeckt: ungültiges Token durch `preflight.spec.ts` und
    `setup-preflight.spec.ts`; die Verdrahtung von `guard.mjs` neu durch
    `harness/run-guard-wiring.spec.ts`. Die Einrichtungsanleitung steht in
    `cards/room-temperature/README.md`, ADR 0003 ist angepasst. Restrisiko: Ein echter Lauf mit
    ungültigem Token ist nicht belegt; der Locale-Test prüft nur die Konfiguration; H12 (`callWs`,
    eine Verbindung pro Aufruf) bleibt offen. Der Runner entfernt nur `DEBUG_FILE`; weitere vom
    Entwickler selbst gesetzte Playwright-Variablen mit freiem Ausgabepfad (z. B. für Reporter) können
    außerhalb des Kartenordners schreiben und werden vom Dateiscan nicht gesehen.
    AC-14 belegt: Zwei vollständige Läufe von `pnpm test:ha` (in `cards/room-temperature`) direkt
    hintereinander ohne Codeänderung gegen die echte Testinstanz (Home Assistant 2026.12.2,
    localhost:8123) lieferten beide Exit-Code 0 und 579 bestandene Tests (1,3 bzw. 1,2 Minuten,
    inklusive Setup und Teardown). Danach war `git status` bis auf die Änderungen des Inkrements
    unverändert (keine Artefakte außerhalb der gitignorierten Ordner).
