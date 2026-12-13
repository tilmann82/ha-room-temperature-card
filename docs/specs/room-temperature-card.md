# Spec: Raumtemperatur-Karte

> **Pfadhinweis:** Aus der Software Factory übernommen. `cards/room-temperature/` entspricht hier
> dem Repo-Wurzelverzeichnis (Entscheidung: ADR 0005).

- **Status:** Freigegeben
- **Art:** HA-Karte
- **Datum:** 2026-12-12
- **Nachtrag:** 2026-12-13, Größe in der Abschnittsansicht (AC-32 bis AC-38)
- **Nachtrag:** 2026-12-13, Luftfeuchtigkeit für v1.1.0 (AC-39 bis AC-53), Status: freigegeben 2026-12-13

## Problem

Pilotprojekt: Die Karte dient vor allem dazu, die Kette der Software Factory (Discover →
Architect → TDD → UI → Review → Release) einmal vollständig an einem kleinen, realen
Beispiel zu durchlaufen. Funktional ersetzt sie nichts, was die eingebauten HA-Karten
(Tile, Sensor) nicht schon können. Deshalb ist der Umfang **bewusst minimal**. Wird nichts
gebaut, fehlt der Nachweis, dass die Pipeline von Anfang bis Ende funktioniert.

## Nutzer & Kontext

- Bewohner eines Smart Homes, die ein HA-Dashboard nutzen.
- Geräte: gemischt (Smartphone-App, Tablet, Desktop-Browser), **mobil zuerst**.
- Nutzung: mehrmals täglich, kurzes Überfliegen („Wie warm ist es im Raum?").
- Einrichtende Person: konfiguriert die Karte über den visuellen Editor oder per YAML.

## Ziel & Erfolgskriterien

- Alle Akzeptanzkriterien sind durch automatisierte Tests abgedeckt und grün.
- Die Karte durchläuft jede Stufe der Pipeline mit dem jeweiligen Artefakt (Spec, ADR,
  Tests, Review-Protokoll, Release-Artefakt).
- Die Karte lässt sich in der lokalen HA-Testinstanz über den Kartendialog hinzufügen,
  im visuellen Editor konfigurieren und zeigt einen echten Temperatursensor korrekt an.
- `pnpm check` läuft ohne Fehler.

## Umfang

### Enthalten (MVP)

- Anzeige von **Raumname** und **aktueller Temperatur mit Einheit** für genau eine Entität.
- Raumname konfigurierbar, sonst Anzeigename der Entität.
- Werte auf eine Nachkommastelle gerundet, Einheit aus der Entität.
- Verständliche Darstellung für „nicht verfügbar" (`unavailable`, `unknown`, fehlende
  Entität) und für ungültige Werte.
- Konfigurierbare Tap-Aktion, analog zu den eingebauten Karten.
- Visueller Editor im Kartendialog sowie Eintrag in der Kartenauswahl mit Beispielkonfiguration.
- Prüfung der Konfiguration mit verständlichen deutschen Fehlermeldungen.
- Theme-Konformität (Hell/Dunkel, HA-Themes), Barrierefreiheit.

### Ausdrücklich nicht enthalten

- Weitere Messwerte (Soll-Temperatur, CO₂ …). Luftfeuchtigkeit ist seit v1.1.0 enthalten, als
  einzelner Wert pro Karte (siehe Abschnitt „Luftfeuchtigkeit (v1.1.0)"); Temperatur und
  Luftfeuchtigkeit zusammen in einer Karte bleiben ausgeschlossen.
- Verlauf, Diagramm, Trend-Pfeil, Min/Max.
- Komfortbewertung bzw. Farbcodierung nach Grenzwerten.
- Mehrere Räume bzw. Entitäten in einer Karte.
- Steuerung von Heizung/Klima.
- Kennzeichnung veralteter Werte (Zeit seit letztem Update).
- Hold- und Double-Tap-Aktionen.
- Mehrsprachigkeit (UI-Texte nur Deutsch).
- Umrechnung von Einheiten.
- Eigene Datenspeicherung, Benachrichtigungen.

## Daten & Schnittstellen

- **Datenquelle:** genau eine HA-Entität der Domäne `sensor`, vorgesehen mit
  `device_class: temperature` oder (seit v1.1.0) `device_class: humidity`.
  Daten gehören Home Assistant, die Karte liest nur.
- **Verwendete Angaben der Entität:** Zustand (Messwert), Einheit (`unit_of_measurement`),
  Anzeigename (`friendly_name`), Messgröße (`device_class`, seit v1.1.0 für die zugängliche
  Bezeichnung, AC-44/AC-45).
- **Konfiguration:**

  | Schlüssel    | Pflicht | Bedeutung                                         | Vorgabe            |
  |--------------|---------|---------------------------------------------------|--------------------|
  | `entity`     | ja      | Temperatur- oder Feuchtesensor                    | –                  |
  | `name`       | nein    | Raumname (überschreibt den Anzeigenamen)          | Anzeigename        |
  | `tap_action` | nein    | Aktion beim Antippen, Format wie bei HA-Karten    | `more-info`        |

- **Visueller Editor (seit v1.1.0):** Die Entitätsauswahl bietet Sensoren mit
  `device_class: temperature` und `device_class: humidity` an (AC-50). Die Beispielkonfiguration
  sucht zuerst einen Temperatursensor, dann einen Feuchtesensor, sonst gilt der Platzhalter
  `sensor.temperatur` (AC-51).
- **Unterstützte Tap-Aktionen:** `more-info`, `navigate`, `url`, `none`.
- **Offline-Verhalten:** Ohne Verbindung zeigt die Karte den zuletzt von HA gelieferten
  Zustand. Eigenes Caching gibt es nicht.

## Akzeptanzkriterien

### Anzeige

- **AC-1:** Given eine gültige Konfiguration mit `entity: sensor.wohnzimmer_temperatur`
  und die Entität hat den Zustand `21.46`, die Einheit `°C` und den Anzeigenamen
  „Wohnzimmer", When die Karte gerendert wird, Then zeigt sie den Titel „Wohnzimmer" und
  den Wert „21,5" mit der Einheit „°C".
- **AC-2:** Given eine Konfiguration mit `name: "Bad"`, When die Karte gerendert wird,
  Then ist der Titel „Bad", unabhängig vom Anzeigenamen der Entität.
- **AC-3:** Given die Entität hat keinen Anzeigenamen und `name` ist nicht gesetzt,
  When die Karte gerendert wird, Then ist der Titel die Entitäts-ID.
- **AC-4:** Given der Zustand ist `21`, When die Karte gerendert wird, Then wird „21,0"
  angezeigt (immer genau eine Nachkommastelle).
- **AC-5:** Given der Zustand ist `-3.04`, When die Karte gerendert wird, Then wird
  „−3,0" bzw. „-3,0" angezeigt (Vorzeichen bleibt erhalten).
- **AC-6:** Given die Entität hat die Einheit `°F` und den Zustand `70.2`, When die Karte
  gerendert wird, Then wird „70,2 °F" angezeigt (keine Umrechnung).
- **AC-7:** Given die Entität hat keine Einheit, When die Karte gerendert wird, Then wird
  nur die Zahl angezeigt, ohne Platzhaltertext.
- **AC-8:** Given die Karte ist gerendert, When sich der Zustand der Entität in HA ändert,
  Then zeigt die Karte den neuen Wert ohne Neuladen der Seite.

### Nicht verfügbar und ungültige Werte

- **AC-9:** Given der Zustand der Entität ist `unavailable`, When die Karte gerendert
  wird, Then zeigt sie den Titel und den Text „nicht verfügbar" statt eines Werts.
- **AC-10:** Given der Zustand der Entität ist `unknown`, When die Karte gerendert wird,
  Then zeigt sie genau dieselbe Darstellung wie in AC-9 („nicht verfügbar").
- **AC-11:** Given die konfigurierte Entität existiert in HA nicht, When die Karte
  gerendert wird, Then zeigt sie die Entitäts-ID als Titel und „nicht verfügbar".
- **AC-12:** Given der Zustand ist kein Zahlenwert (z. B. `abc`), When die Karte gerendert
  wird, Then zeigt sie „ungültiger Wert" statt einer Zahl.
- **AC-13:** Given der Zustand „nicht verfügbar" oder „ungültiger Wert" wird angezeigt,
  When ein Screenreader die Karte vorliest, Then wird der Zustandstext als Status
  angesagt.
- **AC-14:** Given die Karte hat eine Konfiguration, aber noch keine Daten aus HA,
  When sie gerendert wird, Then wirft sie keinen Fehler und zeigt keinen falschen Wert an.

### Konfiguration

- **AC-15:** Given eine Konfiguration ohne `entity`, When die Konfiguration gesetzt wird,
  Then erscheint die Fehlermeldung „Bitte eine Entität angeben, z. B. entity: sensor.temperatur".
- **AC-16:** Given `entity` ist keine Entitäts-ID (kein Punkt, kein Text), When die
  Konfiguration gesetzt wird, Then erscheint dieselbe Fehlermeldung wie in AC-15.
- **AC-17:** Given `entity` gehört nicht zur Domäne `sensor` (z. B. `light.flur`),
  When die Konfiguration gesetzt wird, Then erscheint eine verständliche deutsche
  Fehlermeldung, dass ein Temperatursensor (`sensor.*`) erwartet wird.
- **AC-18:** Given `name` ist kein Text, When die Konfiguration gesetzt wird, Then
  erscheint die Fehlermeldung „'name' muss Text sein".
- **AC-19:** Given `tap_action` hat eine nicht unterstützte Aktion, When die
  Konfiguration gesetzt wird, Then erscheint eine verständliche deutsche Fehlermeldung,
  die die erlaubten Aktionen nennt.

### Tap-Aktion

- **AC-20:** Given keine `tap_action` ist konfiguriert, When der Nutzer die Karte antippt
  oder per Tastatur (Enter/Leertaste) auslöst, Then öffnet sich der HA-Dialog „Weitere
  Informationen" der Entität.
- **AC-21:** Given `tap_action: { action: navigate, navigation_path: /lovelace/klima }`,
  When der Nutzer die Karte auslöst, Then navigiert HA zu `/lovelace/klima`.
- **AC-22:** Given `tap_action: { action: url, url_path: https://example.org }`, When der
  Nutzer die Karte auslöst, Then öffnet sich die URL.
- **AC-23:** Given `tap_action: { action: none }`, When der Nutzer die Karte antippt,
  Then passiert nichts, und die Karte ist weder fokussierbar noch als Schaltfläche
  ausgezeichnet.
- **AC-24:** Given eine Tap-Aktion ungleich `none`, When die Karte mit der Tastatur
  fokussiert wird, Then ist ein sichtbarer Fokusindikator vorhanden und die Karte hat
  eine zugängliche Bezeichnung (Raumname und Temperatur).

### Kartenauswahl und Editor

- **AC-25:** Given die Karte ist als Ressource geladen, When der Nutzer den Dialog
  „Karte hinzufügen" öffnet, Then erscheint die Karte mit Name und Beschreibung in der
  Auswahl.
- **AC-26:** Given der Nutzer fügt die Karte über die Auswahl hinzu, When die
  Beispielkonfiguration erzeugt wird, Then enthält sie eine vorhandene
  Temperatur-Entität, falls es eine gibt, sonst einen verständlichen Platzhalter.
- **AC-27:** Given der Kartendialog ist geöffnet, When der Nutzer die Karte bearbeitet,
  Then steht ein visueller Editor mit den Feldern Entität, Name und Tap-Aktion zur
  Verfügung.
- **AC-28:** Given der visuelle Editor ist geöffnet, When der Nutzer die Entität
  auswählt, Then werden nur Sensoren mit `device_class: temperature` angeboten.
- **AC-29:** Given der Nutzer ändert ein Feld im Editor, When die Änderung übernommen
  wird, Then aktualisiert sich die Vorschau entsprechend.

### Darstellung

- **AC-30:** Given ein helles und ein dunkles HA-Theme, When die Karte jeweils gerendert
  wird, Then verwendet sie ausschließlich Theme-Variablen für Farben und erreicht für
  Titel, Wert und Zustandstexte mindestens den Kontrast nach WCAG 2.1 AA.
- **AC-31:** Given eine Kartenbreite von 150 px bis 600 px, When die Karte gerendert wird,
  Then sind Titel und Wert vollständig lesbar, ohne Überlauf und ohne abgeschnittenen Wert
  (lange Raumnamen dürfen gekürzt werden).

### Größe in der Abschnittsansicht (Nachtrag 2026-12-13)

- **Status:** Nachtrag 2026-12-13
- **Begründung:** Ohne eigene Rastervorgabe ist die Karte in der Abschnittsansicht (Sections View)
  nur etwa 1,7 Rasterzeilen hoch (Inhalt ca. 100 px, eine Zeile 56 px plus 8 px Abstand) und
  fluchtet daher nicht mit benachbarten Karten; eine Standardgröße von 2 Zeilen × 6 Spalten und
  eine Karte, die die zugewiesene Höhe ausfüllt, beheben das ohne neue Konfigurationsoptionen.
- **Nicht-Ziele:** keine neuen Konfigurationsoptionen; kein Eingriff in die Masonry-Ansicht (dort
  bleibt die Höhe inhaltsbestimmt). Vom Nutzer im Layout-Reiter gesetzte `grid_options` haben
  Vorrang; das ist HA-Verhalten und wird nicht von der Karte umgesetzt.

- **AC-32:** Given eine Karteninstanz mit beliebiger gültiger Konfiguration, When HA die
  Rastervorgaben der Karte abfragt (`getGridOptions()`), Then erhält es genau `rows: 2`,
  `columns: 6`, `min_rows: 2` und `min_columns: 3`.
- **AC-33:** Given die Karte steht in einem Elternelement mit fester Höhe (z. B. 120 px, entspricht
  2 Rasterzeilen, und 200 px) und fester Breite, When sie gerendert wird, Then entspricht die
  gemessene Höhe der äußeren Kartenfläche (`ha-card`) der Höhe des Elternelements (Toleranz ±1 px).
- **AC-34:** Given die Karte füllt ein Elternelement fester Höhe aus (120 px und 200 px), When sie
  jeweils im Zustand Wert, „nicht verfügbar" und „ungültiger Wert" gerendert wird, Then liegt die
  vertikale Mitte des Inhaltsblocks (Titel + Wert bzw. Zustandstext) bei der vertikalen Mitte der
  Kartenfläche (Toleranz ±2 px).
- **AC-35:** Given ein Elternelement in Mindestgröße (Höhe 120 px = 2 Zeilen, Breite 150 px) und
  ein Wert mit Einheit (z. B. „-23,5 °C"), When die Karte gerendert wird, Then sind Titel und Wert
  vollständig sichtbar: Der Inhalt läuft weder vertikal noch horizontal über die Kartenfläche
  hinaus, und kein Teil von Titel oder Wert wird abgeschnitten (lange Raumnamen dürfen wie in
  AC-31 gekürzt werden).
- **AC-36:** Given die Karte füllt ein Elternelement fester Höhe aus, When sie per Tastatur
  fokussiert, angetippt oder per Enter/Leertaste ausgelöst wird, Then gelten AC-20 bis AC-24
  unverändert: Der Fokusindikator ist um die gesamte Kartenfläche vollständig sichtbar, die
  Tap-Aktion wird auf der gesamten Kartenfläche ausgelöst (auch im Leerraum ober- und unterhalb
  des Inhalts), und bei `action: none` bleibt die Karte nicht fokussierbar.
- **AC-37:** Given die Änderungen dieses Nachtrags, When die bestehenden Tests zu AC-1 bis AC-31
  ausgeführt werden, Then sind sie ohne Anpassung grün; insbesondere bleiben Zustandstexte,
  Statusansage (AC-13), Darstellung in Hell/Dunkel mit Kontrast AA (AC-30) und der Rückgabewert
  von `getCardSize()` gegenüber v1.0.2 unverändert.
- **AC-38:** Given die Karte steht in einem Elternelement ohne festgelegte Höhe (wie in der
  Masonry-Ansicht), When sie gerendert wird, Then ist ihre Höhe inhaltsbestimmt und entspricht
  der Höhe in v1.0.2 (Toleranz ±1 px); es wird keine Mindesthöhe erzwungen und kein zusätzlicher
  Leerraum erzeugt.

### Luftfeuchtigkeit (v1.1.0)

- **Status:** Nachtrag 2026-12-13, freigegeben 2026-12-13. Ziel-Release: Minor v1.1.0.
- **Nummernhinweis:** Die Spec `docs/specs/room-temperature-card-ha-e2e.md` nummeriert ihre
  Kriterien ebenfalls ab AC-1. Alle AC-Nummern in diesem Abschnitt beziehen sich **auf diese
  Karten-Spec** (in Tests, Commits und Reviews als „Karten-AC-n“ zu zitieren, wenn
  Verwechslungsgefahr besteht). Kriterien der E2E-Spec werden hier nicht verändert.
- **Problem:** Auf dem Dashboard sollen Luftfeuchtesensoren (z. B. „Heizung Wohnzimmer
  Luftfeuchtigkeit“, `49,1 %`) im selben ruhigen Kartenstil wie die Temperatur erscheinen. Per YAML
  funktioniert das schon heute, weil die Konfiguration nur die Domäne `sensor` prüft. Im
  visuellen Editor lassen sich Feuchtesensoren aber nicht auswählen. Außerdem sprechen die
  Bezeichnungen (Kartenauswahl, HACS, Fehlermeldung) nur von Temperatur, und die
  Bedienungshilfe nennt keine Messgröße.
- **Umfang:** genau eine Entität pro Karte; die angezeigte Messgröße ergibt sich aus der
  `device_class` der Entität (`temperature` oder `humidity`). Der Kartentyp
  `custom:room-temperature-card` und der Reponame bleiben unverändert; nur Anzeigename und
  Beschreibung werden neutral („Raumklima-Karte“).
- **Nicht-Ziele:** Temperatur und Feuchte in einer Karte, Taupunkt, Grenzwerte oder Farben,
  Verlauf/Trend, Icon, Umrechnung von Einheiten, neue Konfigurationsoptionen (z. B. eine
  explizite Messgrößen-Option), Mehrsprachigkeit, Änderungen an Layout (2 × 6) und
  `getCardSize()`, Übernahme der HA-Anzeigegenauigkeit einer Entität.
- **Ersetzt:** Die Kriterien dieses Abschnitts ersetzen die erwarteten Texte bzw. das Verhalten
  von AC-17 (Wortlaut der Fehlermeldung), AC-25 (Name und Beschreibung), AC-26 (Suche nach
  Beispiel-Entität) und AC-28 (Filter im Editor). Alle übrigen Kriterien AC-1 bis AC-38 gelten
  unverändert.

#### Anzeige

- **AC-39:** Given `entity: sensor.wohnzimmer_luftfeuchtigkeit` mit `device_class: humidity`,
  Zustand `49.1`, Einheit `%` und Anzeigename „Wohnzimmer“, When die Karte gerendert wird,
  Then zeigt sie den Titel „Wohnzimmer“ und den Wert „49,1“ mit der Einheit „%“.
- **AC-40:** Given ein Feuchtesensor mit Zustand `66.25` bzw. `50` bzw. `100`, When die Karte
  gerendert wird, Then wird „66,3“ bzw. „50,0“ bzw. „100,0“ angezeigt (immer genau eine
  Nachkommastelle, wie AC-4).
- **AC-41:** Given ein Feuchtesensor mit Zustand `unavailable`, `unknown`, einem nicht
  numerischen Zustand oder einer in HA nicht vorhandenen Entität, When die Karte gerendert wird,
  Then entspricht die Darstellung (Text „nicht verfügbar“ bzw. „ungültiger Wert“, Statusansage)
  genau AC-9 bis AC-13.
- **AC-42:** Given ein Feuchtesensor ohne Einheit, When die Karte gerendert wird, Then wird nur
  die Zahl angezeigt (wie AC-7).
- **AC-43:** Given ein Sensor mit `device_class: humidity`, When sich sein Zustand in HA ändert,
  Then zeigt die Karte den neuen Wert ohne Neuladen der Seite (wie AC-8).

#### Bedienungshilfe

- **AC-44:** Given ein Feuchtesensor mit Zustand `49.1`, Einheit `%` und Titel „Wohnzimmer“,
  When ein Screenreader die Karte vorliest (zugängliche Bezeichnung, AC-24), Then lautet die
  Bezeichnung „Wohnzimmer, Luftfeuchtigkeit 49,1 %“.
- **AC-45:** Given ein Temperatursensor (`device_class: temperature`) oder ein Sensor mit einer
  anderen bzw. keiner `device_class`, When die zugängliche Bezeichnung ermittelt wird, Then ist
  sie unverändert gegenüber v1.0.3 (z. B. „Wohnzimmer, 21,5 °C“).

#### Konfiguration

- **AC-46:** Given ein Feuchtesensor `sensor.bad_luftfeuchtigkeit` als `entity` (per YAML oder
  Editor), When die Konfiguration gesetzt wird, Then wird sie ohne Fehlermeldung akzeptiert.
- **AC-47:** Given `entity` gehört nicht zur Domäne `sensor` (z. B. `light.flur`), When die
  Konfiguration gesetzt wird, Then erscheint eine verständliche deutsche Fehlermeldung, die die
  Entität nennt, aussagt, dass sie kein Sensor ist, eine Entität der Domäne `sensor.` verlangt
  und das Wort „Temperatursensor“ nicht mehr enthält (ersetzt den Wortlaut von AC-17).
- **AC-48:** Given ein Sensor mit anderer `device_class` (z. B. `pressure`) per YAML, When die
  Karte gerendert wird, Then wird er wie in v1.0.3 angezeigt (Wert mit einer Nachkommastelle,
  Einheit aus der Entität), ohne Fehlermeldung.

#### Kartenauswahl und Editor

- **AC-49:** Given die Karte ist als Ressource geladen, When der Nutzer den Dialog „Karte
  hinzufügen“ öffnet, Then erscheint sie unter dem Namen „Raumklima-Karte“ mit einer
  Beschreibung, die Temperatur und Luftfeuchtigkeit nennt (ersetzt Name/Beschreibung aus AC-25).
- **AC-50:** Given der visuelle Editor ist geöffnet, When der Nutzer die Entität auswählt, Then
  werden genau die Sensoren mit `device_class: temperature` oder `device_class: humidity`
  angeboten, andere Sensoren nicht (ersetzt AC-28).
- **AC-51:** Given HA enthält mindestens einen Temperatursensor und einen Feuchtesensor bzw.
  nur einen Feuchtesensor bzw. keinen von beiden, When die Beispielkonfiguration erzeugt wird,
  Then enthält sie einen Temperatursensor bzw. den Feuchtesensor bzw. den bisherigen Platzhalter
  `sensor.temperatur` (erweitert AC-26).

#### Kompatibilität und Veröffentlichung

- **AC-52:** Given ein bestehendes Dashboard mit `type: custom:room-temperature-card` und einem
  Temperatursensor aus v1.0.3, When auf v1.1.0 aktualisiert wird, Then wird die Karte ohne
  Konfigurationsänderung identisch dargestellt; die bestehenden Tests zu AC-1 bis AC-38 sind
  grün, angepasst werden nur die Erwartungen der hier ersetzten Kriterien (AC-17, AC-25, AC-26,
  AC-28). Layout (`getGridOptions()`), `getCardSize()`, Zustandstexte, Hell/Dunkel mit Kontrast
  AA und Fokusverhalten bleiben unverändert.
- **AC-53:** Given das Release v1.1.0, When die Veröffentlichungsangaben geprüft werden, Then
  lautet der HACS-Anzeigename „Raumklima-Karte“, und die README beschreibt Temperatur- und
  Feuchtesensoren mit je einem YAML-Beispiel und nennt den unveränderten Kartentyp
  `custom:room-temperature-card`.

## Randfälle & Fehlerverhalten

- Entität fehlt, `unavailable` oder `unknown` → „nicht verfügbar" (AC-9 bis AC-11).
- Nicht-numerischer Zustand → „ungültiger Wert" (AC-12).
- Keine Einheit → nur die Zahl (AC-7). Fremde Einheit → unverändert übernommen (AC-6).
- Negative Werte und Werte mit vielen Nachkommastellen → gerundet, Vorzeichen bleibt (AC-4, AC-5).
- HA-Daten noch nicht geladen → kein Fehler, kein falscher Wert (AC-14).
- Ungültige Konfiguration → deutsche Fehlermeldung über den HA-Fehlerzustand der Karte (AC-15 bis AC-19).
- Sensor ohne `device_class: temperature`, aber Domäne `sensor` → wird angezeigt (siehe Annahmen).
- Sehr lange Raumnamen → gekürzt mit Auslassungszeichen, vollständiger Name bleibt zugänglich (AC-31).
- Ein leerer oder nur aus Leerzeichen bestehender `name` (der Editor sendet beim Leeren des Feldes
  `""`) gilt als nicht gesetzt; der Titel ist dann der Anzeigename bzw. die Entitäts-ID (AC-2, AC-3).
- Karte in der Abschnittsansicht auf Mindestgröße verkleinert → Titel und Wert bleiben vollständig
  sichtbar (AC-35). Elternelement ohne feste Höhe → Höhe inhaltsbestimmt (AC-38).
- Feuchtesensor: Zustände, fehlende Einheit und Live-Update wie bei Temperatur (AC-41 bis AC-43).
  Sensor anderer Messgröße per YAML → neutral wie bisher (AC-45, AC-48).

## Nicht-funktionale Anforderungen

- **Performance:** Die Karte rendert nur neu, wenn sich die eigene Entität oder die
  Konfiguration ändert, nicht bei jeder Änderung anderer Entitäten.
- **Größe:** einzelne Moduldatei, keine zusätzlichen Laufzeitabhängigkeiten über die im
  Stack festgelegten hinaus.
- **Datenschutz:** keine Netzwerkzugriffe außer über HA, keine Speicherung, kein Tracking.
- **Barrierefreiheit:** Tastaturbedienung, zugängliche Bezeichnung, Statusansage,
  Kontrast AA, Touch-Ziel ≥ 44 px, `prefers-reduced-motion` wird respektiert.
- **Wartbarkeit:** Die Lücken der Kartenvorlage (fehlender visueller Editor, `unknown`
  wird nicht wie `unavailable` behandelt) werden in dieser Karte geschlossen. Laut ADR 0003,
  Entscheidung 2A, werden sie nur hier geschlossen. Der Backport nach `templates/ha-card` ist eine
  Folgeaufgabe mit eigener Mini-Spec bzw. eigenem Issue.

## UI-Anforderungen

- Anmutung: ruhig und zurückhaltend nach Designleitfaden. Kleiner, sekundärer Titel, darunter
  große Zahl in tabellarischen Ziffern, Einheit kleiner und sekundär.
- Theme-konform über HA-Variablen, Hell/Dunkel gleichwertig, keine hartkodierten Farben.
- Zustände: Wert / „nicht verfügbar" / „ungültiger Wert". Einen eigenen Ladezustand gibt
  es nicht (siehe AC-14).
- Interaktive Karte zeigt visuelles Feedback bei Hover/Druck, dezent und kurz.
- Informationsdichte: minimal, kompakt für Dashboards mit vielen Karten.
- In der Abschnittsansicht fluchtet die Karte mit benachbarten Karten: Sie füllt die zugewiesene
  Rasterhöhe, der Inhalt steht vertikal zentriert (AC-32 bis AC-35).
- Luftfeuchtigkeit (v1.1.0): gleiche Darstellung wie Temperatur (Titel, große Zahl, Einheit „%“
  klein und sekundär), kein Icon, keine Farbcodierung.

## Offene Punkte / Annahmen

- **Annahme:** Unterstützte Tap-Aktionen sind `more-info` (Vorgabe), `navigate`, `url`
  und `none`. `toggle`, `call-service`/`perform-action` sowie Hold-/Double-Tap sind
  ausgeschlossen, weil sie für einen Sensor keinen Sinn ergeben bzw. außerhalb des MVP liegen.
- **Annahme:** Das Dezimaltrennzeichen folgt dem in HA eingestellten Zahlenformat bzw.
  der Sprache des Nutzers. Bei deutscher Einstellung ist es ein Komma (Beispiele in den AC).
- **Annahme:** Die Konfigurationsprüfung verlangt die Domäne `sensor`. `device_class`
  kann bei der Konfiguration nicht geprüft werden, weil HA-Daten zu diesem Zeitpunkt
  fehlen können. Ein Sensor mit anderer oder ohne `device_class` wird daher trotzdem angezeigt.
  Der Editor bietet seit v1.1.0 Sensoren mit `device_class: temperature` und
  `device_class: humidity` an (AC-50). Die Beispielkonfiguration sucht zuerst einen Temperatur-,
  dann einen Feuchtesensor (AC-51).
- **Annahme:** Ohne Anzeigenamen wird die Entitäts-ID als Titel angezeigt (Verhalten der Vorlage).
- **Annahme:** Lange Raumnamen werden einzeilig mit Auslassungszeichen gekürzt.
- **Annahme (Nachtrag 2026-12-13):** In der Panel-Ansicht wird nichts erzwungen: Gibt HA dort
  keine feste Höhe vor, gilt AC-38 (inhaltsbestimmt); gibt das Elternelement eine Höhe vor, füllt
  die Karte sie wie in AC-33 aus. Die Prüfung in der echten HA-Instanz (Abschnitts-, Masonry- und
  Panel-Ansicht) ist wünschenswert, aber nicht Teil der ACs.
- **Entschieden (ADR 0003, Entscheidung 2A):** Die Lücken der Vorlage werden nur in dieser
  Karte geschlossen. Der Backport in `templates/ha-card` ist eine Folgeaufgabe mit eigener
  Mini-Spec bzw. Issue (siehe Folgeaufgaben in ADR 0003).
- **Ergänzende Spec:** Die automatisierten Prüfungen gegen die lokale HA-Dev-Instanz (Live-Update,
  Kartenauswahl, Zustände mit echten HA-Daten, Stabilität von `hass.locale`, echte Darstellung in
  Hell und Dunkel) sind in `docs/specs/room-temperature-card-ha-e2e.md` beschrieben. Sie ergänzen
  die Abdeckung der ACs dieser Spec und ändern sie nicht.
- **Entschieden (Luftfeuchtigkeit, v1.1.0):** eine Entität pro Karte; Typ und Reponame bleiben;
  Anzeigename „Raumklima-Karte“; Messgröße nach `device_class`; einheitlich eine
  Nachkommastelle; Editor bietet Temperatur und Feuchte an; Beispielkonfiguration bevorzugt
  Temperatur. Die Annahme oben zur Konfigurationsprüfung und zum Editor ist entsprechend
  nachgezogen (siehe AC-50, AC-51).
- **Annahme (v1.1.0, vom Menschen bestätigt (2026-12-13)):** Die zugängliche Bezeichnung in den
  Zuständen „nicht verfügbar“ und „ungültiger Wert“ bleibt auch bei Feuchtesensoren unverändert
  („Titel, nicht verfügbar“), also ohne das Wort „Luftfeuchtigkeit“. Für Temperatursensoren kommt
  kein Wort „Temperatur“ hinzu (AC-45, Regressionsschutz).
- **Annahme (v1.1.0, vom Menschen bestätigt (2026-12-13)):** Die Messgröße wird bei der Anzeige
  aus den aktuellen HA-Daten ermittelt. Fehlt die `device_class` (z. B. Daten noch nicht
  geladen), wird neutral wie in v1.0.3 dargestellt.
- **Annahme (v1.1.0, vom Menschen bestätigt (2026-12-13)):** Der Platzhalter in den
  Fehlermeldungen (`z. B. entity: sensor.temperatur`, AC-15) und in der Beispielkonfiguration
  bleibt unverändert. Die Feldbezeichnung im Editor bleibt „Entität“. Die Spec-Überschrift
  „Raumtemperatur-Karte“ und der Dateiname bleiben aus Gründen der Nachvollziehbarkeit bestehen.
- **Annahme (v1.1.0, vom Menschen bestätigt (2026-12-13)):** Wird der HACS-Anzeigename geändert,
  sehen bestehende HACS-Installationen den neuen Namen nach dem Update. Eine Neuinstallation ist
  nicht nötig. In der echten HA-Instanz ist das zu prüfen, es ist aber nicht Teil der ACs.
- **Abgrenzung (vom Menschen bestätigt (2026-12-13)):** Ob die E2E-Spec um Feuchte-Prüfungen gegen
  die HA-Dev-Instanz erweitert wird, ist eine eigene Entscheidung und nicht Teil dieses Nachtrags.
