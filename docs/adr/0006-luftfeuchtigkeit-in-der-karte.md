# ADR 0006: Luftfeuchtigkeit in der Karte (Release v1.1.0)

- **Status:** Angenommen (2026-12-13)
- **Datum:** 2026-12-13
- **Spec:** docs/specs/room-temperature-card.md, Abschnitt „Luftfeuchtigkeit (v1.1.0)“
  (Karten-AC-39 bis Karten-AC-53; ersetzt die Erwartungen von AC-17, AC-25, AC-26, AC-28)

## Kontext

Die Karte soll neben Temperatursensoren auch Luftfeuchtesensoren darstellen. Per YAML geht das
schon heute, weil `validateConfig` nur die Domäne `sensor` prüft und `computeView` keine
Messgröße kennt. Es fehlen: Auswahl im Editor, Beispielkonfiguration für reine Feuchte-Installationen,
eine Bedienungshilfe mit Messgröße und neutrale Bezeichnungen (Kartenauswahl, HACS, Fehlermeldung).

Diese Produktentscheidungen hat der Mensch getroffen, sie stehen hier nicht zur Wahl:

- genau eine Entität pro Karte, keine neue Konfigurationsoption;
- Kartentyp `custom:room-temperature-card`, Elementname und Reponame bleiben;
- die Messgröße ergibt sich aus `device_class` (`temperature` | `humidity`);
- immer genau eine Nachkommastelle, auch für Feuchte;
- der Editor bietet Temperatur- und Feuchtesensoren an.

Randbedingungen aus ADR 0001 und 0003: Lit, keine neue Laufzeitabhängigkeit, reine Funktionen in
`config.ts`/`display.ts`/`editor-schema.ts`, die Karte rendert nur bei Änderung der eigenen Entität,
der Locale oder der Konfiguration (`shouldUpdate`). ADR 0004: der HA-E2E-Layer prüft den
Temperaturfall gegen eine echte Instanz. ADR 0005: Veröffentlichung über HACS mit `hacs.json`
(`name`, `filename`), Release über Tag `vX.Y.Z`.

Geprüfter Befund (HA-Doku „Selectors“, Entity-Selector): `filter` akzeptiert ein Objekt oder eine Liste
von Objekten; `device_class` darf ein String oder eine Liste von Strings sein. Mindestversion laut
`hacs.json` ist 2026.12.0, beides ist dort verfügbar.

Es gibt sechs Teilfragen. Nur die erste ist eine echte Architekturfrage. Für die übrigen gibt es
jeweils eine naheliegende Lösung, die Alternativen sind kurz genannt.

## Optionen

### 1. Wo wird die Messgröße erkannt?

**Option 1A: Zur Renderzeit in `display.ts` aus dem Entitätszustand.** `computeView(config, hass)`
liest `hass.states[entity].attributes.device_class` und schlägt in einer festen Tabelle
`MEASUREMENT_LABELS` (`{ humidity: "Luftfeuchtigkeit" }`) ein Label nach. Nur wenn es ein Label gibt
und `kind === "value"` gilt, lautet `accessibleLabel` „<Titel>, <Label> <Wert> <Einheit>“. Sonst
bleibt alles wie in v1.0.3. Konfiguration, Typen und Karte bleiben unverändert.
- **Vorteile:** Sehr wenig Produktivcode (etwa 10 Zeilen), alles in einer reinen Funktion, die schon
  heute vollständig per Unit-Test abgedeckt ist. Die Aktualisierung funktioniert ohne Zusatzaufwand:
  Ändert sich `device_class` oder der Zustand, liefert HA ein neues Zustandsobjekt der Entität, und
  `shouldUpdate` vergleicht genau dieses Objekt. Fehlende oder unbekannte `device_class` (inkl.
  `temperature`) fallen in den neutralen Zweig. Damit sind AC-45 und AC-48 erfüllt, ohne Sonderfall.
- **Nachteile:** Die Messgröße ist kein eigener, benannter Wert im Modell der Karte. Kommt später
  Verhalten hinzu, das von der Messgröße abhängt (Icon, Grenzwerte), muss man das Label zu einem
  Messgrößen-Typ ausbauen.
- **Aufwand:** S.
- **Risiken:** Gering. Feuchtesensoren mancher Integrationen haben keine `device_class`. Sie werden
  dann neutral angesagt („Wohnzimmer, 49,1 %“). Die Spec lässt das ausdrücklich zu (AC-45).

**Option 1B: Messgröße in der Konfiguration bzw. im Kartenzustand festhalten.** `validateConfig`
oder ein `willUpdate` in der Karte ermittelt eine `measurement: "temperature" | "humidity" | "other"`
und speichert sie im normalisierten Config-Objekt oder in einem Zustandsfeld. `computeView` liest sie
von dort.
- **Vorteile:** Die Messgröße ist ein expliziter, typisierter Wert. Spätere Erweiterungen hätten
  einen festen Ankerpunkt.
- **Nachteile:** `setConfig` läuft oft vor dem ersten `hass`, die Messgröße ist dort also unbekannt.
  Sie müsste in `willUpdate` nachgezogen und bei jeder Zustandsänderung erneuert werden: doppelte
  Zustandshaltung neben `hass`, mehr Code in der Lit-Klasse, die schwerer zu testen ist als die reine
  Funktion. Ein Feld im Config-Objekt würde außerdem in `detail.config` des `hass-action`-Events
  landen (ADR 0003, 1A) und wirkt wie eine Option, obwohl die Spec Messgrößen-Optionen ausschließt.
- **Aufwand:** M.
- **Risiken:** Veraltete Messgröße nach einem Wechsel der Entität im Editor oder nach einer Änderung
  von `device_class`. Mehr Angriffsfläche für Regressionen bei AC-8, AC-14 und Performance.

**Option 1C (verworfen): eigene Klasse bzw. eigenes Element für Feuchte.** Widerspricht der
Produktentscheidung „ein Kartentyp“ und verdoppelt Registrierung, Editor und Tests.

### 2. Editor-Filter und Beispielkonfiguration

**Option 2A:** ein Filterobjekt mit Liste,
`{ entity: { filter: { domain: "sensor", device_class: ["temperature", "humidity"] } } }`.
**Option 2B:** Liste von Filterobjekten,
`filter: [{ domain: "sensor", device_class: "temperature" }, { domain: "sensor", device_class: "humidity" }]`.
Beide sind laut HA-Doku gleichwertig. 2A ist kürzer und drückt „Sensor, eine von zwei Messgrößen“
direkt aus.

**Beispielkonfiguration:** Variante (i) `findTemperatureEntity` bleibt unverändert. Neu kommt eine
exportierte Funktion `findSensorByDeviceClass(hass, deviceClass)` hinzu, auf die
`findTemperatureEntity` delegiert. `getStubConfig` lautet dann
`findTemperatureEntity(hass) ?? findSensorByDeviceClass(hass, "humidity") ?? "sensor.temperatur"`.
Variante (ii) `findTemperatureEntity` wird zu einer Suche mit Prioritätsliste umgebaut bzw.
umbenannt. (i) lässt die acht bestehenden AC-26-Tests in `config.test.ts` unberührt (AC-52) und macht
die Priorität Temperatur vor Feuchte an genau einer Stelle sichtbar. (ii) ändert die Bedeutung eines
bestehenden Namens oder zwingt zum Umbau der Tests.

### 3. Texte

Es gibt keine sinnvolle Alternative zu festen deutschen Konstanten, denn Mehrsprachigkeit ist laut
Spec ein Nicht-Ziel. Der einzige echte Spielraum ist, wo die Texte liegen. Sie bleiben bei ihrem
Verbraucher: das Messgrößen-Label in `display.ts` (wie `UNAVAILABLE_TEXT`), die Fehlermeldung in
`config.ts`, Name und Beschreibung in `index.ts`. Eine eigene `strings.ts` lohnt sich bei drei neuen
Texten nicht.

### 4. Namensgebung im Code

**Option 4A: nichts umbenennen.** Dateien, Klasse `RoomTemperatureCard`, `RoomTemperatureCardConfig`,
`formatTemperature`, `findTemperatureEntity` und Element `room-temperature-card` bleiben. Nur die
Doc-Kommentare werden angepasst („formatiert den Messwert, historisch Temperatur“).
**Option 4B: interne Bezeichner neutral umbenennen** (`formatMeasurement`, `RoomClimateCard` …).
4B bringt keinen Nutzen für Anwender, berührt aber die Tests zu AC-4 bis AC-6 (`display.test.ts`
importiert `formatTemperature`) und widerspricht damit AC-52 („bestehende Tests ohne Anpassung
grün“). Außerdem bleiben Typ und Element ohnehin `room-temperature-*`, eine teilweise Umbenennung wäre
also inkonsistent.

## Entscheidung

Gewählt: **1A, 2A mit Beispielkonfiguration nach Variante (i), Texte beim Verbraucher (3), 4A.**

Begründung: Jede gewählte Option ist die einfachste, die die Kriterien AC-39 bis AC-53 erfüllt. Die
Messgröße ist eine reine Anzeigefrage, die heute nur die Bedienungshilfe betrifft. Sie gehört
deshalb in die reine Anzeige-Funktion, deren Eingabe (`hass`) die Aktualisierung bereits über den
bestehenden `shouldUpdate` liefert. Keine neue Abhängigkeit, kein neues Modul, keine Änderung an
`types.ts`, an der Lit-Klasse (außer `getStubConfig`) oder am Layout.

### Festlegungen im Einzelnen

| Datei | Änderung | AC |
|---|---|---|
| `src/display.ts` | Konstante `MEASUREMENT_LABELS: Readonly<Record<string, string>> = { humidity: "Luftfeuchtigkeit" }`. In `computeView` wird für `kind: "value"` das Label vor den Wert gesetzt, wenn `device_class` ein Label hat: „Wohnzimmer, Luftfeuchtigkeit 49,1 %“. Ohne Einheit: „Wohnzimmer, Luftfeuchtigkeit 49,1“. `unavailable`/`invalid` bleiben unverändert (AC-41 verlangt Gleichheit mit AC-9 bis AC-13). `temperature`, fremde und fehlende `device_class` ergeben kein Label. Den Wert von `device_class` nur über einen Typcheck `typeof === "string"` lesen (Attribute sind `unknown`); ein Lookup mit `Object.hasOwn`, damit Schlüssel wie `toString` kein Label liefern. | 39–45, 48 |
| `src/config.ts` | Meldung bei falscher Domäne: „Die Entität „light.flur“ ist kein Sensor. Bitte eine Entität der Domäne sensor. angeben, z. B. sensor.temperatur“. Das Beispiel `sensor.temperatur` bleibt wie in AC-15, damit beide Meldungen zusammenpassen. Neu: `findSensorByDeviceClass(hass, deviceClass)`; `findTemperatureEntity` delegiert darauf, Verhalten unverändert. | 46, 47, 51 |
| `src/room-temperature-card.ts` | Nur `getStubConfig`: Priorität Temperatur > Feuchte > Platzhalter `sensor.temperatur`. Kein neues Feld, `shouldUpdate`, `render`, `getGridOptions`, `getCardSize` bleiben. | 51, 52 |
| `src/editor-schema.ts` | Entity-Selector nach 2A, `required: true` bleibt. | 50 |
| `src/index.ts` | `name: "Raumklima-Karte"`, `description: "Zeigt die Temperatur oder Luftfeuchtigkeit eines Raums mit Home Assistant an."` (nennt beide Messgrößen; die Suche nach „Temperatur“ findet die Karte weiterhin). `type` bleibt. | 49 |
| `hacs.json` | `name: "Raumklima-Karte"`; `filename` und `homeassistant` bleiben. | 53 |
| `README.md` | Titel und Text neutral („Raumklima-Karte“), HACS-Suchbegriff neu, Tabelle `entity` = „Temperatur- oder Feuchtesensor (Domäne `sensor.`)“, je ein YAML-Beispiel für Temperatur und Feuchte, Hinweis, dass der Typ `custom:room-temperature-card` bleibt; Alt-Text des Bildes anpassen. | 53 |
| `package.json` | `version: "1.1.0"`. | 53 |

Nicht geändert werden: `types.ts`, das Layout und die Styles, `getCardSize`, `e2e/fixture.html`, der
HA-E2E-Layer und die Dev-HA-Konfiguration.

### Datenfluss und Zustand

`hass` (Property) → `shouldUpdate` vergleicht das Zustandsobjekt der eigenen Entität, `locale` und
`language` → `render` → `computeView(config, hass)` liest `state`, `unit_of_measurement`,
`friendly_name` und neu `device_class`. Die Karte speichert keinen Zustand zur Messgröße. Ein
Wechsel der `device_class` zur Laufzeit kommt in HA als neues Zustandsobjekt an und wird daher wie
ein Wertwechsel neu gerendert (AC-43). Andere Entitäten lösen weiterhin kein Rendering aus.

## Konsequenzen

- **Einfacher:** Feuchte kostet keinen neuen Zustand und keinen neuen Codepfad in der Lit-Klasse.
  Weitere Messgrößen mit gleicher Darstellung (z. B. `pressure`) bekommen eine Ansage, indem man eine
  Zeile in `MEASUREMENT_LABELS`, einen Eintrag im Editor-Filter und eine Spec-Ergänzung hinzufügt.
- **Später teuer:** Messgrößen-abhängige Darstellung (Icon, Grenzwerte, andere Nachkommastellen,
  Taupunkt, zwei Werte pro Karte). Dann sollte die Tabelle zu einem Typ `Measurement` mit eigenem
  Verhalten ausgebaut werden (dann eigener ADR). Ein späteres Umbenennen des Kartentyps ist ein
  Breaking Change (Major) und erfordert eine Migration der Dashboards.
- **Namensschuld:** Die Code-Bezeichner sagen „Temperatur“, das Produkt heißt „Raumklima-Karte“.
  Das ist bewusst so (4A) und wird in `CLAUDE.md` bzw. in den Doc-Kommentaren mit einem Satz
  vermerkt, damit niemand die Bezeichner für eine Einschränkung hält.
- **HACS:** Der Anzeigename ändert sich, Dateiname und Ressourcen-URL nicht. Bestehende
  Installationen aktualisieren ohne Eingriff. Wer in HACS nach „Raumtemperatur“ sucht, findet die
  Karte über die Beschreibung bzw. den Reponamen. Repo-Beschreibung und Topics auf GitHub (z. B.
  `humidity`) passt der Mensch beim Release von Hand an. Diese Angaben stehen nicht im Repo.
- **Spec-Pflege (Hinweis an das Hauptgespräch):** In der Spec beschreiben noch zwei Stellen den alten
  Stand: „Daten & Schnittstellen“ (nur `device_class: temperature`, `entity` = „Temperatursensor“)
  und die Annahme „Der Editor bietet nur Temperatursensoren an“. Das sollte bei der Freigabe
  nachgezogen werden. Die AC sind davon nicht betroffen.

### Risiken

| Risiko | Gegenmaßnahme |
|---|---|
| Feuchtesensor ohne `device_class` erscheint nicht im Editor und wird neutral angesagt | Spec-konform (AC-45). YAML funktioniert weiter. README nennt das in einem Satz. |
| Verwechslung der AC-Nummern mit der E2E-Spec (dort AC-17, AC-25, AC-26 und AC-28 mit anderer Bedeutung) | Neue und angepasste Tests im Titel als „AC-39“ … zitieren. In `e2e-ha/` wird nichts umbenannt. Commits nennen „Karten-AC-n“. |
| Die HA-E2E-Prüfung „Beispielkonfiguration ist ein Temperatursensor“ (E2E-AC-21) könnte brechen | Durch die Priorität Temperatur > Feuchte und eine Dev-Instanz ohne Feuchtesensor bleibt sie grün. Die Dev-Konfiguration bekommt deshalb **keinen** Feuchtesensor. |
| Der Editor-Filter mit Liste wirkt in HA anders als erwartet | Laut Doku unterstützt. Einmalige manuelle Sichtprüfung in der Dev-Instanz mit einem vorübergehend über die UI angelegten Template-Helfer (`device_class: humidity`). Der Helfer wird danach gelöscht und nicht eingecheckt. Ergebnis im Protokoll notieren. |
| Der HA-E2E-Lauf gegen eine echte Instanz ist seit der Auslagerung nicht mehr belegt (siehe Hinweis aus Inkrement 4 der E2E-Arbeit) | Vor dem Tag `v1.1.0` einmal `pnpm test:ha` gegen die Dev-Instanz laufen lassen und im Protokoll festhalten. |

## Teststrategie

| Ebene | Was | Datei |
|---|---|---|
| Unit | `computeView` für Feuchte: Titel, Wert und Einheit (AC-39), Rundung 66,25 / 50 / 100 (AC-40), Zustände und fehlende Entität (AC-41), ohne Einheit (AC-42), Label mit und ohne Einheit (AC-44), unverändertes Label für `temperature`, fehlende, fremde und nicht-String-`device_class` (AC-45), `pressure` neutral (AC-48) | `src/display.test.ts` |
| Unit | Fehlermeldung bei falscher Domäne: nennt die Entität, „kein Sensor“, `sensor.`, ohne „Temperatursensor“ (AC-47); Feuchtesensor-ID wird akzeptiert (AC-46); `findSensorByDeviceClass` | `src/config.test.ts` |
| Komponente (happy-dom) | `aria-label` am gerenderten `ha-card` für Feuchte (AC-44); Live-Update eines Feuchtesensors ohne Neuladen (AC-43); Beispielkonfiguration Temperatur und Feuchte → Temperatur, nur Feuchte → Feuchte, keiner → `sensor.temperatur` (AC-51); Registrierung mit Name „Raumklima-Karte“ und Beschreibung, die „Temperatur“ und „Luftfeuchtigkeit“ enthält (AC-49) | `src/room-temperature-card.test.ts` |
| Komponente | Selector-Objekt exakt nach 2A (AC-50) | `src/editor.test.ts` |
| Statisch (Vitest, Node) | `hacs.json` `name` = „Raumklima-Karte“; README enthält `custom:room-temperature-card`, `device_class`-neutrale Beschreibung und zwei YAML-Beispiele (eines mit Feuchtesensor) (AC-53) | neuer Test `src/release-metadata.test.ts` oder bestehender Ort für Repo-Prüfungen (Entscheidung beim test-engineer, keine neue Abhängigkeit) |
| E2E Fixture (Playwright) | unverändert; dient als Regression für AC-52 (Layout, Kontrast, Fokus) | `e2e/` |
| HA-E2E | unverändert, einmal vor dem Release ausführen (AC-52 gegen echte Instanz) | `e2e-ha/` |

**Anzupassende bestehende Tests (nur die ersetzten Kriterien, AC-52):**

- `src/config.test.ts`, AC-17: Die Erwartung `/Temperatursensor.*sensor\./` wird durch die Prüfungen
  aus AC-47 ersetzt. Die beiden anderen AC-17-Tests (eigene Meldung, Reihenfolge der Prüfungen)
  bleiben.
- `src/room-temperature-card.test.ts`, AC-25: Name („Raumtemperatur“ → „Raumklima-Karte“) und
  Beschreibung (exakter Text). Die übrigen AC-25-Tests bleiben.
- `src/room-temperature-card.test.ts`, AC-26: „falls back to the placeholder … without temperature
  sensors“ nutzt einen reinen Feuchtesensor. Der Test wird zu AC-51 („nur Feuchte → Feuchtesensor“)
  und bekommt einen eigenen Platzhalterfall mit einem Sensor fremder `device_class`. „ignores
  sensors that are not temperature sensors“ bleibt gültig (Priorität).
- `src/editor.test.ts`, AC-28: neue Selector-Erwartung (AC-50).
- `src/config.test.ts`, `findTemperatureEntity` (AC-26): **keine** Änderung.

**Bewusst nicht getestet:** die tatsächliche Filterwirkung des HA-Entity-Selectors und die Anzeige im
HACS-Katalog (beides HA-Verhalten, manuelle Sichtprüfung); Feuchte im Fixture-E2E und im HA-E2E
(die Darstellung ist identisch zum Temperaturfall, nur Texte unterscheiden sich, und die liegen
vollständig in Unit-Tests); Übersetzungen (Nicht-Ziel).

## Umsetzungsreihenfolge

1. **Inkrement 1, Anzeige und Bedienungshilfe** (AC-39 bis AC-45, AC-48): `MEASUREMENT_LABELS` und
   Label-Logik in `display.ts`, Unit- und Komponententests. Produktivcode etwa 10 bis 15 Zeilen, der
   Rest sind Tests. Keine bestehende Erwartung ändert sich.
2. **Inkrement 2, Konfiguration, Editor, Beispielkonfiguration** (AC-46, AC-47, AC-50, AC-51):
   Fehlermeldung, `findSensorByDeviceClass`, Priorität in `getStubConfig`, Editor-Filter. Angepasst
   werden die Tests zu AC-17, AC-26 (ein Test) und AC-28. Vier AC, aber alle klein und auf die
   Auswahl der Entität bezogen. Ein Aufteilen würde nur Durchläufe kosten.
3. **Inkrement 3, Kartenauswahl, Veröffentlichung, Release-Abnahme** (AC-49, AC-52, AC-53):
   `index.ts`, `hacs.json`, README, Version 1.1.0, Anpassung der AC-25-Tests, Metadaten-Test.
   Danach `pnpm check`, `pnpm test:e2e`, einmal `pnpm test:ha` gegen die Dev-Instanz und die
   manuelle Sichtprüfung des Editor-Filters (Protokoll). Letztes Inkrement der Spec, also Review mit
   `opus`.
4. **Release** (kein Code): Commit, Tag `v1.1.0`, der Release-Workflow prüft Tag und Version. GitHub
   Release mit Notizen („Neu: Luftfeuchtigkeit; Anzeigename jetzt Raumklima-Karte; Kartentyp
   unverändert, keine Konfigurationsänderung nötig“). Repo-Beschreibung und Topics von Hand anpassen.
   Minor-Version, weil die Änderung rückwärtskompatibel ist (AC-52).
