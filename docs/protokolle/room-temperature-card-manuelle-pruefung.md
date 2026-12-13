# Protokoll: manuelle Prüfung der Raumtemperatur-Karte

Spec: `docs/specs/room-temperature-card.md`. Felder erst nach der tatsächlichen Prüfung ausfüllen.

| AC | Prüfung | Datum | HA-Version | Browser/Gerät | Ergebnis | Prüfer |
|---|---|---|---|---|---|---|
| AC-13 | VoiceOver-Ansage bei interaktiver Karte | | | | | |
| AC-20 | Tap-Wirkung: ohne `tap_action` öffnet sich „Weitere Informationen" | | | | | |
| AC-21 | Tap-Wirkung: `navigate` | | | | | |
| AC-22 | Tap-Wirkung: `url` | | | | | |
| AC-27 | Editor in HA: Felder Entität, Name, Tap-Aktion vorhanden | | | | | |
| AC-28 | Editor in HA: nur Sensoren mit `device_class: temperature` wählbar | | | | | |
| AC-29 | Editor in HA: Vorschau aktualisiert sich bei Änderung | | | | | |

## Prüfschritte

**AC-13 VoiceOver.** Bei „nicht verfügbar" oder „ungültiger Wert" muss der Zustandstext als Status
angesagt werden. Bei interaktiver Karte trägt sie `role="button"`, und das Element mit `role="status"`
steckt darin. Dieses Verschachteln ist bei VoiceOver gezielt zu prüfen: Wird der Zustandstext
angesagt, oder verschluckt die Schaltfläche die Statusansage?

1. VoiceOver einschalten (Safari/macOS oder iOS) und die Karte im Dashboard ansteuern.
2. Karte mit `tap_action` (interaktiv) in den Zustand „nicht verfügbar" bzw. „ungültiger Wert" bringen.
3. Notieren, was angesagt wird (Rolle, Name, Zustandstext).

**AC-20 bis AC-22 Tap.** Pro Aktion `tap_action` in der Kartenkonfiguration setzen, Karte antippen
bzw. per Tastatur (Enter/Leertaste) auslösen und die Wirkung notieren (Dialog öffnet, Navigation,
neue Seite bzw. keine Reaktion). Bei `url` ein `https://`-Ziel verwenden.

**AC-27 bis AC-29 Editor.** Im Dashboard-Bearbeitungsmodus die Karte bearbeiten. Prüfen, dass der
visuelle Editor die Felder Entität, Name und Tap-Aktion zeigt (AC-27), die Entitätsauswahl nur
Temperatursensoren anbietet (AC-28) und sich die Vorschau bei jeder Änderung aktualisiert (AC-29).
