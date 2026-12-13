# Raumklima-Karte: ruhige Warnstufen (Idee nach v1.1.0)

Stand: 2026-12-13, Ergebnis einer Ideenrunde (`/agent-skills:idea-refine`). Noch keine Spec; nächster
Schritt wäre `/discover`.

## Problem Statement

Wie könnten wir Abweichungen eines Messwerts (zum Beispiel Luftfeuchtigkeit über 60 % als
Schimmelhinweis oder zu hohe Temperatur) auf der Karte ruhig hervorheben, ohne das Dashboard
insgesamt unruhiger zu machen?

## Recommended Direction

Optionale Warnstufen pro Karte: Zwei Zahlen (`warn_above`, `warn_below`) legen fest, ab wann der Wert
auffällig dargestellt wird. Ohne diese Optionen ändert sich nichts gegenüber v1.1.0 (Ruhe ist der
Standard, Farbe ist die Ausnahme). Die Hervorhebung nutzt Farben des Home-Assistant-Themes, damit sie
in Hell und Dunkel zur Oberfläche passt, und ist nie allein von der Farbe abhängig: Die zugängliche
Bezeichnung nennt die Abweichung zusätzlich in Worten (zum Beispiel „Luftfeuchtigkeit 72,0 %, hoch“),
und ein zweiter, nicht farbiger Hinweis ist sichtbar.

Bewusst nicht gewählt wurden voreingestellte Komfortbereiche. Sie wären eine Meinung (was ist „zu
warm“?) und würden bei anderen Nutzern als falsch auffallen. Zwei selbst eingetragene Zahlen sind
ehrlicher und einfacher zu testen.

Zielgruppe ist die öffentliche HACS-Community. Der Erfolg zeigt sich daran, dass das Dashboard ruhig
und einheitlich bleibt und die Warnung nur bei Abweichung auffällt.

## Key Assumptions to Validate

- [ ] Die Warnung gehört auf die Karte und nicht in Benachrichtigungen oder Automationen. Prüfung:
      Nutzer nach dem Alltagsfall fragen (Schimmel, Hitze) und ob sie ihn heute anders lösen.
- [ ] Eine Warnstufe (oben/unten) genügt. Prüfung: Alltagsfälle durchgehen, ob zwei Stufen
      (warn und kritisch) gebraucht werden.
- [ ] Die Themefarben für Warnung haben auf dem Kartenhintergrund in Hell und Dunkel genug Kontrast
      (WCAG 1.4.11). Prüfung: Kontrast in den vorhandenen Fixture- und HA-Tests messen.
- [ ] Die Schwellwerte lassen sich im Editor ohne zusätzliches Eingabedesign pflegen. Prüfung: ein
      Zahlenfeld pro Grenzwert im `ha-form`-Schema.

## MVP Scope

Drin:
- Optionale Zahlen `warn_above` und `warn_below` in der Konfiguration, mit Validierung (Zahlen,
  `warn_below` kleiner als `warn_above`).
- Dezente Hervorhebung des Werts, wenn er außerhalb liegt (Themefarbe), plus ein nicht farbiger Hinweis.
- Zugängliche Bezeichnung nennt „hoch“ oder „niedrig“.
- Editor-Felder für beide Grenzwerte, README-Abschnitt mit Beispiel (Luftfeuchtigkeit über 60 %).
- Karten-Spec-Nachtrag mit prüfbaren Kriterien, Tests in Hell und Dunkel.

Draußen: alles unter „Not Doing“.

## Not Doing (and Why)

- Komfort-Voreinstellungen pro Messgröße: sind eine Meinung, die bei anderen falsch wäre.
- Verlauf, Trendpfeil, Mini-Diagramm: braucht die Verlaufs-API von Home Assistant, eigene Zustände,
  passt nicht zu „ruhig“.
- Icon als Standard: macht die Karte unruhiger; wenn überhaupt, später als Option.
- Hysterese gegen Flackern an der Schwelle: erst bei echtem Bedarf.
- Benachrichtigungen und Automationen: Aufgabe von Home Assistant, nicht der Karte.
- Zweiter Wert in einer Karte (Temperatur plus Feuchte): größter Eingriff, widerspricht der
  Entscheidung für eine Entität pro Karte.
- Englisch und Lokalisierung: aktuell zurückgestellt, später entscheiden. Wichtig für die
  Reichweite; zu bedenken ist, dass neue Warntexte dann nachträglich übersetzt werden müssten.
- Aufnahme in die HACS-Standardliste: Aufnahmeregeln für Dashboard-Karten sind nicht geprüft; frühestens
  nach Klarheit zu Englisch und Profil.

## Open Questions

- Soll es zwei Stufen geben (warn und kritisch) oder genügt eine?
- Welche Themefarbe (`--warning-color`, `--error-color`) passt, und besteht der Kontrast in beiden
  Themes?
- Welcher nicht farbige Hinweis ist ruhig genug (Randlinie, Punkt, Text)?
- Wird die Warnstufe auch für Sensoren ohne `device_class` angeboten?
- Wie verhält sich die Warnung bei „nicht verfügbar“ und „ungültiger Wert“ (vermutlich keine Warnung)?
