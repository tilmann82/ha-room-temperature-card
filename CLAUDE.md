# Raumtemperatur-Karte – Arbeitsanweisungen für Claude Code

Eigenständiges Repo der Home-Assistant-Karte `custom:room-temperature-card` (Lit + TypeScript),
verteilt per HACS. Das Repo ist aus der „Software Factory" hervorgegangen (Herkunft und
Entscheidung: `docs/adr/0005-eigenstaendiges-karten-repo-hacs.md`). Der Mensch gibt Ziele vor,
du steuerst den Weg dorthin über die Agenten in `.claude/agents/`.

## Sprache

Kommunikation, Specs, ADRs und Commit-Texte auf **Deutsch**. Code, Bezeichner und
Test-Beschreibungen auf Englisch.

## Der Ablauf (immer in dieser Reihenfolge)

1. **Discover** (`/discover`) – Agent `requirements-interviewer`. Bevor irgendetwas gebaut wird,
   werden Anforderungen hinterfragt: Problem, Nutzer, Erfolgskriterien, Randfälle, Nicht-Ziele.
   Ergebnis: `docs/specs/<slug>.md` mit prüfbaren Akzeptanzkriterien (Given/When/Then).
2. **Architect** (`/architect`) – Agent `architect`. Mindestens zwei Optionen mit Trade-offs,
   Empfehlung, Risiken. Ergebnis: `docs/adr/NNNN-<titel>.md` (nächste Nummer: 0006).
3. **Test first** (`/tdd`) – Agent `test-engineer` schreibt fehlschlagende Tests aus den
   Akzeptanzkriterien (**rot**). Danach Agent `implementer` bis **grün**, dann Refactoring.
4. **UI** – Agent `ui-designer` bei jeder sichtbaren Oberfläche (Design-Tokens, Responsive,
   Dark Mode, Barrierefreiheit).
5. **Review** (`/spec-review`) – Agent `reviewer` prüft gegen Spec, ADR und Qualitätsregeln.

**Das Hauptgespräch koordiniert nur:** Es ruft die Agenten auf, stellt Rückfragen und berichtet, schreibt aber
selbst keinen Produktiv- oder Testcode. Befunde aus dem Review gehen an den zuständigen Agenten zurück.

Überspringe keinen Schritt, auch nicht bei „kleinen" Dingen. Ist die Anforderung unklar,
frage nach, statt zu raten. Stelle Fragen gebündelt (max. 5 pro Runde), nach Wichtigkeit sortiert.

## Plugin `agent-skills` (addyosmani/agent-skills)
Ergänzende Skills, Personas und Commands, vorkonfiguriert in `.claude/settings.json`
(Claude Code fragt beim ersten Öffnen des Ordners nach der Installation; sonst manuell:
`/plugin marketplace add addyosmani/agent-skills`, dann `/plugin install agent-skills@addy-agent-skills`).
Rangfolge: **Unsere Kette und Regeln (diese Datei, Specs, ADRs, Designleitfaden) gelten zuerst**, die Skills
liefern Methodik innerhalb der jeweiligen Stufe.

| Unsere Stufe | Ergänzende Plugin-Skills | Zusätzliche Plugin-Commands |
|---|---|---|
| `/discover` | interview-me, idea-refine, spec-driven-development | `/agent-skills:spec` |
| `/architect` | planning-and-task-breakdown, documentation-and-adrs, api-and-interface-design | `/agent-skills:plan` |
| `/tdd` | test-driven-development, incremental-implementation, debugging-and-error-recovery | `/agent-skills:build`, `/agent-skills:test` |
| UI | frontend-ui-engineering, accessibility-engineering | `/agent-skills:a11y` |
| `/spec-review` | code-review-and-quality, security-and-hardening | `/agent-skills:review`, `/agent-skills:code-simplify` |
| Abschluss | ci-cd-and-automation, git-workflow-and-versioning | `/agent-skills:ship`, `/agent-skills:webperf` |

Unser Review heißt bewusst `/spec-review`, weil `/review` in Claude Code bereits ein eingebauter Alias ist.
Plugin-Commands ruft man mit Präfix `/agent-skills:…` auf.

## Modelle und Eskalation
Standardmodelle (Frontmatter `model:` in `.claude/agents/`):

| Agent | Standard | Begründung |
|---|---|---|
| `requirements-interviewer`, `architect` | `opus` | selten, bestimmen die Qualität aller Folgeschritte |
| `test-engineer`, `implementer`, `ui-designer`, `reviewer` | `sonnet` | klar umrissene, häufige Arbeit |

**Eskalation:** Ruft das Hauptgespräch einen Agenten wegen eines der folgenden Signale erneut auf, übergibt
es beim Agent-Aufruf den Parameter `model` **eine Stufe höher** (`haiku` → `sonnet` → `opus`) und nennt im
Auftrag kurz, was beim vorigen Versuch schiefging. Signale:

- Der Agent meldet `Status: unsicher` oder `Status: festgefahren`.
- `implementer`: Tests sind nach zwei Versuchen weiterhin rot, oder er ändert wiederholt dieselbe Stelle.
- `test-engineer`: Der Reviewer meldet zum zweiten Mal Befunde zu denselben Tests.
- `reviewer`: mehr als 250 geänderte Zeilen **Produktivcode** – ohne Tests, Lockfile und Doku:
  `git diff --shortstat HEAD -- . ':(exclude)pnpm-lock.yaml' ':(exclude)**/*.test.*' ':(exclude)**/*.spec.*' ':(exclude)e2e/**' ':(exclude)e2e-ha/**' ':(exclude)docs/**'`
  plus die Zeilen neuer Produktivdateien aus `git status --short`. Außerdem bei Änderungen an
  Authentifizierung, Secrets, CI-Workflows oder **Laufzeit**-Abhängigkeiten
  (`dependencies`; reine `devDependencies` für Tests zählen nicht), oder nach Runde 2 sind noch Blocker offen.
  Die Abnahme eines vollständigen Features (letztes Inkrement einer Spec) läuft immer mit `opus`.
- Der Nutzer verlangt es ausdrücklich (z. B. „mit Opus").

Eskaliert wird höchstens bis `opus`. Erwähne jede Eskalation mit Grund im Abschlussbericht.

## Designsprache

Die Karte orientiert sich an Apples Human Interface Guidelines (Klarheit, Zurückhaltung, Tiefe).
Verbindlich: `docs/design/apple-design-principles.md` und ADR 0002. Kurzfassung: Systemschrift,
semantische Tokens statt Hex-Werten, gruppierte Listen, Touch-Ziele ≥ 44 px, Materialien sparsam,
kurze federnde Animationen, Hell/Dunkel gleichwertig. Keine Apple-Assets oder -Marken verwenden.
Die Karte bleibt theme-konform (HA-Variablen) und übernimmt nur die Prinzipien.

## Befehle

```bash
pnpm install            # Abhängigkeiten
pnpm dev                # Karte im Watch-Modus bauen
pnpm test               # Skript-, Unit- und Komponententests (node:test + Vitest)
pnpm test:e2e           # Playwright (baut vorher)
pnpm lint / lint:fix    # Biome
pnpm check              # lint + typecheck + test + build (vor jedem Commit)
pnpm deploy:dev         # Karte bauen und in die lokale Dev-HA kopieren
pnpm ha:up / ha:down    # lokale Home-Assistant-Testinstanz (Docker)
pnpm test:ha            # E2E gegen die laufende Dev-HA (braucht .env.local, siehe .env.example)
```

**Nur eine Dev-HA auf Port 8123:** Läuft noch eine andere Instanz (z. B. der Container
`sf-homeassistant` aus dem früheren Monorepo), diese vor `pnpm ha:up` stoppen.

## Stack

- **Sprache:** TypeScript (strict), Node 22, pnpm
- **Karte:** Lit + TypeScript, Build als einzelne ES-Moduldatei mit Vite, Tests mit Vitest
- **E2E:** Playwright (`e2e/`, mit Test-Harness) und gegen echtes Home Assistant (`e2e-ha/`)
- **Qualität:** Biome (Lint + Format)
- Neue Abhängigkeiten nur mit Begründung (bei größeren per ADR).

## Sparsam arbeiten
- **Kurze Berichte:** Agenten berichten in höchstens 15 Zeilen (Ergebnis, Befunde, Status). Ausführliches
  gehört in Dateien (Spec, ADR, Tests) oder wird nur auf Nachfrage geliefert. Kein Wiederholen von Code
  oder Testausgaben im Bericht.
- **Gezielt testen:** Während der Arbeit nur die betroffene Testdatei ausführen, z. B.
  `pnpm exec vitest run src/<datei>.test.ts` bzw. `node --test scripts/<datei>.test.mjs`. `pnpm check`
  läuft einmal am Ende des Schritts. Testausgaben nicht vollständig zitieren, nur Fehlschläge.
- **Gezielt lesen:** Nur Dateien öffnen, die für den Auftrag nötig sind; Spec und ADR gezielt nach der
  betroffenen AC durchsuchen statt komplett zu lesen, wenn sie lang sind.

## Qualitätsregeln

- Kein Produktivcode ohne vorher fehlschlagenden Test.
- Tests prüfen Verhalten, nicht Implementierungsdetails. Keine Snapshot-Tests als Ersatz für Assertions.
- Kein `any`, keine auskommentierten Codeblöcke, keine TODOs ohne Issue.
- Barrierefreiheit ist Pflicht: Kontrast, Tastaturbedienung, Labels, `prefers-reduced-motion`.
- UI: Design-Tokens statt Hartkodiertes, mobil zuerst, Light/Dark, klare Leerzustände,
  Ladezustände und Fehlerzustände; Review-Checkliste im Design-Leitfaden.
- HA-Karte: nutzt `--primary-color`, `--card-background-color` & Co. (Theme-fähig), liefert
  `getConfigElement`/`getStubConfig`, registriert sich in `window.customCards`, validiert die Config
  mit verständlichen Fehlermeldungen.

## Was du nicht tust
- Keine Dateien über die Shell anlegen oder ändern (`cat >`, `echo >`, `sed -i` …). Immer die Werkzeuge
  Write/Edit verwenden, damit Formatierung, Änderungsverlauf und Review greifen.
- Keine Secrets committen, keine echten HA-Tokens in Tests, Logs oder Berichten (`.env.local` bleibt lokal).
- Keine Architekturentscheidung ohne ADR.
- Keine Features außerhalb der Spec. Neue Ideen → Spec ergänzen oder Issue anlegen.
