# Protokoll: manuelle Prüfung der HACS-Installation

ADR: `docs/adr/0005-eigenstaendiges-karten-repo-hacs.md`, Inkrement 5. Nur belegte Angaben, nichts darüber hinaus.

| Prüfung | Datum | HA-Version | Browser/Gerät | Ergebnis | Prüfer |
|---|---|---|---|---|---|
| Installation über HACS (benutzerdefiniertes Repository, Typ Dashboard) und Darstellung mit Demo-Sensor | 2026-12-13 | 2026.12.2 (Dev-Instanz, Container `rtc-homeassistant`, Port 8123) | nicht erfasst | erfolgreich, keine Auffälligkeiten | Repo-Eigentümer |

Stand: Release v0.1.0 zeigt auf Commit `e16ee00`. Die HACS-Validierung (`hacs/action`, 8/8) lief auf
Commit `20433d6`.

## Prüfschritte

1. HACS-Marketplace öffnen, Benutzerdefinierte Repositories wählen.
2. `https://github.com/tilmann82/ha-room-temperature-card` mit Typ Dashboard hinzufügen.
3. Karte herunterladen.
4. Dashboard neu laden.
5. Karte mit `type: custom:room-temperature-card` und einem Temperatursensor (Demo-Sensor) hinzufügen.

## Ergebnis laut Prüfer

Installation und Darstellung waren erfolgreich, es gab keine Auffälligkeiten.

Bei der Einrichtung wurde ein Code (PIN) abgefragt. Die Ursache wurde nicht geprüft; vermutlich ist es
die Geräteanmeldung von HACS bei GitHub. Der Code gehört nicht zur Karte.

## Automatisierte Belege (CI-Läufe)

- HACS-Validierung (`hacs/action`) auf Commit `20433d6`: alle 8 Prüfungen bestanden.
- Das Release hat genau ein Asset: `room-temperature-card.js`.

## Offen / nicht geprüft

- Dunkelmodus, Tap-Aktionen und Fehlerzustände wurden in dieser Handprüfung nicht eigens geprüft
  (nur die Darstellung mit Demo-Sensor).
- Browser und Version wurden nicht erfasst.
