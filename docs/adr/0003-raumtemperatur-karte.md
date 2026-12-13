# ADR 0003: Architektur der Raumtemperatur-Karte

> **Pfadhinweis:** Aus der Software Factory übernommen. `cards/room-temperature/` entspricht hier
> dem Repo-Wurzelverzeichnis (Entscheidung: ADR 0005).

- **Status:** Akzeptiert
- **Datum:** 2026-12-12
- **Spec:** docs/specs/room-temperature-card.md

## Kontext

Die Raumtemperatur-Karte ist ein Pilotprojekt. Sie soll die Kette der Software Factory einmal
vollständig durchlaufen und ist dafür bewusst minimal gehalten: eine Entität (`sensor.*`), Raumname,
Temperatur mit genau einer Nachkommastelle nach HA-Locale, die Zustände „nicht verfügbar“ und
„ungültiger Wert“, die Tap-Aktionen `more-info`, `navigate`, `url` und `none`, ein visueller Editor
und ein Eintrag in der Kartenauswahl.

Randbedingungen:

- Stack nach ADR 0001: Lit, TypeScript strict, Vite-Einzelmodul, Vitest. Keine zusätzlichen
  Laufzeitabhängigkeiten.
- Designsprache nach ADR 0002: HA-Theme-Variablen, Prinzipien nach Apples HIG.
- Die Spec verlangt, dass alle Akzeptanzkriterien automatisiert getestet werden.
- Es wird nur neu gerendert, wenn sich die eigene Entität oder die Konfiguration ändert.
- Die Vorlage `templates/ha-card` hat zwei Lücken: Es fehlt ein visueller Editor, und `unknown` wird
  nicht wie `unavailable` behandelt. Die Lücken werden in dieser Karte geschlossen. Ob auch die
  Vorlage angepasst wird, entscheidet dieser ADR.

Es sind vier Teilfragen zu entscheiden: Tap-Aktion, Umgang mit den Lücken der Vorlage, Editor,
Zahlenformat. Dazu kommt, wie die nur im Browser messbaren Kriterien AC-24, AC-30 und AC-31 getestet
werden.

## Optionen

### 1. Tap-Aktion

**Option 1A: Event `hass-action` an HA übergeben.** Die Karte löst
`hass-action` aus (`bubbles`, `composed`, `detail: { config, action: "tap" }`), und HA führt die
Aktion selbst aus. Das gibt es seit HA 2023.7.
- **Vorteile:** Sehr wenig Code. Das Verhalten entspricht genau den eingebauten Karten
  (Bestätigung, Haptik, Fehlermeldung). Hold- und Double-Tap ließen sich später nachrüsten, ohne die
  Logik umzubauen.
- **Nachteile:** In Unit-Tests lässt sich nur prüfen, dass das Event ausgelöst wird, nicht seine
  Wirkung in HA. Das Event ist kaum dokumentiert (Entwickler-Blog 2023).
- **Aufwand:** S.
- **Risiken:** Vor HA 2023.7 passiert beim Antippen nichts.

**Option 1B: Aktionen selbst ausführen.** Die Karte löst `hass-more-info` aus, navigiert mit
`history.pushState` und `location-changed` und öffnet URLs mit `window.open`.
- **Vorteile:** Volle Kontrolle.
- **Nachteile:** Baut HA-Interna nach und braucht mehr Code und Tests.
- **Aufwand:** M.
- **Risiken:** Das Verhalten kann sich von HA entfernen.

**Option 1C: Bibliothek `custom-card-helpers`.**
- **Vorteile:** Wenig eigener Code.
- **Nachteile:** Neue Abhängigkeit, die kaum noch gepflegt wird.
- **Aufwand:** S.
- **Risiken:** Wartung und Bundlegröße.

### 2. Lücken der Vorlage

**Option 2A: Nur in der Karte schließen.** Für die Vorlage wird ein Issue angelegt und nach dem
Review der Karte mit eigener Mini-Spec nachgezogen.
- **Vorteile:** Kein Feature außerhalb der Spec. Das Muster wird erst erprobt, bevor es in den
  Generator wandert.
- **Nachteile:** `pnpm new:card` erzeugt bis zum Backport weiter Karten mit den Lücken.
- **Aufwand:** S.

**Option 2B: Karte und Vorlage zugleich korrigieren.**
- **Vorteile:** Die Vorlage ist sofort konsistent.
- **Nachteile:** Der Umfang geht über die Spec hinaus, und ein noch nicht reviewtes Muster landet im
  Generator.
- **Aufwand:** M.

**Option 2C: Gemeinsames Paket in `packages/`.**
- Verworfen. Es gibt nur einen Verbraucher, die Regel verlangt mindestens zwei.

### 3. Visueller Editor

**Option 3A: `static getConfigForm()`.** Die Karte liefert nur ein Schema mit deutschen Labels, HA
rendert das Formular selbst.
- **Vorteile:** Einfachste Lösung. Kein eigenes Element, keine Ladeprobleme mit `ha-form`. Das Schema
  besteht nur aus Daten und lässt sich direkt unit-testen.
- **Nachteile:** Weicht vom Wortlaut der CLAUDE.md-Regel ab („getConfigElement“). Der Wert `default`
  im Schema ist nur ein Platzhalter.
- **Aufwand:** S.
- **Risiken:** Die Selektor-Optionen sind nur lückenhaft dokumentiert.

**Option 3B: `getConfigElement()` mit eigenem Editor-Element um `<ha-form>`.**
- **Vorteile:** Hält die Regel wörtlich ein und lässt sich später erweitern.
- **Nachteile:** Eine Datei mehr. `ha-form` wird lazy geladen und kann beim ersten Öffnen noch nicht
  definiert sein.
- **Aufwand:** M.

**Option 3C: Editor komplett selbst bauen.**
- Verworfen. Der Aufwand ist L, und der Editor hinge von vielen internen HA-Elementen ab.

### 4. Zahlenformat

**Option 4A: Eigene reine Funktion mit `Intl.NumberFormat`.** Genau eine Nachkommastelle, die Locale
wird aus `hass.locale` abgeleitet.
- **Vorteile:** Erfüllt AC-1 und AC-4 bis AC-6. Keine Abhängigkeit, vollständig unit-testbar.
- **Nachteile:** Die Abbildung von `number_format` auf eine Locale muss die Karte selbst pflegen.
- **Aufwand:** S.

**Option 4B: `hass.formatEntityState()`.**
- Verworfen. Die Funktion nutzt die `display_precision` der Entität und verletzt damit AC-4. Außerdem
  liefert sie die Einheit im selben String, sodass sie sich nicht getrennt gestalten lässt.

**Option 4C: `toFixed(1)` mit Komma-Ersetzung.**
- Verworfen. Ignoriert die Locale des Nutzers.

### 5. Tests für AC-24, AC-30 und AC-31

**Option 5A: Playwright und axe-core im Kartenpaket.** Die gebaute Karte läuft auf einer statischen
Testseite ohne HA, mit Stub für `hass` und je einem hellen und dunklen Satz Theme-Variablen.
- **Vorteile:** Echte Messung von Kontrast, Überlauf und Fokusring.
- **Nachteile:** Neue Dev-Abhängigkeiten und ein erweiterter CI-Job.
- **Aufwand:** M.

**Option 5B: Ersatztests in happy-dom und manuelle Messung.**
- **Vorteile:** Billig.
- **Nachteile:** Verfehlt das Erfolgskriterium „alle AC automatisiert“.
- **Aufwand:** S.

**Option 5C: E2E gegen die Docker-HA in CI.**
- **Vorteile:** Deckt alles ab.
- **Nachteile:** Onboarding und Token-Handhabung in CI. Für einen Piloten unverhältnismäßig.
- **Aufwand:** L.

## Entscheidung

Gewählt werden 1A, 2A, 3A, 4A und 5A. 3A und 5A hat der Nutzer bestätigt.

- **Tap-Aktion (1A):** Die Karte löst `hass-action` aus.
  - Klick, Enter und Leertaste lösen die Aktion aus.
  - Ist die Aktion nicht `none`, trägt das interaktive Element `role="button"`, `tabindex="0"` und
    `aria-label="<Titel>, <Wert mit Einheit oder Zustandstext>"`.
  - Bei `none` gibt es weder Rolle noch tabindex noch Listener (AC-23).
  - Fehlt `tap_action`, wird beim Normalisieren der Konfiguration `{ action: "more-info" }`
    eingesetzt. Damit enthält `detail.config` immer `entity` und `tap_action`.
  - Geprüft wird nur der Aktionswert (AC-19). Ob `navigation_path` und `url_path` vorhanden sind,
    prüft HA.
- **Lücken der Vorlage (2A):** Die Karte behandelt `unknown` wie `unavailable` und bringt einen
  Editor mit. Für die Vorlage gibt es ein Issue und einen späteren Backport mit eigener Mini-Spec
  (siehe Folgeaufgaben).
- **Editor (3A):** `static getConfigForm()` liefert `{ schema, computeLabel }` mit deutschen Labels:
  - `entity`: `{ entity: { filter: { domain: "sensor", device_class: "temperature" } } }`, mit
    `required: true`. Begründung: `entity` ist laut Konfigurationstabelle der Spec Pflicht. Der Editor
    kennzeichnet das Feld nur als Pflichtfeld; die eigentliche Fehlermeldung kommt weiterhin aus der
    Konfigurationsprüfung (`validateConfig`, AC-15/16). Umgesetzt in `src/editor-schema.ts`, geprüft in
    `src/editor.test.ts` („marks the entity field as required“).
  - `name`: `{ text: {} }`
  - `tap_action`: `{ ui_action: { actions: ["more-info", "navigate", "url", "none"], default_action: "more-info" } }`

  `getStubConfig(hass)` wählt den ersten Sensor mit `device_class: temperature`. Gibt es keinen,
  nimmt es den Platzhalter `sensor.temperatur`.
- **Zahlenformat (4A):**
  - `resolveNumberLocale(hass)` bildet `hass.locale.number_format` ab:

    | `number_format` | Locale |
    |---|---|
    | `language` | `hass.locale.language` |
    | `system` | Browser-Locale |
    | `comma_decimal` | `en` |
    | `decimal_comma` | `de` |
    | `space_comma` | `fr` |
    | `none` | ohne Gruppierung |

    Fehlt `hass.locale`, gilt `hass.language`, sonst `"de"`.
  - `formatTemperature(value, locale)` nutzt `Intl.NumberFormat` mit genau einer Nachkommastelle und
    der Standardanzeige des Vorzeichens. `-0.04` ergibt also „-0,0“ (vom Nutzer bestätigt).
  - Ein Zustand gilt nur als Zahl, wenn er nach dem Trimmen nicht leer ist und `Number.isFinite`
    besteht. Sonst erscheint „ungültiger Wert“.
- **Browser-Tests (5A):** Playwright und `@axe-core/playwright` als Dev-Abhängigkeiten im
  Kartenpaket. Begründung: Kontrast, Überlauf und `:focus-visible` lassen sich in happy-dom nicht
  messen. Playwright ist laut ADR 0001 schon im Stack. axe-core ist der etablierte Standard für
  automatisierte a11y-Prüfungen und läuft nur in Tests, nicht in der Karte.

Begründung insgesamt: Jede gewählte Option ist die einfachste, die die Akzeptanzkriterien erfüllt. Die
Karte bekommt keine Laufzeitabhängigkeit, und wo HA ein Verhalten schon mitbringt (Aktionen,
Formular), nutzt die Karte es, statt es nachzubauen.

### Modulzuschnitt (`cards/room-temperature`, Element `room-temperature-card`)

| Datei | Verantwortung |
|---|---|
| `src/types.ts` | `Hass` (`states`, `locale?`, `language?`), `TapAction` als Union der vier Aktionen, `RoomTemperatureCardConfig` |
| `src/config.ts` | Reine Funktion `validateConfig(unknown)`: prüft, normalisiert und liefert die deutschen Meldungen für AC-15 bis AC-19. Zuerst wird die Entitäts-ID geprüft (Meldung aus AC-15/16), danach die Domäne (AC-17). Außerdem `findTemperatureEntity(hass)` |
| `src/display.ts` | Reine Funktion `computeView(config, hass)`, liefert `{ title, kind: "value" \| "unavailable" \| "invalid", value?, unit?, accessibleLabel }`. Enthält die Formatierung und die UI-Texte als Konstanten |
| `src/editor-schema.ts` | Schema und `computeLabel` für `getConfigForm` |
| `src/room-temperature-card.ts` | Lit-Element: `setConfig`, `shouldUpdate`, `render` (bildet nur das View-Modell ab), Tap-Handler, `getCardSize`, `getStubConfig`, `getConfigForm`, Styles |
| `src/index.ts` | Registrierung in `customElements` und `window.customCards` (Name, deutsche Beschreibung, `preview: true`) |

Nichts davon kommt nach `packages/`, weil es nur einen Verbraucher gibt.

### Datenfluss und Zustand

- HA setzt `hass` bei jeder Zustandsänderung irgendeiner Entität. `setConfig` ruft HA auf, auch bei
  jeder Änderung im Editor (AC-29).
- `shouldUpdate` lässt ein Neurendern nur zu, wenn sich die Konfiguration geändert hat, wenn
  `oldHass?.states[entity] !== hass.states[entity]` gilt oder wenn sich `hass.locale` oder
  `hass.language` geändert hat (`hass.language` ist der Fallback von `resolveNumberLocale`, siehe
  Zahlenformat).
  HA ersetzt ein State-Objekt nur bei einer Änderung, deshalb reicht der Vergleich der Referenz.
- Ohne `hass` oder ohne Entität liefert `computeView` den Zustand `unavailable` mit der Entitäts-ID
  als Titel. Das deckt AC-11 und AC-14 ab.
- Die Karte hat keinen eigenen Zustand außer der Konfiguration, kein Caching und keine
  Netzwerkzugriffe.

## Konsequenzen

**Was einfacher wird**

- Die Tap-Aktionen verhalten sich wie bei den eingebauten Karten.
- Der Editor besteht nur aus Daten.
- Die Logik steckt in reinen Funktionen und ist leicht zu testen.
- Hold- und Double-Tap, eine konfigurierbare Genauigkeit und weitere Sprachen lassen sich billig
  nachrüsten.

**Was schwerer wird**

- Die Wirkung der Aktionen und des Editors in HA lässt sich ohne echte HA nur bis zur Schnittstelle
  testen. Der Rest ist ein manueller Smoke-Test.
- Braucht der Editor eigene UI, muss die Karte auf `getConfigElement` umsteigen (Aufwand M).
- Mehrere Entitäten oder Messwerte würden View-Modell, Layout und a11y grundlegend ändern und sind
  teuer.
- Für HACS muss die Karte in ein eigenes Repo (ADR 0001).

**Risiken und was zu beobachten ist**

1. **`role="status"` innerhalb von `role="button"`:** Die Kinder eines Buttons gelten für
   Screenreader nur als Darstellung. Deshalb muss das `aria-label` den Zustandstext enthalten. Ob der
   Status angesagt wird (AC-13), wird bei interaktiver Karte manuell mit VoiceOver geprüft.
2. **Geprüfte Version von HA:** `getConfigForm` und die Selektor-Optionen `ui_action.actions` und
   `device_class` sind lückenhaft dokumentiert. Geprüft ist die Karte deshalb gegen die Version der
   Dev-Instanz, Home Assistant 2026.12.2: Dort hat der Mensch den Editor (AC-27 bis AC-29) und die
   Tap-Aktionen `more-info`, `navigate`, `url` und `none` manuell geprüft, beide funktionierten. Die
   README nennt 2026.12.2 als geprüfte Version. 2023.7 ist nur die dokumentierte Untergrenze für
   `hass-action`; ältere Versionen und alle Versionen zwischen 2023.7 und 2026.12.2 sind nicht
   geprüft.
   - **Aktion `url`:** `url_path` braucht ein Schema (`https://`). Ohne Schema (z. B.
     `www.example.org`) behandelt der Browser die Adresse als relativ zu HA und öffnet ein HA-Fenster.
     Das ist HA-Standardverhalten und im manuellen Test bestätigt; mit `https://` funktioniert die
     Aktion. Die Karte prüft das bewusst nicht, weil AC-19 nur den Aktionswert prüft. Eine Prüfung von
     `url_path` wäre ein neues Akzeptanzkriterium und bleibt außerhalb der Spec. Die README weist im
     Abschnitt „Tap-Aktion“ darauf hin.
3. **Locale in Tests:** Ohne explizit gesetztes `hass.locale` greift die Locale der Laufzeit. Die
   Fixtures setzen sie deshalb immer. `de` liefert einen Bindestrich als Minuszeichen, AC-5 lässt das
   zu.
4. **Kartenbreite 150 px:** Die Größe des Werts kommt aus `clamp()` mit `cqi`. Der Titel wird
   einzeilig mit Auslassungszeichen gekürzt, der volle Name bleibt im `aria-label`. Das prüft der
   Playwright-Test.
5. **Rückmeldung bei Hover und Druck:** Ohne das interne Element `ha-ripple`, stattdessen eine
   CSS-Zustandsschicht über `color-mix()` mit Theme-Variablen. Bei `prefers-reduced-motion` gibt es
   keinen Übergang.
6. **Dev-Instanz:** Sie hat bisher nur `input_number.demo_temperature`. Für das Erfolgskriterium und
   für AC-26 und AC-28 braucht sie einen Template-Sensor mit `device_class: temperature`.

**Folgeaufgaben**

- **Nutzer: Qualitätsregel in `CLAUDE.md` (erledigt in Commit c32ecbc):** Die Regel für HA-Karten
  wurde angepasst, und zwar strenger als ursprünglich vorgeschlagen. `CLAUDE.md` verlangt jetzt einen
  visuellen Editor über `getConfigForm` mit Schema und deutschen Labels; `getConfigElement` nur, wenn
  das Schema nicht ausreicht, mit Begründung im ADR. Der Architekt hat `CLAUDE.md` nicht geändert.
- **Issue: Backport in `templates/ha-card`** mit eigener Mini-Spec, nach dem Review dieser Karte. Der
  Backport umfasst:
  - `unknown` wie `unavailable` behandeln
  - `getConfigForm` ergänzen
  - Tests an eine Spec koppeln (die ACs der Vorlage gehören bisher zu keiner Spec)
  - Stub-Config ohne `input_number`
  - Spec-Pfad in der README korrigieren (`docs/specs/__NAME__.md` passt nicht zum Namensschema
    `<slug>-card.md`)
- **CI (erledigt in Inkrement 9):** Den E2E-Job, der bisher nur `apps/*` abdeckte, um die
  Playwright-Tests der Karten erweitern. Umgesetzt in `.github/workflows/ci.yml`: Chromium wird auch
  für `./cards/*` installiert, und zwar nur in Paketen, in denen Playwright vorhanden ist. Die lokale
  Anleitung steht in `README.md` und `cards/room-temperature/README.md`.
- **HA-E2E gegen die echte Instanz (erledigt in Inkrement 12 von ADR 0004):** Einrichtung und Betrieb
  (`pnpm test:ha`, Nutzer `e2e`, Token in `.env.local`) stehen in `cards/room-temperature/README.md`.
  Spec `docs/specs/room-temperature-card-ha-e2e.md`, Architektur in ADR 0004. Die Zeile „Manueller
  Smoke-Test“ der Teststrategie ist auf Tap-Wirkung, Editor und VoiceOver reduziert, und Punkt 8 und
  10 der Umsetzungsreihenfolge tragen das Ergebnis von AC-28.

## Teststrategie

| Ebene | Inhalt | ACs |
|---|---|---|
| Unit (Vitest) | `validateConfig`, `findTemperatureEntity` | AC-15 bis AC-19, AC-26 |
| Unit (Vitest) | `computeView`, `formatTemperature`, `resolveNumberLocale`, mit Locale-Varianten und „-0,0“ | AC-1 bis AC-7, AC-9 bis AC-12, AC-14 |
| Unit (Vitest) | Schema für `getConfigForm`: Felder, Entitätsfilter, erlaubte Aktionen | AC-27, AC-28 |
| Komponente (Vitest, happy-dom, eingehängtes Element) | Durchstich der Anzeige, Live-Update, `role="status"` mit Text, kein Fehler ohne `hass`, Eintrag in `customCards`, zweites `setConfig` ändert die Ausgabe | AC-1, AC-2, AC-8, AC-13, AC-14, AC-25, AC-29 |
| Komponente | `hass-action` mit richtigem `detail` bei Klick, Enter und Leertaste. Bei `none` kein Event, keine Rolle, kein tabindex. `aria-label` vorhanden | AC-20 bis AC-24 |
| Komponente | Eine Änderung an einer fremden Entität löst kein Rendern aus (Spy auf `render`, bewusst kleines Zugeständnis) | Performance-Anforderung |
| Browser (Playwright und axe) | Testseite mit gebauter Karte, Stub für `hass`, Theme hell und dunkel: Kontrast AA, kein Überlauf bei 150 und 600 px, sichtbarer Fokusring, Touch-Ziel ≥ 44 px | AC-24, AC-30, AC-31 |
| Manueller Smoke-Test in der Dev-HA (im Review-Protokoll) | Bleibt manuell: echte Wirkung der Tap-Aktion, Editor, VoiceOver. Der Rest ist automatisiert (ADR 0004). | AC-20 bis AC-22, AC-27, AC-13 |

**Browser-Tests (5A), umgesetzter Stand nach Inkrement 9:**

- **Ausführung:** Die Browser-Tests für AC-24, AC-30 und AC-31 laufen mit
  `pnpm --filter ./cards/room-temperature test:e2e`. Das Skript baut die Karte zuerst und startet dann
  Playwright gegen `dist/`. Die Testseite nutzt eine Fixture, die `ha-card` ersetzt und die Werte des
  HA-Default-Themes als Annahme setzt. Die Tests sind bewusst **nicht** Teil von `pnpm check`. Sie laufen
  im CI-E2E-Job, der dafür Chromium auch für `./cards/*` installiert (nur in Paketen mit Playwright).
  Die lokale Anleitung steht in `README.md` und `cards/room-temperature/README.md`. Die Folgeaufgabe
  „CI“ (siehe Folgeaufgaben) ist damit in Inkrement 9 erledigt.
- **Geltungsbereich:** Die Ergebnisse gelten für die Annahmen der Fixture. Die echte Darstellung in HA
  (Rahmen, Schatten, Fokusstil von HA) prüft der manuelle Smoke-Test in Schritt 10.
- **Fokusring:** Er ist ein Doppelring: außen 2 px `--primary-color` als Outline, innen
  `box-shadow: inset 0 0 0 4px var(--primary-text-color)`. Grund: `--primary-color` erreicht auf hellem
  Hintergrund allein keinen Kontrast von 3:1 (WCAG 1.4.11).

**Bewusst nicht getestet:** die Aktionsverarbeitung von HA, das Rendern von `ha-form`, die
Korrektheit von `Intl`, die HA-Themes selbst. Snapshot-Tests gibt es nicht.

## Umsetzungsreihenfolge

1. Gerüst mit `pnpm new:card room-temperature-card`. Die Tests der Vorlage werden durch spec-bezogene
   ersetzt, und die Dev-Instanz bekommt einen Template-Sensor mit `device_class: temperature`
   (AC-25: Registrierung).
2. Prüfung der Konfiguration, inklusive Standardwert für `tap_action` (AC-15 bis AC-19).
3. View-Modell und Zahlenformat (AC-1 bis AC-7, AC-12).
4. Nicht verfügbar, unbekannt, fehlende Entität, kein `hass`, Statusrolle (AC-9 bis AC-11, AC-13,
   AC-14).
5. Live-Update und selektives Rendern (AC-8, Performance-Anforderung).
6. Tap-Aktion über `hass-action` und Tastatur-a11y (AC-20 bis AC-24).
7. Stub-Config und Kartenauswahl (AC-25, AC-26).
8. Editor über `getConfigForm`, Prüfung in der Dev-Instanz (AC-27 bis AC-29). Dort zusätzlich
   prüfen, ob HA die Referenz von `hass.locale` stabil hält: eine fremde Entität ändern und
   beobachten, dass die Karte nicht neu rendert. Sonst unterläuft der Referenzvergleich die
   Performance-Anforderung.
   **Stand:** Die Prüfung der Editor-Funktionen (AC-27 bis AC-29) in der Dev-Instanz (Home Assistant
   2026.12.2) ist erfolgt, der Editor funktionierte. Die Stabilität der Referenz von `hass.locale` ist
   war damals noch nicht geprüft. Ergebnis zu AC-28 (keine Neurenderung bei fremden
   Entitätsänderungen): gegen die echte HA belegt, automatisiert in ADR 0004, Inkrement 9
   (`docs/specs/room-temperature-card-ha-e2e.md`, AC-28 und AC-29).
9. UI-Durchgang mit dem ui-designer (Typografie, Kürzung, Fokusring, Hover und Druck, reduzierte
   Bewegung) sowie der Playwright-Test mit axe (AC-24, AC-30, AC-31).
10. Manueller Smoke-Test in HA, danach `/spec-review`. Ergebnis zu AC-28: Die Stabilität der
    Referenz von `hass.locale` (siehe Punkt 8) ist gegen die echte HA belegt (ADR 0004, Inkrement 9).
    Manuell bleiben Tap-Wirkung, Editor und VoiceOver zu AC-13 (siehe Risiko 1).
