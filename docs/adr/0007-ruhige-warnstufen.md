# ADR 0007: Ruhige Warnstufen (Release v1.2.0)

- **Status:** Angenommen (2026-12-13)
- **Datum:** 2026-12-13
- **Spec:** docs/specs/room-temperature-card.md, Abschnitt „Ruhige Warnstufen (v1.2.0)“
  (Karten-AC-54 bis Karten-AC-77)

## Kontext

Die Karte soll einen Wert ruhig hervorheben, wenn er außerhalb selbst eingetragener Grenzen liegt.
Diese Produktentscheidungen hat der Mensch getroffen, sie stehen hier nicht zur Wahl:

- genau eine Stufe, beide Richtungen über die optionalen Zahlen `warn_above` und `warn_below`;
- ein sichtbares Wort „hoch“ bzw. „niedrig“ an der Zahl, in Größe und Farbe der Einheit;
- `--error-color` nur auf der Zahl, kein fester Farbwert, keine Flächen-, Rand- oder Icon-Hervorhebung;
- verglichen wird der angezeigte, auf eine Nachkommastelle gerundete Wert, und zwar echt größer bzw.
  echt kleiner;
- gilt für alle Sensoren mit Zahlenwert, unabhängig von `device_class`;
- keine Warnung bei „nicht verfügbar“, „ungültiger Wert“, fehlender Entität oder ohne HA-Daten;
- Editor-Felder immer sichtbar, leeres Feld bzw. `null` gilt als nicht gesetzt;
- neue Texte nur auf Deutsch, Minor-Release v1.2.0.

Randbedingungen: ADR 0001 (Lit, keine neue Laufzeitabhängigkeit), ADR 0003 (reine Funktionen in
`config.ts`/`display.ts`/`editor-schema.ts`, `shouldUpdate` rendert nur bei Änderung der eigenen
Entität, der Locale oder der Konfiguration), ADR 0004 (HA-E2E-Layer), ADR 0005 (HACS, Tag
`vX.Y.Z`), ADR 0006 (Messgröße zur Renderzeit in `computeView`, „Grenzwerte“ dort als „später
teuer“ genannt). Die Warnung hängt laut Spec **nicht** von der Messgröße ab. Deshalb braucht es
den in ADR 0006 skizzierten Typ `Measurement` noch nicht.

Ist-Stand im Code: `computeView` formatiert den Wert mit `Intl.NumberFormat` (eine Nachkommastelle)
und erzeugt `accessibleLabel`. Die Karte rendert `.value` als Textknoten plus `span.unit` (0,5 em,
`--secondary-text-color`). Die Schriftgröße der Zahl ist `clamp(1.75rem, 12cqi, 2.75rem)`,
Schriftstärke 600.

## Gemessene Kontrastwerte (AC-70)

**Quelle der Standardwerte:** HA-Frontend, Zweig `dev`, abgerufen am 2026-12-13
(`src/resources/theme/color/color.globals.ts`, `semantic.globals.ts`, `core.globals.ts`). Die
lokale Kopie unter `scratchpad/fe/src` gab es nicht, dort lag nur ein Web-Awesome-Paket. Die
Werte wurden deshalb direkt aus dem GitHub-Repo gelesen.

| Variable | Hell | Dunkel |
|---|---|---|
| `--error-color` | `#db4437` | `#db4437` (im Dunkel-Theme nicht überschrieben) |
| `--card-background-color` | `#ffffff` | `#1c1c1c` |
| `--secondary-text-color` | `var(--ha-color-text-secondary)` → `--ha-color-neutral-40` = `#5e5e5e` | `#9b9b9b` |

Berechnet nach der WCAG-2.x-Formel (relative Leuchtdichte, sRGB-Linearisierung). Ein
Reproduktionsskript liegt außerhalb des Repos im Scratchpad (`contrast/contrast.mjs`). Ausführen
konnte ich es in dieser Sitzung nicht, weil keine Shell zur Verfügung stand. Ich habe die Werte
deshalb von Hand mit derselben Formel gerechnet. Der Playwright-Test aus Inkrement 4 bestätigt sie
maschinell.

Alle Werte in dieser Tabelle sind **handgerechnet**. Die Verifikation im Browser (axe und
Fixture) folgt in Inkrement 4.

| Paar | Hell | Dunkel | Schwelle | Ergebnis |
|---|---|---|---|---|
| Zahl `--error-color` auf Kartenhintergrund | **4,29 : 1** | **3,97 : 1** | 3 : 1 (große Schrift) | bestanden |
| Wort in `--secondary-text-color` (HA aktuell, `#5e5e5e` bzw. `#9b9b9b`) | **6,48 : 1** | **6,13 : 1** | 4,5 : 1 | bestanden |
| Wort mit dem Fixture-Wert `#727272` (älterer HA-Standard) | 4,81 : 1 | – | 4,5 : 1 | bestanden |

**Große Schrift:** Die Zahl ist mindestens 1,75 rem = 28 px groß. Nach WCAG gilt Text ab 24 px
unabhängig von der Schriftstärke als groß. Die Annahme der Spec (Schriftstärke 600) ist also nicht
einmal nötig. Das gilt nur, solange das Minimum von `clamp()` bei mindestens 1,5 rem bleibt. Im
Dunkel-Theme liegt `--error-color` mit 3,97 unter 4,5. Die Farbe trägt deshalb **nur** für die
große Zahl, niemals für normal großen Text.

**Nebenbefund (kein AC):** Auf der kurzzeitigen Druck-Überlagerung (`:active`, 12 %
`--primary-text-color`) sinkt der Kontrast im Dunkel-Theme auf etwa 2,92 : 1. Beim Überfahren mit
der Maus (6 %) sind es 3,44 : 1, im Hell-Theme 3,80 bzw. 3,34 : 1. Der Druckzustand dauert nur einen
Augenblick, AC-70 misst gegen den Kartenhintergrund. Ich halte es für vertretbar und nehme es nicht
in die Tests auf.

**Ergebnis:** `--error-color` besteht in beiden Standardthemes. Die Farbentscheidung muss **nicht**
zurück zum Menschen.

## Optionen

### 1. Wo lebt die Warnlogik?

**Option 1A: reine Funktion in `display.ts`, Ergebnis im `CardView`.** `computeView` ergänzt für
`kind: "value"` das Feld `warning?: "high" | "low"` und hängt im `accessibleLabel` „, hoch“ bzw.
„, niedrig“ an. Die Karte liest nur `view.warning`.
- Vorteile: Die gesamte Fachlogik (Rundung, Grenzen, Sonderzustände, Bezeichnung) ist in einer
  bereits vollständig unit-getesteten reinen Funktion. Sonderzustände (AC-63) fallen automatisch
  heraus, weil sie vor der Zahl zurückkehren. Die Aktualisierung (AC-64) kommt ohne Zusatzaufwand
  über den bestehenden `shouldUpdate`, denn die Warnung hängt nur von der eigenen Entität und der
  Konfiguration ab.
- Nachteile: `CardView` wächst um ein Feld.
- Aufwand: S (etwa 15 bis 20 Zeilen Produktivcode).
- Risiken: gering. Einzige Falle ist die Rundung (siehe unten).

**Option 1B: Logik in der Lit-Klasse (`render`).** Die Karte vergleicht selbst und setzt Klasse und
Label.
- Vorteile: `display.ts` bleibt unverändert.
- Nachteile: Die Rundungslogik wird außerhalb von `computeView` verdoppelt, und die Bezeichnung
  wird an zwei Stellen zusammengesetzt. Die Logik ist nur über Komponententests (happy-dom)
  prüfbar. Das widerspricht ADR 0003.
- Aufwand: S bis M. Risiken: Abweichung zwischen angezeigtem und verglichenem Wert, schwerer
  testbar.

**Option 1C: eigenes Modul `warning.ts`.** Fachlich sauber, aber bei einer Funktion mit zwei
Vergleichen ein Modul „auf Vorrat“. Verworfen. Wird später eine Messgrößen-Logik nötig (ADR 0006),
kann man es herauslösen.

**Rundungsfalle (für 1A verbindlich):** Der Vergleichswert muss mit **demselben** Verfahren
gerundet werden wie die Anzeige. `Math.round(x * 10) / 10` ist dafür **nicht** geeignet.
Beispiele bei `warn_above: 60`: Der Zustand `60.04` wird von `Intl.NumberFormat` als „60,0“
angezeigt, also keine Warnung. Der Zustand `60.05` wird als „60,1“ angezeigt (Rundung halb von
null weg), also Warnung. Bei positiven Werten stimmt `Math.round` hier noch überein, bei negativen
Halbwerten weichen beide Verfahren aber voneinander ab (`Intl` rundet von null weg, `Math.round`
rundet Richtung +∞): `-0.05` wird als „-0,1“ angezeigt, `Math.round(-0.5) / 10` ergibt dagegen
`-0`. Bei `warn_below: 0` würde die Karte also trotz angezeigtem „-0,1“ nicht warnen, das verletzt
AC-61. Festlegung:
Der Vergleichswert entsteht aus derselben Rundung mit einem festen, gebietsschemaunabhängigen
Format ohne Tausendertrennzeichen (z. B. `Intl.NumberFormat("en", { minimumFractionDigits: 1,
maximumFractionDigits: 1, useGrouping: false })`) und wird danach mit `Number()` zurückgelesen. Der
angezeigte Text wird **nicht** zurückgeparst, denn er ist von der Locale abhängig (Komma, Leerzeichen
als Tausendertrennzeichen). „-0,0“ ergibt `-0`. Damit gilt `-0 < 0` als falsch, also gibt es keine
Warnung bei `warn_below: 0`, was zu „angezeigt gleich Grenze“ passt.

### 2. Konfigurationsprüfung

**Option 2A: eine Hilfsfunktion `validateThreshold(key, value)` in `config.ts`.** Fehlt der Wert,
ist er `null` oder genau `""`, liefert sie `undefined`. Ist er `typeof number` und
`Number.isFinite`, liefert sie die Zahl. Alles andere wirft „'warn_above' muss eine Zahl sein,
z. B. warn_above: 60“. Das betrifft Text wie `"60"` oder `"hoch"`, Wahrheitswerte, Listen,
`.inf`/`.nan` und auch einen Text nur aus Leerzeichen. Anschließend prüft `validateConfig`: Sind beide
gesetzt und gilt `below >= above`, wirft sie „'warn_below' muss kleiner als 'warn_above' sein“. Die
Prüfungen laufen nach `entity`, `name` und `tap_action`, damit die bestehende Prüfreihenfolge
(AC-17) erhalten bleibt.
**Option 2B: Umwandeln statt Ablehnen** (`Number("60")`). Das widerspricht der Annahme der Spec
(`"60"` wird abgelehnt) und verdeckt Tippfehler. Verworfen.

### 3. Darstellung im Markup

Gefärbt wird ohne zusätzliches Element: Im Warnzustand bekommt `div.value` die Klasse `warning`
(`color: var(--error-color, var(--primary-text-color))`). Die Einheit hat schon heute eine eigene
Farbe (`--secondary-text-color`), das neue Wort ebenso. Deshalb erscheint nur der Textknoten der
Zahl in der Fehlerfarbe (AC-69). Der Fallback ist eine Themevariable, kein Hex-Wert. Fehlt
`--error-color` in einem eigenen Theme, bleibt die Zahl normal gefärbt, und das Wort trägt die
Warnung allein. Das Wort ist ein `span` mit denselben Typografieregeln wie `.unit` (0,5 em, 400,
sekundär, 4 px Abstand). Es steht als sichtbarer Text im DOM, ohne `aria-hidden` und ohne
`role="status"` oder `aria-live` (AC-67, AC-68). Vor dem Wort muss im Text ein Leerzeichen bzw. eine
Umbruchmöglichkeit stehen, damit Screenreader nicht „%hoch“ lesen und ein Umbruch möglich ist.

Zur Platzierung des Worts gibt es drei Varianten:

**Option 3A: in derselben Zeile hinter der Einheit, bei Platzmangel Umbruch in eine zweite
Zeile.** „72,0 % hoch“.
- Vorteile: Einfachstes Markup. Die Einheit bleibt exakt dort, wo sie in v1.1.0 steht, es gibt
  keinen Sprung beim Wechsel. Solange das Wort in die Zeile passt, entsteht keine Höhenänderung,
  denn es hat dieselbe Inline-Box wie die Einheit.
- Nachteile: Passt die Zeile nicht, bricht das Wort um. In fester Höhe (Abschnittsansicht, 120 px)
  passt das: Titel etwa 20 px plus zwei Wertzeilen etwa 62 px ergeben weniger als 88 px Innenhöhe.
  In einem Elternelement **ohne** feste Höhe wächst die Karte dann um etwa eine Wertzeile.
- Aufwand: S.
- Risiken: siehe Schätzung unten.

**Option 3B: Einheit und Wort übereinander rechts neben der Zahl** (zweizeiliger Block aus 2 × 0,5 em
bei Zeilenhöhe 1,1, also so hoch wie die Zahlzeile).
- Vorteile: Die Höhe ist konstruktiv gleich, und es braucht weniger Breite als 3A, nämlich das
  Maximum statt der Summe aus Einheit und Wort.
- Nachteile: Die Einheit springt beim Wechsel in den Warnzustand nach oben. Es entsteht ein
  eigenes Layout nur für den Warnzustand mit mehr CSS. Bei den längsten Werten passt auch 3B bei
  150 px nicht sicher (siehe unten). Dann braucht 3B denselben Umbruch wie 3A.
- Aufwand: M. Risiken: Sprung der Einheit, und das Pixelverhalten ist von der Schrift abhängig.

**Option 3C: Wort immer in einer eigenen Zeile unter der Zahl, oder diese Zeile reservieren, sobald
ein Grenzwert konfiguriert ist.** Die eigene Zeile verletzt AC-72 bei jeder Breite. Die reservierte
Zeile verletzt AC-62, denn eine konfigurierte Karte im Normalzustand sähe dann anders aus als in
v1.1.0. Verworfen, außer der Mensch lockert eines dieser Kriterien.

**Breitenschätzung bei 150 px (Innenbreite 118 px, Zahl 28 px, Wort 14 px).** Gerechnet mit
typischen Glyphbreiten, nicht gemessen. Die Messung erfolgt in Inkrement 4.

| Inhalt | SF (macOS/iOS) | DejaVu Sans (Linux-CI) | 3A passt? | 3B passt? |
|---|---|---|---|---|
| „-123,4 °C“ (heutiger AC-31-Test, Referenz) | ca. 100 px | ca. 118 px | – | – |
| „72,0 % hoch“ | ca. 107 px | ca. 122 px | SF ja, CI knapp nein | ja |
| „100,0 % hoch“ | ca. 125 px | ca. 140 px | nein | SF ja, CI nein |
| „-23,5 °C niedrig“ | ca. 136 px | ca. 151 px | nein | SF knapp, CI nein |

Die Kalibrierung stützt sich darauf, dass der bestehende Test „-123,4 °C passt bei 150 px“ in der
CI grün ist. Folge: Keine Platzierung „an der Zahl“ in Einheitengröße erfüllt **zugleich** AC-71
(die Beispiele „-23,5 °C niedrig“ und „100,0 % hoch“ bei 150 px) und AC-72 (gleiche Höhe ohne feste
Höhe) für jede Schrift. Mit 3A wird die Zeile ab einer Kartenbreite von etwa 185 px (CI-Schrift)
bzw. 170 px (SF) für alle Beispielwerte einzeilig. Ab dort sind beide Kriterien erfüllt.

## Entscheidung des Menschen zum Layout-Konflikt (2026-12-13)

**Frage:** Bei schmalen Karten (etwa unter 185 px) mit langem Wert passen Zahl, Einheit und Wort in
Einheitengröße nicht in eine Zeile. Welches Kriterium darf in diesem Grenzfall nachgeben?

**Gewählt: Option 1 (AC-72 gelockert).** Bei schmalen Karten (unter ca. 185 px) bricht das Wort in
eine zweite Zeile um. Die genaue Breite wird in Inkrement 4 gemessen. Nur bei automatischer Höhe
(Masonry) wird die Karte dann höher. In der Abschnittsansicht mit fester Höhe bleibt die Höhe
unverändert, und AC-71 ist dort vollständig erfüllt. Die Optionen 2 bis 4 sind verworfen, die
Gründe stehen jeweils dabei. Die Spec (AC-72) ist entsprechend nachzuziehen.

1. **(gewählt) AC-72 eng lockern:** In einem Elternelement **ohne** feste Höhe und nur, wenn
   die Zeile nicht passt, bricht das Wort in eine zweite Zeile um, und die Karte wird höher. In fester
   Höhe (Abschnittsansicht) bleibt die Höhe gleich, und AC-71 ist vollständig erfüllt. Das passt zu
   Option 3A. In der Praxis betrifft es kaum Fälle: Die Abschnittsansicht hat feste Höhen, und
   Masonry-Spalten sind meist deutlich breiter als 185 px. Ausnahme sind schmale
   `horizontal-stack`-Anordnungen.
2. **(verworfen) AC-71 lockern:** Die Beispiele mit langem Wert gelten erst ab etwa 185 px.
   Darunter ist ein Umbruch erlaubt, die Höhe bleibt aber unbedingt gleich. Das geht technisch nur
   über reservierten Platz (3C), also mit AC-62-Folgen.
3. **(verworfen) AC-62 lockern:** Sobald ein Grenzwert gesetzt ist, reserviert die Karte immer eine Zeile für das
   Wort. Die Höhe ist dann in jedem Fall stabil, aber Karten mit Grenzwert sind höher als solche ohne.
   v1.1.0-Dashboards ohne Grenzwert bleiben identisch (AC-54, AC-76).
4. **(verworfen) AC-69 lockern:** Das Wort wird kleiner als die Einheit gesetzt. Das reicht nach
   der Schätzung allein nicht aus (bei 13 px etwa 127 px in der CI).

## Entscheidung

Gewählt: **1A, 2A, 3A** mit dem Umbruch nach der Entscheidung des Menschen (Option 1, AC-72
gelockert), dazu die folgenden Festlegungen.

Begründung: Jede gewählte Option ist die einfachste, die die Kriterien erfüllt. Die Fachlogik bleibt
in reinen, schnell testbaren Funktionen (ADR 0003), es gibt keine neue Abhängigkeit, keinen neuen
Zustand in der Lit-Klasse und kein neues Modul. 3A lässt das Markup des Normalzustands
unverändert (AC-54, AC-76) und verschiebt nichts beim Wechsel.

### Festlegungen im Einzelnen

| Datei | Änderung | AC |
|---|---|---|
| `src/types.ts` | `RoomTemperatureCardConfig` um `warn_above?: number` und `warn_below?: number` ergänzen. | 55 |
| `src/config.ts` | `validateThreshold` nach 2A, Prüfung `below < above`, normalisierte Config mit `warn_above`/`warn_below` (fehlt, wenn nicht gesetzt). Meldungen: „'warn_above' muss eine Zahl sein, z. B. warn_above: 60“ (entsprechend für `warn_below`, z. B. `warn_below: 18`), „'warn_below' muss kleiner als 'warn_above' sein“. | 54–58 |
| `src/display.ts` | `CardView.warning?: "high" \| "low"`; Konstante `WARNING_TEXT = { high: "hoch", low: "niedrig" }`. Vergleichswert nach der Rundungsfestlegung oben. `accessibleLabel` für `kind: "value"` wird um „, hoch“/„, niedrig“ ergänzt („Wohnzimmer, Luftfeuchtigkeit 72,0 %, hoch“, „Wohnzimmer, 72,0, hoch“). Sonderzustände bleiben unverändert. | 59–63, 65, 66 |
| `src/room-temperature-card.ts` | In `renderBody` bei `view.warning` die Klasse `warning` an `.value` und das Wort als `span` nach der Einheit (bzw. direkt nach der Zahl ohne Einheit, AC-65). Styles: `.value.warning` mit `var(--error-color, var(--primary-text-color))`. `transition: color 150ms ease-out` an `.value`; die bestehende `prefers-reduced-motion`-Regel schaltet sie ab. Das Wort erscheint ohne Animation. `shouldUpdate`, `getGridOptions`, `getCardSize`, Fokusring und `role="status"` der Sonderzustände bleiben unverändert. | 59, 60, 64, 67–69, 73 |
| `src/editor-schema.ts` | Zwei Felder nach `tap_action`: `{ name: "warn_above", selector: { number: { mode: "box", step: "any" } } }` und entsprechend `warn_below`. Ohne `min`/`max`, damit negative Werte möglich sind, und ohne `required`. In `LABELS`: „Warnung oberhalb“, „Warnung unterhalb“ (Annahme der Spec, Wortlaut noch zu bestätigen). Kein `grid`-Container, kein bedingtes Ein- oder Ausblenden. Die Vorschau aktualisiert sich über den bestehenden `setConfig`-Weg (AC-75). | 74, 75 |
| `e2e/fixture.html` | `--error-color: #db4437` in Hell und Dunkel ergänzen und im Kommentar auf die geprüfte Quelle verweisen. Die übrigen Fixture-Werte bleiben, damit es keine Regression gibt. | 70 |
| `README.md` | Zwei Tabellenzeilen und ein Abschnitt „Warnstufen“ nach AC-77, YAML-Beispiel Feuchte mit `warn_above: 60`, Hinweis °F und Kontrast nur für Standardthemes. | 77 |
| `package.json` | `version: "1.2.0"`. | 76 |

### Datenfluss und Zustand

`setConfig` → `validateConfig` normalisiert die Grenzwerte → `_config` (Lit-Zustand). `hass`
(Property) → `shouldUpdate` vergleicht wie bisher das Zustandsobjekt der eigenen Entität, `locale`
und `language` → `render` → `computeView(config, hass)` liefert `warning` und `accessibleLabel`.
Die Karte speichert keinen Warnzustand. Eine Zustandsänderung in HA (AC-64) erzeugt ein neues
Zustandsobjekt und damit ein Rendering. Eine Änderung der Grenzwerte im Editor ruft `setConfig` auf
(AC-75). Andere Entitäten lösen weiterhin kein Rendering aus. Die Grenzwerte landen über
`this._config` auch in `detail.config` des `hass-action`-Events. Das ist harmlos, HA ignoriert
unbekannte Schlüssel.

### Bedienungshilfe

- Mit Tap-Aktion: `aria-label` an `ha-card` (role `button`) aus `view.accessibleLabel`. Kinder
  eines Buttons sind präsentational, das Wort wird also über das Label angesagt (AC-66).
- Mit `tap_action: none`: Es gibt kein Label. Der Screenreader liest den sichtbaren Text (Titel,
  Zahl, Einheit, Wort). Das Wort ist deshalb echter Text, nicht `aria-hidden` und nicht
  `::after`-Inhalt (AC-67).
- Es gibt keine Live-Region für den Wechsel (AC-68). Das bestehende `role="status"` bleibt auf
  „nicht verfügbar“ und „ungültiger Wert“ beschränkt.

## Konsequenzen

- **Einfacher:** Die Warnung ist ein einziges abgeleitetes Feld. Weitere Texte oder Stufen ließen
  sich in `computeView` ergänzen, ohne die Lit-Klasse umzubauen.
- **Später teuer:**
  - Mehrsprachigkeit: `WARNING_TEXT`, die Editor-Labels und die Fehlermeldungen kommen zur
    Liste der zu übersetzenden Texte hinzu.
  - Zweite Stufe oder je Richtung eigene Farben: `warning` wird dann zu einem Objekt mit Stufe und
    Richtung.
  - Hysterese: Dafür bräuchte die Karte erstmals einen eigenen Zustand über mehrere Renderings, also
    einen eigenen ADR.
  - Komfortvoreinstellungen je Messgröße: dafür den `Measurement`-Typ aus ADR 0006 einführen.
- **Zu beobachten:** Die Fehlerfarbe besteht im Dunkel-Theme nur als große Schrift (3,97 : 1). Wird
  das Minimum von `clamp()` je unter 1,5 rem gesenkt, kippt AC-70. Ändert HA `--error-color` oder
  den Kartenhintergrund (das Frontend stellt gerade auf `--ha-color-*`-Tokens um), sichert nur der
  Fixture-Test mit fest eingetragenen Werten ab. Der HA-E2E-Lauf vor dem Release ist deshalb Pflicht.
- **Bestehende Tests (Hinweis an das Hauptgespräch, Spec-Korrektur nötig):** AC-76 verlangt, dass
  die Tests zu AC-1 bis AC-53 ohne Anpassung grün bleiben. Der Test
  `src/editor.test.ts` „AC-27: offers exactly the fields entity, name and tap_action in this order“
  prüft die Feldliste exakt und **muss** durch AC-74 ersetzt werden, analog zu ADR 0006 bei AC-28.
  Ohne Änderung der Feldliste lässt sich AC-74 nicht erfüllen. Das ist ein Widerspruch in der Spec,
  keine Produktfrage. Vorschlag: In AC-76 die Ausnahme „Feldliste AC-27 wird durch AC-74 ersetzt“
  nennen. Alle anderen geprüften Tests (`toEqual` auf Teilobjekte, `aria-label`, Grid-Optionen,
  Kontrast) bleiben gültig, weil der Normalzustand unverändert ist.

### Risiken

| Risiko | Gegenmaßnahme |
|---|---|
| Vergleich und Anzeige runden unterschiedlich (`60.05`) | Rundungsfestlegung oben, Unit-Tests mit `60.05`, `-17.95`, `-0.04` bei `warn_below: 0`, `60.04`, `60.06` |
| Platzierung bei 150 px und langen Werten (AC-71 und AC-72 gleichzeitig) | entschieden: Option 1 (Umbruch, nur Masonry wird höher). Umbruchbreite wird in Inkrement 4 mit der CI-Schrift gemessen |
| Kontrast in eigenen Themes oder nach HA-Theme-Umbau | README-Hinweis (AC-77), Fixture-Test, HA-E2E-Lauf vor dem Tag |
| `ha-selector-number` liefert beim Leeren `undefined`, `""` oder entfernt den Schlüssel | Alle drei gelten als nicht gesetzt (2A). Einmalige Sichtprüfung im echten Editor, Ergebnis im Protokoll |
| Werte pendeln um die Grenze und die Farbe flackert | spec-konform (keine Hysterese). Kurze Farbüberblendung, keine Ansage |
| HA-E2E gegen eine echte Instanz seit der Auslagerung unbelegt (Hinweis aus Inkrement 4 der E2E-Arbeit) | vor `v1.2.0` einmal `pnpm test:ha` laufen lassen und protokollieren |

## Teststrategie

| Ebene | Was | Datei |
|---|---|---|
| Unit | `validateConfig`: Zahlen positiv, negativ und mit Nachkommastellen, jeder Grenzwert einzeln (AC-55); `"60"`, `"hoch"`, `true`, `[]`, `Infinity`, `NaN`, `"  "` werden mit Schlüsselnamen und „Zahl“ abgelehnt (AC-56); `60/60` und `25/20` werden mit beiden Schlüsseln abgelehnt (AC-57); fehlend, `null` und `""` gelten als nicht gesetzt (AC-58); v1.1.0-Config unverändert (AC-54) | `src/config.test.ts` |
| Unit | `computeView`: `warning` und Label für AC-59 bis AC-62 inklusive aller Grenzwerte aus AC-61 und der Rundungsfälle aus der Risikotabelle, Sonderzustände ohne `warning` (AC-63), Sensor ohne `device_class` bzw. mit `pressure`, ohne Einheit (AC-65), Labels nach AC-66, ohne Grenzwerte unverändert (AC-54) | `src/display.test.ts` |
| Komponente (happy-dom) | Wort sichtbar im DOM, nicht `aria-hidden`, kein `role="status"`/`aria-live` im Warnzustand (AC-59, AC-60, AC-67, AC-68); Klasse bzw. Farbe nur an `.value`, Einheit und Wort mit sekundärer Farbe (AC-69, soweit happy-dom das zeigt); Live-Wechsel 55 → 65 → 55 ohne Neuladen (AC-64); `aria-label` bei Tap-Aktion (AC-66); Wort direkt an der Zahl ohne Einheit (AC-65) | `src/room-temperature-card.test.ts` |
| Komponente | Felder `warn_above`/`warn_below` mit `number`-Selector ohne `min`, mit `step: "any"`, deutsche Labels, nicht `required` (AC-74); Vorschau: Grenzwert eintragen → Warnung, Feld leeren → keine Warnung, kein Fehler (AC-75) | `src/editor.test.ts` |
| E2E Fixture (Playwright, Chromium) | axe `color-contrast` und berechneter Kontrast für Zahl (≥ 3) und Wort (≥ 4,5) in Hell und Dunkel (AC-70); Farbe der Zahl folgt einer geänderten `--error-color`, kein fester Wert (AC-69); 150 × 120 px mit „-23,5 °C niedrig“ und „100,0 % hoch“ ohne Überlauf (AC-71); Höhe mit und ohne Warnung gleich ±1 px in fester Höhe und in automatischer Höhe oberhalb der gemessenen Umbruchbreite; darunter bricht das Wort in automatischer Höhe in eine zweite Zeile um (AC-72, gelockert nach Option 1); `transition-duration` ≤ 200 ms bzw. aus bei `reducedMotion: "reduce"` (AC-73) | `e2e/room-temperature-card.spec.ts`, `e2e/grid-size.spec.ts` |
| Statisch (Vitest) | README nennt `warn_above`, `warn_below`, °F, „gerundet“, Kontrasthinweis, YAML mit `warn_above: 60`; `package.json` 1.2.0 (AC-76, AC-77) | bestehender Metadaten-Test (aus ADR 0006) |
| HA-E2E | **unverändert**, einmal vor dem Release ausführen (Regressionsschutz AC-76 gegen eine echte Instanz) | `e2e-ha/` |

**Bewusst nicht getestet:** Kontrast auf der Druck- bzw. Hover-Überlagerung (Nebenbefund),
eigene Themes (laut Spec nicht zugesichert), die tatsächliche Darstellung des `number`-Selectors in
HA (manuelle Sichtprüfung), die Warnung im HA-E2E-Layer (die Spec lässt diesen Layer unverändert,
die Logik ist in Unit-Tests vollständig abgedeckt), Übersetzungen (Nicht-Ziel), pixelgenaue
Screenshots (Qualitätsregel: keine Snapshots als Ersatz für Assertions).

## Umsetzungsreihenfolge

1. **Inkrement 1, Konfiguration** (AC-55 bis AC-58, Konfig-Teil von AC-54): `types.ts`,
   `validateThreshold`, Prüfung `below < above`. Produktivcode etwa 30 Zeilen, Rest sind Tests.
2. **Inkrement 2, Warnlogik und Bezeichnung in `computeView`** (AC-59 bis AC-63, AC-65, AC-66,
   Label-Teil von AC-54): `warning`, Rundungsfestlegung, `accessibleLabel`. Produktivcode etwa 20
   Zeilen. Reine Unit-Tests.
3. **Inkrement 3, Darstellung in der Karte** (AC-64, AC-67, AC-68, AC-69, AC-73, DOM-Teil von
   AC-59, AC-60 und AC-65): `renderBody`, Styles, Komponententests. Dazu Sichtprüfung durch den
   `ui-designer` (Platzierung 3A, Abstände, Hell und Dunkel).
4. **Inkrement 4, Browser-Layout und Kontrast** (AC-70, AC-71, AC-72): Fixture um
   `--error-color` ergänzen, Playwright-Tests. Das Inkrement **misst die Kartenbreite, ab der das
   Wort umbricht** (CI-Schrift, Schätzung ca. 185 px), und hält sie im Test bzw. im ADR fest. Es
   **verifiziert außerdem die handgerechneten Kontrastwerte im Browser** (axe und Fixture). Fällt eine
   Messung schlechter aus, als Option 1 erlaubt, geht die Frage zurück an den Menschen.
5. **Inkrement 5, Editor, README, Version und Release-Abnahme** (AC-74 bis AC-77, Gesamtabnahme
   AC-54): Editor-Felder und -Labels. Der Test „AC-27: offers exactly the fields entity, name and
   tap_action in this order“ in `src/editor.test.ts` wird angepasst und mit einem Kommentar
   begründet: AC-74 ergänzt die Feldliste, und AC-76 nennt diese Ausnahme. Außerdem README, `package.json`
   1.2.0, Metadaten-Test. Danach `pnpm check`, `pnpm test:e2e`, einmal `pnpm test:ha` gegen die
   Dev-Instanz und eine manuelle Sichtprüfung des Editors (Feld leeren → Vorschau). Letztes
   Inkrement der Spec, also **Review mit `opus`**.
6. **Release** (kein Code): Commit, Tag `v1.2.0` (der Release-Workflow prüft Tag und Version),
   GitHub-Release-Notizen („Neu: optionale Warnstufen `warn_above`/`warn_below`; keine
   Konfigurationsänderung nötig“). Minor-Version, weil die Änderung rückwärtskompatibel ist (AC-76).
