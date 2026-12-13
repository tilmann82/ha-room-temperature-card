# Spec: E2E-Tests der Raumtemperatur-Karte gegen die Dev-Instanz von Home Assistant

> **Pfadhinweis:** Aus der Software Factory übernommen. `cards/room-temperature/` entspricht hier
> dem Repo-Wurzelverzeichnis (Entscheidung: ADR 0005).

- **Status:** Freigegeben
- **Art:** HA-Karte (Testebene für `cards/room-temperature`)
- **Datum:** 2026-12-12

Bezug: `docs/specs/room-temperature-card.md` (im Folgenden „Karten-Spec“, deren Kriterien als
„Karte AC-n“ zitiert) und `docs/adr/0003-raumtemperatur-karte.md` (Teststrategie, Risiko 2,
Umsetzungsreihenfolge Punkt 8 und 10). Architektur dieser Testebene: `docs/adr/0004-ha-e2e-tests-raumtemperatur-karte.md`.

## Problem

Die Karte ist durch Unit-, Komponenten- und Browser-Tests abgedeckt. Die Browser-Tests laufen aber
gegen eine Testseite, die `ha-card` ersetzt und die Werte des Default-Themes nur annimmt. Mehrere
Punkte lassen sich deshalb bisher nur von Hand in der Dev-Instanz prüfen, oder sie sind noch gar nicht
geprüft:

- Live-Update mit einem echten Sensor (Karte AC-8)
- Eintrag in der Kartenauswahl und Beispielkonfiguration (Karte AC-25, AC-26)
- Zustände `unavailable`, `unknown`, ungültiger Wert und fehlende Entität mit echten HA-Daten
  (Karte AC-9 bis AC-12)
- Stabilität der Referenz von `hass.locale`: Eine Änderung an einer fremden Entität darf kein
  Neu-Rendern auslösen (ADR 0003, Punkt 8, offen)
- Darstellung mit echter `ha-card` und echtem Theme in Hell und Dunkel (Karte AC-24, AC-30, AC-31)

Manuelle Prüfungen sind langsam, werden vergessen und lassen sich nach einem HA-Update nicht billig
wiederholen. Ohne diese Testebene bleibt die Aussage „geprüft gegen HA 2026.12.2“ eine Momentaufnahme.

## Nutzer & Kontext

- **Wer:** Entwickler und Agenten der Software Factory, die an der Karte arbeiten.
- **Wo:** Nur lokal auf dem Entwicklungsrechner, gegen die Docker-Dev-Instanz (`pnpm ha:up`,
  http://localhost:8123).
- **Wann:** Bewusst von Hand gestartet, z. B. vor einem Review, nach einer Änderung an der Karte
  oder nach einem Wechsel der HA-Version.
- **Voraussetzungen von Hand:** Die Instanz ist onboarded. Es gibt einen Nutzer `e2e` mit
  Admin-Rechten und ein langlebiges Token. Die Zugangsdaten liegen in `HA_E2E_URL` und
  `HA_E2E_TOKEN` in `.env.local`. Die Datei ist gitignoriert (Muster `.env.*`).

## Ziel & Erfolgskriterien

- Ein einziger Befehl prüft die unten genannten Kriterien der Karten-Spec automatisch gegen die
  echte Instanz.
- Der offene Prüfpunkt „Stabilität von `hass.locale`“ aus ADR 0003 ist mit einem automatisierten
  Ergebnis geschlossen.
- Nach jedem Lauf ist die Instanz wieder im Ausgangszustand. Das gilt auch nach einem fehlgeschlagenen
  Lauf.
- Das Token erscheint in keiner Ausgabe und in keiner Datei, die der Lauf erzeugt.
- Zwei Läufe hintereinander ohne Codeänderung liefern dasselbe Ergebnis.

## Umfang

### Enthalten (MVP)

- Ein eigener Befehl für diese Testebene, getrennt von `pnpm check`, `pnpm test:e2e` und CI.
- Vorbereitung durch die Tests selbst über die HA-API: Test-Dashboard, Ressource der Karte und
  virtuelle Testentität.
- Tests für Live-Update, Kartenauswahl und Beispielkonfiguration, Zustände, `hass.locale`-Stabilität
  und Darstellung in Hell und Dunkel.
- Aufräumen nach jedem Test.
- Screenshots beider Farbmodi zur Sichtprüfung durch den Menschen, ohne automatischen Vergleich.
- Die Image-Version der Dev-Instanz in `dev/homeassistant/docker-compose.yml` wird fest auf
  2026.12.2 gesetzt.
- Eine kurze Anleitung zur Einrichtung von Hand: Onboarding, Admin-Nutzer `e2e`, Token,
  `.env.local`.

### Ausdrücklich nicht enthalten

- Ausführung in CI und Einrichtung einer Instanz per Skript (Onboarding, Nutzer, Token). Das kommt
  später als eigenes Issue.
- VoiceOver und Ansagen des Screenreaders (Karte AC-13), bleibt manuell.
- Der visuelle Editor (Karte AC-27 bis AC-29), bereits von Hand geprüft.
- Die Wirkung der Tap-Aktionen in HA (Karte AC-20 bis AC-22), also More-Info-Dialog, Navigation und
  Öffnen der URL.
- Pixel- oder Screenshot-Vergleiche gegen Referenzbilder.
- Andere HA-Versionen als 2026.12.2, eigene Themes und Community-Themes.
- Andere Browser als den bisher genutzten (Chromium).
- Änderungen am Verhalten der Karte. Findet diese Testebene einen Fehler, geht er als Befund an die
  Karte zurück.

## Daten & Schnittstellen

- **Instanz:** HA 2026.12.2 unter `HA_E2E_URL`, Anmeldung mit `HA_E2E_TOKEN` (Nutzer `e2e`,
  Admin).
- **Echte Entitäten aus `configuration.yaml`:**
  - `input_number.demo_temperature` treibt den Sensor, Ausgangswert 21.
  - `sensor.demo_raumtemperatur` ist der Template-Sensor mit `device_class: temperature`.
  - `input_boolean.demo_light` dient als fremde Entität.
- **Virtuelle Testentität:** z. B. `sensor.e2e_raumtemperatur` mit `device_class: temperature` und
  Einheit °C. Nur der Test legt sie an, setzt ihre Zustände und löscht sie wieder. Sie steht nicht in
  `configuration.yaml`.
- **Test-Dashboard:** `url_path` `e2e-raumtemperatur` mit der Ansicht `karten` und der leeren
  Ansicht `ziel`. In `karten` liegen diese Karten:
  - Standardkarte zu `sensor.demo_raumtemperatur`
  - Karte mit Namen „Bad“ und `navigate` auf `/e2e-raumtemperatur/ziel`
  - Karte mit `url` auf `https://example.org`
  - Karte mit `none`
  - Karte zu `sensor.gibt_es_nicht`
  - Karte zur virtuellen Testentität
- **Ressource:** `/local/cards/room-temperature-card.js` (Typ Modul). Sie liefert den aktuellen
  Build der Karte.
- **Besitz der Daten:** Die Instanz gehört dem Entwickler. Die Tests ändern nur, was diese Spec
  nennt, und stellen den Ausgangszustand wieder her.
- **Offline:** nicht relevant. Ohne erreichbare Instanz bricht der Lauf ab (AC-3).

## Akzeptanzkriterien

### Gruppe A: Einstieg und Abbruch

- **AC-1:** Given das Repo ist installiert, When jemand `pnpm check` oder `pnpm test:e2e` ausführt
  oder der CI-Workflow läuft, Then werden die Tests dieser Spec nicht ausgeführt. Sie laufen nur über
  einen eigenen, in der README dokumentierten Befehl.
- **AC-2:** Given `HA_E2E_URL` oder `HA_E2E_TOKEN` fehlt oder ist leer, When der Befehl gestartet
  wird, Then bricht der Lauf vor dem ersten Test mit einem Exit-Code ungleich 0 ab. Die Meldung nennt
  den Namen jeder fehlenden Variable und den Ort `.env.local`, aber keinen Wert einer Variable.
- **AC-3:** Given beide Variablen sind gesetzt, die Instanz unter `HA_E2E_URL` ist aber nicht
  erreichbar, When der Befehl gestartet wird, Then bricht der Lauf mit einem Exit-Code ungleich 0 und
  einer Meldung ab, die die URL nennt und auf `pnpm ha:up` verweist.
- **AC-4:** Given die Instanz ist erreichbar, das Token wird aber abgelehnt oder gehört zu einem
  Nutzer ohne Admin-Rechte, When der Befehl gestartet wird, Then bricht der Lauf mit einem Exit-Code
  ungleich 0 und einer Meldung ab, die zwischen „Token ungültig“ und „Nutzer ist kein Admin“
  unterscheidet und das Token nicht enthält.
- **AC-5:** Given die Instanz meldet eine andere Version als 2026.12.2, When der Lauf startet, Then
  nennt die Konsolenausgabe die gefundene und die erwartete Version deutlich als Warnung, und die
  Tests laufen weiter.

### Gruppe B: Vorbereitung der Instanz

- **AC-6:** Given eine onboarded Instanz ohne Test-Dashboard, ohne Ressource und ohne Testentität,
  When der Lauf startet, Then sind vor dem ersten Test das Test-Dashboard, die Ressource und die
  virtuelle Testentität so angelegt, wie unter „Daten & Schnittstellen“ beschrieben. Die
  `navigate`-Karte zeigt auf `/e2e-raumtemperatur/ziel`.
- **AC-7:** Given Test-Dashboard und Ressource existieren bereits, auch mit abweichendem Inhalt
  (z. B. dem alten Zielpfad `/dashboard-e2e/ziel`), When der Lauf startet, Then entsprechen sie danach
  genau dem beschriebenen Sollzustand, und es gibt die Ressource der Karte genau einmal.
- **AC-8:** Given der Quellcode der Karte wurde seit dem letzten Lauf geändert, When der Lauf startet,
  Then lädt das Test-Dashboard den Build aus dem aktuellen Quellstand und nicht einen älteren Build.
- **AC-9:** Given die Vorbereitung schlägt fehl (z. B. das Dashboard lässt sich nicht anlegen), When
  der Lauf startet, Then bricht er mit einem Exit-Code ungleich 0 und einer Meldung zum fehlgeschlagenen
  Schritt ab, statt Tests mit unvollständigem Aufbau auszuführen.

### Gruppe C: Aufräumen und Isolation

- **AC-10:** Given ein Test hat `input_number.demo_temperature` geändert, When der Test endet, egal ob
  bestanden oder fehlgeschlagen, Then steht `input_number.demo_temperature` wieder auf 21.
- **AC-11:** Given der Lauf hat die virtuelle Testentität angelegt, When der Lauf endet, egal ob
  bestanden, fehlgeschlagen oder abgebrochen nach erfolgreicher Vorbereitung, Then existiert die
  Testentität in der Instanz nicht mehr.
- **AC-12:** Given ein Test hat `input_boolean.demo_light` umgeschaltet, When der Test endet, Then hat
  `input_boolean.demo_light` wieder den Zustand von vor dem Test.
- **AC-13:** Given mehrere Tests dieser Spec, When der Lauf ausgeführt wird, Then laufen sie
  nacheinander und nicht parallel.
- **AC-14:** Given ein vollständiger Lauf ist beendet, When derselbe Befehl ohne Codeänderung sofort
  noch einmal ausgeführt wird, Then ist das Ergebnis jedes Tests gleich.

### Gruppe D: Schutz des Tokens

- **AC-15:** Given ein Lauf mit gültigem Token, auch einer mit fehlgeschlagenen Tests, When der Lauf
  endet, Then kommt der Wert von `HA_E2E_TOKEN` in der gesamten Konsolenausgabe nicht vor.
- **AC-16:** Given ein Lauf mit gültigem Token, auch einer mit fehlgeschlagenen Tests, When der Lauf
  endet, Then hat er keinen Trace, kein Video und keinen HTML-Report erzeugt.
- **AC-17:** Given ein Lauf mit gültigem Token, auch einer mit fehlgeschlagenen Tests, When nach dem
  Lauf alle Dateien durchsucht werden, die er im Repo erzeugt oder geändert hat, Then enthält keine
  davon den Wert von `HA_E2E_TOKEN`.
- **AC-18:** Given ein Lauf hat Dateien erzeugt (Screenshots bei Fehlern, Screenshots der Farbmodi,
  Testergebnisse), When danach `git status` ausgeführt wird, Then erscheint keine dieser Dateien als
  neu oder geändert, weil alle Ablageorte gitignoriert sind.

### Gruppe E: Live-Update (Karte AC-8)

- **AC-19:** Given das Test-Dashboard zeigt die Standardkarte zu `sensor.demo_raumtemperatur` mit dem
  Wert zu `input_number.demo_temperature` = 21, When der Test `input_number.demo_temperature` über die
  HA-API auf einen anderen Wert setzt (z. B. 23,5), Then zeigt die Karte innerhalb des Timeouts den
  neuen Wert gemäß Karten-Spec (z. B. „23,5 °C“), ohne dass die Seite neu geladen wurde.

### Gruppe F: Kartenauswahl und Beispielkonfiguration (Karte AC-25, AC-26)

- **AC-20:** Given das Test-Dashboard ist im Bearbeitungsmodus, When der Test den Dialog „Karte
  hinzufügen“ öffnet, Then ist die Raumtemperatur-Karte darin mit dem Namen und der Beschreibung aus
  ihrer Registrierung auffindbar.
- **AC-21:** Given die Raumtemperatur-Karte ist im Dialog ausgewählt, When HA die
  Beispielkonfiguration erzeugt, Then nennt die Konfiguration eine vorhandene Entität mit
  `device_class: temperature`, und die Vorschau zeigt Raumname und Temperatur dieser Entität ohne
  Fehlermeldung.
- **AC-22:** Given der Test hat den Dialog geöffnet und geprüft, When er den Dialog abbricht, Then ist
  die gespeicherte Konfiguration des Test-Dashboards unverändert.

### Gruppe G: Zustände (Karte AC-9 bis AC-12)

- **AC-23:** Given das Test-Dashboard zeigt die Karte zur virtuellen Testentität, When der Test deren
  Zustand über die HA-API auf `unavailable` setzt, Then zeigt die Karte den Titel und „nicht
  verfügbar“ statt eines Werts.
- **AC-24:** Given dieselbe Ausgangslage, When der Test den Zustand auf `unknown` setzt, Then zeigt
  die Karte dieselbe Darstellung wie in AC-23.
- **AC-25:** Given dieselbe Ausgangslage, When der Test den Zustand auf `abc` setzt, Then zeigt die
  Karte „ungültiger Wert“ statt einer Zahl.
- **AC-26:** Given dieselbe Ausgangslage und die Karte zeigt einen dieser Zustände, When der Test den
  Zustand wieder auf einen Zahlenwert setzt (z. B. `19.96`), Then zeigt die Karte ohne Neuladen den
  gerundeten Wert (z. B. „20,0 °C“).
- **AC-27:** Given das Test-Dashboard enthält die Karte zu `sensor.gibt_es_nicht`, When das Dashboard
  geladen ist, Then zeigt diese Karte `sensor.gibt_es_nicht` als Titel und „nicht verfügbar“.

### Gruppe H: Stabilität von `hass.locale` (ADR 0003, Punkt 8)

- **AC-28:** Given das Test-Dashboard ist geladen und die Karten sind fertig gerendert, When der Test
  `input_boolean.demo_light` umschaltet und HA die Änderung an das Frontend gemeldet hat, Then hat
  keine Raumtemperatur-Karte erneut gerendert. Gezählt wird von außen im Browser, ohne Hilfscode im
  Produktivcode der Karte.
- **AC-29:** Given dieselbe Zählung wie in AC-28, When der Test `input_number.demo_temperature`
  ändert, Then hat mindestens die Karte zu `sensor.demo_raumtemperatur` erneut gerendert. Das ist die
  Gegenprobe, dass die Zählung funktioniert.

### Gruppe I: Darstellung in Hell und Dunkel (Karte AC-24, AC-30, AC-31)

- **AC-30:** Given das Test-Dashboard mit Default-Theme und einem Browser im hellen Farbschema, When
  die Karten mit Zahlenwert, „nicht verfügbar“ und „ungültiger Wert“ gerendert sind, Then meldet die
  automatische Barrierefreiheitsprüfung für den Bereich dieser Karten keinen Kontrastverstoß nach
  WCAG 2.1 AA.
- **AC-31:** Given wie AC-30, aber mit dunklem Farbschema des Browsers, When die Karten gerendert
  sind, Then meldet die Prüfung ebenfalls keinen Kontrastverstoß. Zusätzlich ist nachgewiesen, dass
  HA tatsächlich das dunkle Theme anwendet: Der Kartenhintergrund unterscheidet sich vom hellen Modus.
- **AC-32:** Given eine Karte mit Tap-Aktion ungleich `none` im hellen und im dunklen Modus, When sie
  per Tastatur fokussiert wird, Then ist ein Fokusindikator innerhalb der echten `ha-card` sichtbar,
  also nicht von einem übergeordneten Element abgeschnitten, und die Karte hat eine zugängliche
  Bezeichnung mit Raumname und Temperatur.
- **AC-33:** Given das Test-Dashboard in einer Ansicht, in der die Karte etwa 150 px und in einer, in
  der sie etwa 600 px breit ist, When die Karte mit langem Namen und mit Zahlenwert gerendert wird,
  Then läuft weder Titel noch Wert über die Karte hinaus, und der Wert ist nicht abgeschnitten.
- **AC-34:** Given ein vollständiger Lauf, When er endet, Then liegt für den hellen und den dunklen
  Modus je ein Screenshot des Test-Dashboards in einem gitignorierten Ordner, den die README nennt.
  Kein Test vergleicht diese Screenshots automatisch.

## Randfälle & Fehlerverhalten

- **Zugangsdaten fehlen:** Fehlende oder leere Variablen, eine nicht erreichbare Instanz, ein
  ungültiges Token oder ein Nutzer ohne Admin-Rechte führen immer zu einem roten Abbruch mit
  verständlicher Meldung (AC-2 bis AC-4). Es wird nie still übersprungen.
- **Abweichende HA-Version:** Eine andere Version führt zu einer Warnung, nicht zum Abbruch (AC-5,
  siehe Annahmen).
- **Altlasten früherer Läufe:** Ein Lauf, der vorher hart abgebrochen wurde (z. B. Strg+C während der
  Vorbereitung), kann eine Testentität oder einen geänderten Wert hinterlassen. Der nächste Lauf
  stellt den Sollzustand trotzdem her (AC-7) und räumt danach auf.
- **Zielpfad der Navigation:** Das von Hand angelegte Dashboard enthält den falschen Zielpfad
  `/dashboard-e2e/ziel`. Die Vorbereitung korrigiert ihn auf `/e2e-raumtemperatur/ziel` (AC-6,
  AC-7). Ob die Navigation tatsächlich wirkt, ist Nicht-Ziel.
- **Langsame Instanz:** Kurz nach `pnpm ha:up` reagiert die Instanz eventuell langsam. Die Tests
  warten auf sichtbare Zustände mit begrenztem Timeout. Feste Wartezeiten gibt es nicht.
- **Fehlgeschlagene Tests:** Aufräumen läuft trotzdem (AC-10 bis AC-12). Ein Screenshot ist erlaubt,
  ein Trace nicht (AC-16).
- **Ressource nicht ladbar:** Ist die Karte nicht gebaut oder nicht ausgeliefert, zeigt HA einen
  Kartenfehler. Die Tests schlagen dann mit einer Meldung fehl, die auf den Build oder die Ressource
  hinweist, statt nur einen Timeout zu melden.
- **Nutzer arbeitet parallel:** Der Entwickler ändert während des Laufs dieselben Entitäten oder
  dasselbe Dashboard. Das wird nicht abgefangen. Die Anleitung weist darauf hin, die Instanz während
  des Laufs nicht zu bedienen.

## Nicht-funktionale Anforderungen

- **Datenschutz und Sicherheit:**
  - Das Token wird nie ausgegeben, nie geschrieben und nie committet (AC-15 bis AC-18).
  - `.env.local` bleibt gitignoriert.
  - Echte Tokens erscheinen nicht in Testcode, Fixtures oder Dokumentation.
  - Eine `.env.example` mit leeren Werten ist erlaubt.
- **Stabilität:**
  - Keine festen Wartezeiten.
  - Lokal keine automatischen Wiederholungen, damit unzuverlässige Tests auffallen.
  - Zwei Läufe hintereinander liefern dasselbe Ergebnis (AC-14).
- **Laufzeit:** Ein vollständiger Lauf gegen eine laufende Instanz dauert auf einem
  Entwicklungsrechner höchstens etwa 2 Minuten (Richtwert, kein Testkriterium).
- **Wartbarkeit:**
  - Jeder Test nennt die Kriterien, die er abdeckt (AC dieser Spec und Karte AC).
  - Sollzustand der Instanz an einer Stelle beschrieben.
  - Keine neue Laufzeitabhängigkeit der Karte.
  - Neue Dev-Abhängigkeiten nur mit Begründung.
- **Qualitätsregeln des Repos:** Die Tests prüfen Verhalten und nutzen keine Snapshot-Assertions.
  Kein `any`.
- **Kosten:** keine. Alles läuft lokal.

## UI-Anforderungen

Keine neue Oberfläche. Für die Ausgabe des Befehls gilt:

- Meldungen auf Deutsch, eindeutig und mit dem nächsten Schritt (z. B. „`HA_E2E_TOKEN` fehlt in
  `.env.local`. Siehe README, Abschnitt …“).
- Screenshots beider Farbmodi dienen der Sichtprüfung durch den Menschen gegen den Designleitfaden
  (`docs/design/apple-design-principles.md`). Sie ersetzen keine Assertion.

## Zusammengehörige Kriterien (Hinweis für den Architekten)

Die Einteilung in Inkremente entscheidet der Architekt. Fachlich gehören diese Kriterien zusammen:

| Gruppe | Thema | ACs | Karte AC |
|---|---|---|---|
| A | Einstieg und Abbruch | AC-1 bis AC-5 | – |
| B | Vorbereitung der Instanz | AC-6 bis AC-9 | – |
| C | Aufräumen und Isolation | AC-10 bis AC-14 | – |
| D | Schutz des Tokens | AC-15 bis AC-18 | – |
| E | Live-Update | AC-19 | AC-8 |
| F | Kartenauswahl und Beispielkonfiguration | AC-20 bis AC-22 | AC-25, AC-26 |
| G | Zustände | AC-23 bis AC-27 | AC-9 bis AC-12 |
| H | Stabilität von `hass.locale` | AC-28, AC-29 | Performance-Anforderung, ADR 0003 Punkt 8 |
| I | Darstellung Hell und Dunkel | AC-30 bis AC-34 | AC-24, AC-30, AC-31 |

Die Gruppen A bis D sind Voraussetzung für alle weiteren.

## Offene Punkte / Annahmen

- **Annahme, nicht ausdrücklich bestätigt:** Eine abweichende HA-Version führt nur zu einer Warnung,
  nicht zum Abbruch (AC-5). Alternative: ein harter Abbruch.
- **Annahme:** Die Vorbereitung baut die Karte und liefert sie in die Instanz aus (AC-8). Wie das
  geschieht (z. B. über das vorhandene `deploy:dev`), entscheidet der Architekt.
- **Annahme:** Die Kartenbreiten von etwa 150 und 600 px (AC-33) lassen sich in echter HA über die
  Fenstergröße oder das Layout der Ansicht herstellen. Geht das nicht genau, entscheidet der
  Architekt über eine gleichwertige Annäherung und hält sie im ADR fest.
- **Annahme:** Die Beispielkonfiguration (AC-21) darf entweder `sensor.demo_raumtemperatur` oder die
  virtuelle Testentität nennen, weil beide `device_class: temperature` haben. Geprüft wird nur, dass
  eine vorhandene Temperatur-Entität genannt wird.
- **Annahme:** Kontrast wird nur für die Karten dieser Spec geprüft, nicht für den Rest der
  HA-Oberfläche.
- **Bestätigt:** Die Image-Version in `dev/homeassistant/docker-compose.yml` wird fest auf 2026.12.2
  gesetzt. Damit passt sie zur „geprüften Version“ aus ADR 0003, Risiko 2.
- **Bestätigt:** `test-results/` und `playwright-report/` stehen bereits in `.gitignore`. Der Ordner
  für die Screenshots der Farbmodi muss ebenfalls ignoriert sein (AC-18, AC-34).
- **Folge-Issue:** CI-Betrieb mit HA-Container und Einrichtung per Skript.
- **Folge:** Die Karten-Spec bekommt einen Verweis auf diese Spec. Die Teststrategie in ADR 0003
  (Zeile „Manueller Smoke-Test“) wird nach der Umsetzung angepasst.
