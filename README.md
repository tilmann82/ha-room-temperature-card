# Raumklima-Karte für Home Assistant

Eine schlichte Dashboard-Karte (`custom:room-temperature-card`), die den Namen eines Raums und
dessen aktuelle Temperatur oder Luftfeuchtigkeit zeigt (Sensoren mit `device_class` `temperature`
bzw. `humidity`). Sie nutzt die Farben deines Home-Assistant-Themes (Hell und Dunkel),
ist per Tastatur bedienbar und lässt sich im visuellen Editor oder per YAML konfigurieren.

![Raumklima-Karte mit Raumname und Temperaturwert im hellen Theme](https://raw.githubusercontent.com/tilmann82/ha-room-temperature-card/main/docs/images/room-temperature-card.png)

> **Status:** Release v1.2.0 ist veröffentlicht. Die Installation per HACS ist als
> benutzerdefiniertes Repository möglich (siehe unten).

## Installation

### Über HACS (Marketplace)

Voraussetzung: HACS bzw. der Marketplace ist in deinem Home Assistant eingerichtet.

1. Öffne in Home Assistant den **Marketplace** (HACS).
2. Menü oben rechts → **Benutzerdefinierte Repositories**.
3. Trage die Adresse dieses GitHub-Repositories ein (`https://github.com/tilmann82/ha-room-temperature-card`)
   und wähle als Typ **Dashboard**.
4. Suche die Karte „Raumklima-Karte“, lade sie herunter und lade das Dashboard neu (ggf. Browser-Cache leeren).

HACS legt die Ressource bei Dashboard-Karten selbst an. Falls nicht, siehe Schritt 3 der Installation von Hand.

### Von Hand

1. Lade die Datei `room-temperature-card.js` aus dem neuesten Release herunter (oder baue sie selbst mit
   `pnpm build`; sie liegt dann in `dist/`).
2. Kopiere sie in dein Home-Assistant-Konfigurationsverzeichnis nach `/config/www/cards/room-temperature-card.js`.
3. Füge unter **Einstellungen → Dashboards → ⋮ → Ressourcen** eine Ressource hinzu:
   URL `/local/cards/room-temperature-card.js`, Typ **JavaScript-Modul**.
4. Lade das Dashboard neu (ggf. Browser-Cache leeren).

## Konfiguration

Die Karte lässt sich im Kartendialog („Karte hinzufügen“) mit dem visuellen Editor einrichten oder per YAML:

```yaml
type: custom:room-temperature-card
entity: sensor.wohnzimmer_temperatur
name: Wohnzimmer
tap_action:
  action: more-info
```

Beispiel mit einem Feuchtesensor:

```yaml
type: custom:room-temperature-card
entity: sensor.wohnzimmer_luftfeuchtigkeit
name: Wohnzimmer
```

Temperatur und Luftfeuchtigkeit werden mit einer Nachkommastelle angezeigt.
Die Bedienungshilfe liest den Wert vollständig vor, z. B. „Luftfeuchtigkeit 49,1 %“.
Der visuelle Editor bietet Temperatur- und Feuchtesensoren an.
Der Kartentyp `custom:room-temperature-card` bleibt unverändert, bestehende Konfigurationen funktionieren weiter.

| Option | Pflicht | Beschreibung |
|---|---|---|
| `type` | ja | `custom:room-temperature-card` |
| `entity` | ja | Temperatur- oder Feuchtesensor (Domäne `sensor.`, `device_class` `temperature` bzw. `humidity`) |
| `name` | nein | Raumname; ohne Angabe wird der Anzeigename der Entität verwendet |
| `tap_action` | nein | Aktion beim Antippen, Standard `more-info` |
| `warn_above` | nein | Warnung, wenn der Wert größer als diese Zahl ist (in der Einheit der Entität, z. B. °F) |
| `warn_below` | nein | Warnung, wenn der Wert kleiner als diese Zahl ist (in der Einheit der Entität, z. B. °F) |

Für `tap_action.action` sind erlaubt: `more-info`, `navigate` (mit `navigation_path`), `url` (mit `url_path`) und `none`.
Ist die Entität nicht verfügbar oder ungültig, zeigt die Karte einen verständlichen Hinweis. Fehler in der
Konfiguration werden mit einer deutschen Meldung erklärt.

**Größe in der Abschnittsansicht:** Standardmäßig belegt die Karte 2 Zeilen × 6 Spalten (halbe Breite),
die Mindestgröße beträgt 2 × 3. Die Größe lässt sich im Layout-Reiter der Karte ändern.

### Warnstufen

Mit `warn_above` und `warn_below` markiert die Karte Werte außerhalb deines Bereichs. Die Schwellen werden
nicht umgerechnet: Sie gelten in der Einheit der Entität (bei einem Sensor in °F also in °F).

- Verglichen wird der auf eine Nachkommastelle gerundete, angezeigte Wert.
- Genau auf der Grenze gibt es keine Warnung.
- Jede Schwelle (`warn_above`, `warn_below`) ist auch allein nutzbar.
- Sind beide gesetzt, muss `warn_below` kleiner als `warn_above` sein, sonst erscheint eine Fehlermeldung.
- Eine Warnung zeigt das Wort „hoch“ bzw. „niedrig“ und färbt die Zahl; die Farbe allein trägt die Information nicht.
- Kontrast: Die Lesbarkeit der Warnfarbe ist nur für die Standardthemes von Home Assistant zugesichert.

```yaml
type: custom:room-temperature-card
entity: sensor.keller_luftfeuchtigkeit
name: Keller
warn_above: 60
```

Beide Schwellen lassen sich kombinieren, z. B. `warn_below: 16` und `warn_above: 26` für eine Temperatur.

## Entwicklung

Voraussetzungen: Node 22 und pnpm.

```bash
pnpm install        # Abhängigkeiten
pnpm check          # lint + typecheck + test + build
pnpm test:e2e       # Playwright-Tests im Browser
pnpm deploy:dev     # Karte bauen und in die lokale Dev-HA kopieren
pnpm ha:up          # lokale Home-Assistant-Testinstanz starten (Docker)
pnpm ha:down        # Testinstanz stoppen
pnpm test:ha        # E2E-Tests gegen die laufende Dev-HA
```

Für `pnpm test:ha` legst du eine Datei `.env.local` an (Vorlage: `.env.example`) mit der URL der Dev-Instanz
und einem langlebigen Zugriffstoken der Dev-Instanz. `.env.local` wird nicht versioniert; Tokens gehören nie in
Commits, Issues oder Logs.

**Wichtig:** Auf Port 8123 darf nur eine Dev-Instanz laufen. Stoppe eine ältere Instanz (z. B. den Container
`sf-homeassistant` aus dem früheren Monorepo), bevor du `pnpm ha:up` ausführst.

Arbeitsweise und Regeln stehen in `CLAUDE.md`, Entscheidungen in `docs/adr/`, Anforderungen in `docs/specs/`.

### Release erstellen

1. Version in `package.json` erhöhen und committen.
2. Tag `vX.Y.Z` setzen (z. B. `v1.1.0`) und pushen.

Der Workflow `release.yml` prüft den Tag gegen die Version in `package.json`
(`scripts/verify-release-tag.mjs`) und lädt das Asset `room-temperature-card.js` zum Release hoch.

## Lizenz

MIT, siehe `LICENSE`.
