# ADR 0005: Eigenständiges Karten-Repo `ha-room-temperature-card` für HACS/Marketplace

> **Herkunft:** Entscheidung aus dem Software-Factory-Monorepo, hier unverändert übernommen.
> Die Pfade beziehen sich teils noch auf dieses Monorepo.

- **Status:** Akzeptiert
- **Datum:** 2026-12-13
- **Spec:** keine eigene Spec (vom Menschen bestätigt: Umzug ohne neue Funktion; die Karten-Spec wird
  mitkopiert). Bezug: docs/specs/room-temperature-card.md (Release-Artefakt),
  docs/specs/room-temperature-card-ha-e2e.md (E2E-Layer), ADR 0001 (Konsequenz „Für HACS muss eine
  Karte in ein eigenes Repo“), ADR 0003, ADR 0004. Die Prüfkriterien der Inkremente unten ersetzen
  Akzeptanzkriterien.

## Kontext

Die Raumtemperatur-Karte (`cards/room-temperature/`, Release `card-room-temperature-v0.1.0`) soll
sich direkt in Home Assistant einbinden lassen: als benutzerdefiniertes Repository in HACS,
Kategorie „Dashboard“ (Backend-Name `plugin`). ADR 0001 hält fest, dass HACS ein Plugin pro
Repository erwartet; das Monorepo erfüllt das nicht.

Vorgaben des Menschen (nicht mehr offen):

- Neues Repo `ha-room-temperature-card`, lokal unter
  `<Wurzel des Monorepos>/../ha-room-temperature-card` (Nachbarverzeichnis), **öffentlich**.
- **Frischer Start** ohne Git-Historie (Kopie, kein `git subtree split`/`filter-repo`).
- Mitgenommen wird alles, was die Karte trägt: Karte, Unit-/Komponenten-/Fixture-Tests, der
  komplette HA-E2E-Layer (`e2e-ha/`, `playwright.ha.config.ts`, Dev-HA mit `docker-compose.yml` und
  Demo-Entitäten), Release-Workflow, relevante Specs, ADRs und Designleitfaden.

### Befund HACS-Dokumentation (Stand 2026-12-13, hacs.xyz)

- **Plugin/Dashboard** (`/docs/publish/plugin/`): `.js`-Dateien unter `dist/` oder im Wurzelverzeichnis;
  eine `.js`-Datei muss wie das Repo heißen (Ausnahme nur für Präfix `lovelace-`). Suchreihenfolge:
  1. `dist/` im Default-Branch, 2. neuestes Release, 3. Wurzelverzeichnis. HACS lädt alle `.js`
  der ersten Fundstelle. Mit Releases bietet HACS die letzten 5 Releases und den Default-Branch an.
- **Allgemein** (`/docs/publish/start/`): nur öffentliche GitHub-Repos; Repo-**Beschreibung** und
  **Topics** sind Pflicht, README mit Nutzungshinweisen Pflicht. `hacs.json` im Wurzelverzeichnis mit
  `name` (Pflicht) und optional `filename` („only applies to single item types (plugin, …)“),
  `hide_default_branch`, `homeassistant` (Mindestversion), `hacs`, `country`, `content_in_root`.
  `zip_release` nur für Integrationen. Version = Tag-Name des neuesten **veröffentlichten Release**;
  ein Tag allein genügt nicht.
- **Validierung** (`/docs/publish/action/`): `hacs/action` mit `category: plugin` und optional
  `ignore` (u. a. `archived`, `brands`, `description`, `hacsjson`, `images`, `information`,
  `issues`, `license`, `topics`). Beispiel-Workflow: `push`, `pull_request`, täglicher Cron,
  `permissions: {}`. Doku empfiehlt Pinning plus Dependabot.
- **Lizenz** (`/docs/publish/include/`): eine von GitHub erkannte, OSI-anerkannte Lizenz; die
  `license`-Prüfung der Action schlägt sonst fehl.
- **Marketplace**: Ab Home Assistant 2026.11 ist HACS als „Marketplace“ eingebaut (gleicher Katalog,
  gleiches `hacs.json`, benutzerdefinierte Repositories weiter möglich, `hacs.json` für manuell
  hinzugefügte Repos nötig). Dashboard-Ressourcen liegen jetzt unter `/local/community/`. Unsere
  Dev-Instanz (2026.12.2) hat den Marketplace bereits; das Einbinden lässt sich dort von Hand prüfen.

### Befund im Monorepo (gezielt geprüft)

- `cards/room-temperature/package.json`: `private`, `lit` als einzige Laufzeitabhängigkeit,
  `deploy:dev` ruft `../../scripts/deploy-card.mjs`, `test:ha` = `node e2e-ha/run.mjs`.
- `vite.config.ts` baut `dist/room-temperature-card.js` (Name ≠ Repo-Name).
- Relative Monorepo-Pfade: `tsconfig.json` (`extends ../../tsconfig.base.json`),
  `e2e-ha/run.mjs` (`REPO_ROOT`, `.env.local`, `dev/homeassistant/config/www/cards/` je `../../../`),
  `e2e-ha/harness/paths.ts` (`REPO_ROOT = ../../../../`), `harness/scaffold.spec.ts`
  (`git check-ignore cards/room-temperature/ha-e2e-results/…`, `.env.example`, `docker-compose.yml`),
  `harness/entry-point.spec.ts` (liest Root-`package.json` und `.github/workflows/ci.yml`),
  `harness/run-startup.spec.ts` (kopiert den Runner „drei Ebenen tief“). Ressource-URL
  `/local/cards/room-temperature-card.js` in `support/desired-state.ts`.
- `release-card.yml` ist gehärtet (SHA-Pins, `permissions: {}` plus Job-`contents: write`,
  `persist-credentials: false`, Tag-/Versionsabgleich über `scripts/parse-card-tag.mjs`, `pnpm check`).
  `ci.yml` und `codeql.yml` sind **nicht** SHA-gepinnt und haben keine expliziten Rechte.
- `docker-compose.yml`: `container_name: sf-homeassistant`, Port 8123.
- `dev/homeassistant/config/` enthält Laufzeitdaten (`.storage/auth`, `auth_provider.homeassistant`,
  `home-assistant_v2.db*`, Logs, `www/cards/…`). Nur `configuration.yaml` und `.gitkeep` sind
  versioniert (`.gitignore`).
- `.claude/settings.json`: Hook `scripts/format-hook.mjs`, Deny für `.env*`, Allow für
  `node scripts/new.mjs`.

Zu entscheiden sind sechs Punkte: Repo-Layout, HACS-Auslieferung samt Release/Tag, Umfang der
Factory-Regeln, Übernahme der Dokumente, Verhältnis zum geplanten Template-Repo, Risiken.

## Optionen

### 1. Repo-Layout

**Option 1A: Karte im Wurzelverzeichnis, ein einziges Paket ohne Workspace.**
Inhalt von `cards/room-temperature/` wandert nach `/`. Root- und Karten-`package.json` werden zu
einer Datei zusammengeführt; `tsconfig.base.json` geht in `tsconfig.json` auf; `pnpm-workspace.yaml`
entfällt. Relative Pfade im E2E-Layer schrumpfen (Repo-Wurzel = Paketverzeichnis).
- **Vorteile:** Erwartbares Layout für ein HACS-Repo und für Fremde, die das Repo öffnen. Ein
  `package.json`, ein `pnpm install`, keine `--filter`-Befehle. `REPO_ROOT` und `PACKAGE_DIR` fallen
  zusammen, die `../../../`-Pfade verschwinden.
- **Nachteile:** Rund acht Stellen im E2E-Layer und dessen Harness-Tests müssen angepasst werden
  (s. Befund). Dateien sind nicht mehr 1:1 mit dem Monorepo vergleichbar.
- **Aufwand:** S–M (mechanisch, aber testgetrieben über die Harness-Tests).
- **Risiken:** Ein übersehener Pfad zeigt ins Leere (z. B. `.env.local` nicht gefunden). Die
  Harness-Tests decken genau diese Pfade ab, also wird der Fehler rot sichtbar.

**Option 1B: Monorepo-Layout beibehalten (`cards/room-temperature/` plus Workspace).**
- **Vorteile:** Kopie ohne Pfadänderung; Dateien bleiben mit dem Monorepo direkt vergleichbar. HACS
  funktioniert trotzdem, weil die Datei als Release-Asset kommt (Layout ist dafür egal).
- **Nachteile:** Workspace für genau ein Paket; zwei `package.json`, `--filter`-Befehle; für
  Außenstehende ungewohnt. Leere Konzepte (`cards/*`, `apps/*`) ohne Zweck.
- **Aufwand:** S.
- **Risiken:** Das Repo wirkt wie ein halbes Monorepo; spätere Beiträge landen an falscher Stelle.

**Option 1C: Kein Kopieren, Monorepo bleibt Quelle; ein Workflow spiegelt Build/Release ins neue
Repo.**
- **Vorteile:** Keine Doppelpflege.
- **Nachteile:** Widerspricht der Vorgabe (eigenständiges Repo, frischer Start); braucht ein
  repoübergreifendes Token (PAT/Deploy-Key) als Secret; Issues und Releases liegen getrennt vom Code.
- **Aufwand:** M. **Risiken:** Secret mit Schreibrecht auf ein öffentliches Repo.
- Verworfen wegen Vorgabe des Menschen; nur zur Vollständigkeit.

### 2. HACS-Auslieferung: Dateiname und Fundstelle

**Option 2A: Release-Asset, `dist/` bleibt ungetrackt, `hacs.json` mit `filename`.**
`hacs.json` = `name`, `filename: "room-temperature-card.js"`, `hide_default_branch: true`,
`homeassistant: <Mindestversion>`. Der Build-Dateiname bleibt.
- **Vorteile:** Keine Build-Artefakte in Git. `filename` ist laut Doku für `plugin` zulässig, daher
  keine Umbenennung nötig: Tests, `deploy:dev`, Ressource-URL `/local/cards/room-temperature-card.js`
  und bestehende manuelle Installationen von v0.1.0 bleiben gültig. `hide_default_branch` verhindert,
  dass jemand den Default-Branch wählt, in dem keine `.js` liegt.
- **Nachteile:** Ohne veröffentlichtes Release findet HACS nichts; die HACS-Validierung kann erst nach
  dem ersten Release grün werden.
- **Aufwand:** S. **Risiken:** Würde jemand `dist/` doch committen, gewinnt `dist/` (Suchreihenfolge 1)
  und HACS liefert einen evtl. veralteten Stand. Gegenmittel: `dist/` bleibt in `.gitignore`.

**Option 2B: Build-Datei in `ha-room-temperature-card.js` umbenennen (Namenskonvention ohne
`filename`).**
- **Vorteile:** Erfüllt die Grundregel ohne Zusatzschlüssel.
- **Nachteile:** Ändert `vite.config.ts`, `deploy.ts`, `desired-state.ts`, Fehlermeldungen,
  Harness-Tests und Ressource-URL; bricht die Ressource bestehender v0.1.0-Installationen.
- **Aufwand:** S–M. **Risiken:** Mehr Diff ohne fachlichen Gewinn.

**Option 2C: `dist/` committen (ohne Releases).**
- **Nachteile:** Build-Artefakte in Git, keine Versionierung für HACS (nur Commit-Hash), Drift
  zwischen Quelle und `dist/`. Verworfen.

### 3. Release-Workflow und Tag-Schema

**Option 3A: Tag `vX.Y.Z`, kleines geprüftes Skript `scripts/verify-release-tag.mjs` (ersetzt
`parse-card-tag.mjs`).**
Das Skript prüft nur Muster `^v(\d+\.\d+\.\d+)$` und Gleichheit mit `package.json`-`version`, gibt
`version=…` aus. Tests mit `node:test` (wie bisher `parse-card-tag.test.mjs`). Workflow
`release.yml`: `on: push: tags: ["v*.*.*"]`, `permissions: {}`, Job `contents: write`, alle Actions
per SHA gepinnt, `persist-credentials: false`, Tag-Prüfung **vor** `pnpm install`, dann
`pnpm install --frozen-lockfile`, `pnpm check`, Release mit Asset `dist/room-temperature-card.js`
(nicht `dist/*.js`), `generate_release_notes: true`, weder Draft noch Pre-Release.
- **Vorteile:** Gleiche Härtungen wie heute, weniger Logik (kein Kartenname, keine Verzeichnissuche).
  HACS zeigt `v0.1.0` als Version. Geprüft durch Unit-Tests statt Shell-Einzeiler.
- **Nachteile:** Ein Skript plus Test bleibt zu pflegen.
- **Aufwand:** S. **Risiken:** gering.

**Option 3B: Versionsabgleich inline im Workflow (Shell/`node -p`).**
- **Vorteile:** Keine Skriptdatei.
- **Nachteile:** Nicht testbar, Tag-Inhalt landet in Shell-Ausdrücken (Injektionsfläche, wenn
  unsauber zitiert). Verworfen.

### 4. Umfang der Factory-Regeln

**Option 4A: Kette und Agenten mitnehmen, Monorepo-Teile streichen.**
Mit: gekürzte `CLAUDE.md` (Ablauf, Modelle/Eskalation, Sparsam arbeiten, Qualitätsregeln,
HA-Kartenregeln, Designkurzfassung, Befehle des Einzelpakets), `.claude/agents/` (alle sechs, Texte zu
`apps/`/`packages/` entfernt), `.claude/commands/` `discover`, `architect`, `tdd`, `spec-review`,
`.claude/settings.json` ohne `node scripts/new.mjs`, mit Format-Hook und `.env*`-Deny,
`scripts/format-hook.mjs`, Plugin-Konfiguration `agent-skills`. Ohne: Webapps, `templates/`,
`packages/`, `scripts/new.mjs`, `new-app`/`new-card`-Befehle, `docs/setup-template-repo.md`.
- **Vorteile:** Weiterarbeit an der Karte folgt derselben Kette (Spec → ADR → TDD → Review).
- **Nachteile:** Regeln existieren zweimal (Drift möglich).
- **Aufwand:** S.

**Option 4B: Nur Code, keine Factory-Regeln.**
- **Vorteile:** Schlankes Repo. **Nachteile:** Künftige Änderungen ohne Spec/ADR/Review-Kette; Agenten
  fehlen. Widerspricht dem Zweck der Factory. Verworfen.

### 5. Übernahme von Specs und ADRs

**Option 5A: Nummern beibehalten, Pfadhinweis statt Umschreiben.**
Übernommen: ADR 0001 (Stack) und 0002 (Designsprache) mit Kopfvermerk „Übernommen aus Software
Factory; Aussagen zu Webapps/Monorepo gelten hier nicht“, ADR 0003 und 0004 unverändert plus
Kopfvermerk „`cards/room-temperature/` entspricht hier dem Repo-Wurzelverzeichnis“, ADR 0005 (dieser)
als Herkunftsentscheidung, beide Specs mit demselben Pfadhinweis, `docs/design/apple-design-principles.md`,
`docs/protokolle/room-temperature-card-manuelle-pruefung.md`, `docs/adr/0000-template.md`,
`docs/specs/_template.md`. Nächster ADR im neuen Repo: 0006.
- **Vorteile:** Alle Verweise „ADR 0003/0004“ in Code-Kommentaren und Tests bleiben gültig, keine
  Änderung am mitgenommenen Code nötig. Dokumente bleiben historisch treu.
- **Nachteile:** Alte Pfade im Fließtext; der Kopfvermerk muss das auflösen.
- **Aufwand:** S.

**Option 5B: Neu nummerieren (0001 = Karte, 0002 = E2E …) und Pfade umschreiben.**
- **Nachteile:** Alle Verweise in Code, Tests und Dokumenten anfassen; großer, fehleranfälliger Diff
  ohne Nutzen. Verworfen.

### 6. Verhältnis zum geplanten Template-Repo

**Option 6A: E2E-Layer hier unverändert (bis auf Pfade) mitnehmen; Generalisierung erst im
Template-Repo.** Das neue Repo ist danach die führende Quelle für die Karte; `cards/room-temperature/`
im Monorepo wird eingefroren (README-Vermerk, keine Features mehr) und dient als Referenz für die
spätere generische Fassung des E2E-Layers.
- **Vorteile:** Kein Umbau „auf Vorrat“; die Generalisierung entsteht, wenn sie wirklich zweimal
  gebraucht wird (Regel: erst bei zweiter Nutzung nach `packages/`).
- **Nachteile:** Bis zur Template-Arbeit existiert der Layer zweimal.

**Option 6B: Jetzt schon generisch machen (Kartenname/Pfade parametrisieren).**
- **Nachteile:** Spekulativ, vergrößert diesen Schritt deutlich, ohne zweiten Anwender. Verworfen.

## Entscheidung

Gewählt: **1A, 2A, 3A, 4A, 5A, 6A.**

Begründung: 1A ergibt das Layout, das HACS-Nutzer und Mitwirkende erwarten, und entfernt die
fehleranfälligen `../../../`-Pfade; die Anpassung ist klein und durch vorhandene Harness-Tests
abgesichert. 2A erfüllt die HACS-Regeln mit einem dokumentierten Schlüssel (`filename`) statt einer
Umbenennung, hält Git frei von Build-Artefakten und bestehende Installationen gültig. 3A behält
alle Härtungen bei und reduziert die Tag-Logik auf das Nötige. 4A–6A übernehmen Prozess und Wissen
ohne Monorepo-Ballast und ohne vorgezogene Abstraktion.

### Zielbild des neuen Repos

```
ha-room-temperature-card/
  src/  test-support/  e2e/  e2e-ha/          # aus cards/room-temperature/
  vite.config.ts  playwright.config.ts  playwright.ha.config.ts
  package.json  tsconfig.json  biome.json  .nvmrc  pnpm-lock.yaml (neu erzeugt)
  hacs.json  README.md (für Nutzer)  LICENSE  .gitignore  .env.example
  scripts/deploy-card.mjs  scripts/format-hook.mjs
  scripts/verify-release-tag.mjs  scripts/verify-release-tag.test.mjs
  dev/homeassistant/docker-compose.yml
  dev/homeassistant/config/configuration.yaml  dev/homeassistant/config/.gitkeep
  docs/specs/…  docs/adr/0000–0005  docs/design/…  docs/protokolle/…
  .github/workflows/ci.yml  codeql.yml  release.yml  validate.yml
  .github/dependabot.yml  .github/ISSUE_TEMPLATE/…  .github/PULL_REQUEST_TEMPLATE.md
  CLAUDE.md  .claude/agents/…  .claude/commands/{discover,architect,tdd,spec-review}.md
  .claude/settings.json
```

### Einzelheiten

- **`package.json` (zusammengeführt):** `name: "ha-room-temperature-card"`, `private: true`,
  `version: "0.1.0"`, `license: "MIT"`, `type: "module"`, `packageManager`, `engines`; Skripte `dev`, `build`,
  `deploy:dev` (`vite build && node scripts/deploy-card.mjs`), `test`
  (`node --test "scripts/*.test.mjs" && vitest run`), `test:watch`, `test:e2e`, `test:ha`,
  `typecheck`, `lint`, `lint:fix`, `audit`, `check` (lint + typecheck + test + build), `ha:up`,
  `ha:down`. `dependencies`: nur `lit`. `devDependencies`: Vereinigung beider Dateien (Biome kommt
  hinzu, nichts Neues).
- **`tsconfig.json`:** Optionen aus `tsconfig.base.json` direkt eingetragen, `include` um `scripts`
  ergänzt, sofern `checkJs` das abdeckt; kein `extends`.
- **`biome.json`:** unverändert bis auf den Tailwind-Parser-Eintrag (entfällt, kein CSS-Tailwind).
- **`.gitignore`:** wie bisher, `cards/room-temperature/ha-e2e-results/` → `ha-e2e-results/`.
- **E2E-Pfade:** `run.mjs` `REPO_ROOT`/`ENV_FILE`/Token-Scan-Verzeichnis von `../../../` auf `../`;
  `harness/paths.ts` `REPO_ROOT` = `PACKAGE_DIR`; `scaffold.spec.ts` prüft
  `ha-e2e-results/artifacts/x.png`; `run-startup.spec.ts` legt die Runner-Kopie passend zur neuen
  Tiefe an; `entry-point.spec.ts` liest eine `package.json` (Prüfung „check/test/test:e2e erreichen
  `test:ha` nicht“ bleibt). Ressource-URL `/local/cards/…` bleibt (Dev-Instanz, nicht Marketplace).
- **Dev-HA:** `container_name` eindeutig (z. B. `rtc-homeassistant`), damit er nicht mit
  `sf-homeassistant` kollidiert; `homeassistant.name` angepasst; Image bleibt 2026.12.2. Port 8123
  bleibt; es läuft immer nur eine der beiden Instanzen (in README vermerken).
- **`hacs.json`:** `{"name": "<deutscher Anzeigename>", "filename": "room-temperature-card.js",
  "hide_default_branch": true, "homeassistant": "2026.12.0"}`; kein `content_in_root`,
  kein `zip_release`. Mindestversion `2026.12.0` ist die einzige geprüfte Version.
- **Sprache:** Nutzer-README und `hacs.json`-`name` auf Deutsch; Kartentexte in HA bleiben wie in
  der Spec.
- **Lizenz:** MIT. Datei `LICENSE` mit MIT-Text im Wurzelverzeichnis; `package.json`
  `license: "MIT"`. **Der Rechteinhaber (Copyright-Zeile) ist noch offen und wird vom Menschen
  eingetragen**; Agenten erfinden keinen Namen, sondern lassen einen deutlich markierten Platzhalter,
  den das Review in Inkrement 3 als offen meldet, bis er ersetzt ist.
- **Erstes Release:** `v0.1.0` (gleicher Stand wie `card-room-temperature-v0.1.0` im Monorepo).
- **CI (`ci.yml`):** wie heute (audit, lint, typecheck, test, build; Job e2e mit Fixture-Tests),
  aber Actions per SHA gepinnt, `permissions: contents: read`, `persist-credentials: false`. Weiterhin
  kein `test:ha` (AC-1 der E2E-Spec).
- **`codeql.yml`:** SHA-gepinnt; Variable-Gate `ENABLE_CODEQL` entfällt, weil das Repo öffentlich ist
  (kostenlos).
- **`validate.yml`:** `hacs/action` per SHA gepinnt, `category: plugin`, `permissions: {}`,
  Auslöser `push`, `pull_request`, wöchentlicher Cron, `workflow_dispatch`. `ignore: brands`
  (gilt nur für Integrationen). Alle anderen Prüfungen aktiv.
- **`dependabot.yml`:** `npm` und `github-actions` im Wurzelverzeichnis (hält SHA-Pins aktuell).
- **Repo-Einstellungen (Mensch, GitHub):** öffentlich, Beschreibung, Topics (Vorschlag:
  `home-assistant`, `hacs`, `lovelace`, `custom-card`, `dashboard`, `temperature`), Issues an.
- **Kopierregel:** Kopiert wird nur nach expliziter Allowlist (Zielbild oben), nie ganze
  Verzeichnisse. Ausgeschlossen: `.env.local` und alle `.env*` außer `.env.example`,
  `node_modules/`, `dist/`, `test-results/`, `ha-e2e-results/`, `.DS_Store`,
  `.claude/settings.local.json`, **alles unter `dev/homeassistant/config/` außer
  `configuration.yaml` und `.gitkeep`** (dort liegen Auth-Daten, Datenbank, Logs). `pnpm-lock.yaml`
  wird im neuen Repo neu erzeugt.

## Konsequenzen

- **Einfacher:** Installation per Marketplace/HACS als benutzerdefiniertes Repository; Updates
  erscheinen in HA als Update-Entität; ein Paket, kurze Befehle.
- **Schwerer:** Zwei Orte mit Karte und E2E-Layer, bis das Monorepo-Original eingefroren und der
  Layer im Template-Repo generalisiert ist. Fehlerbehebungen am E2E-Layer müssen bis dahin bewusst
  in beide Richtungen übertragen werden (oder nur im neuen Repo, wenn das Monorepo-Original
  eingefroren ist).
- **Neue Pflichten:** Lizenzdatei, Nutzer-README, Repo-Beschreibung und Topics, veröffentlichte
  Releases (nicht nur Tags) bei jeder Version, `package.json`-Version vor dem Tag erhöhen.
- **Beobachten:** Änderungen an HACS/Marketplace-Regeln (seit 2026.11 im HA-Core); `validate.yml`
  meldet das per Cron. Neue Dev-Instanz braucht neues Onboarding, Nutzer `e2e` und neues Token in
  einer neuen `.env.local`; das Token des Monorepos wird nicht wiederverwendet.

### Risiken

1. **Leck von Secrets/Laufzeitdaten beim Kopieren** (`.env.local`, `.storage/auth`,
   `auth_provider.homeassistant`, Datenbank, Logs). Gegenmittel: Allowlist-Kopie; vor dem ersten
   Commit `git status --porcelain -uall` gegen die Allowlist abgleichen und nach JWT-Mustern
   (`eyJ`) sowie nach `.storage`/`*.db` suchen; erst dann `git add`. Öffentliches Repo macht ein Leck
   irreversibel (frischer Start schützt nur vor Altlasten der Historie).
2. **HACS-Validierung rot vor dem ersten Release** (kein `.js` auffindbar) oder ohne Beschreibung,
   Topics, Lizenz. Gegenmittel: `validate.yml` erst nach Release v0.1.0 einführen; Einstellungen vorher
   setzen.
3. **`dist/` versehentlich committet** → HACS liefert diesen Stand statt des Release. Gegenmittel:
   `dist/` in `.gitignore`; Review-Checkliste.
4. **Doppelpflege und Drift** zwischen Monorepo und neuem Repo (Karte, E2E-Layer, Regeln).
   Gegenmittel: Monorepo-Original einfrieren (Inkrement 6), neue Repo ist führend.
5. **Pfadfehler im E2E-Layer** (falsches `.env.local`, falsches Scan-Verzeichnis → Token-Suche
   prüft ins Leere). Gegenmittel: Harness-Tests zuerst anpassen (rot), Lauf gegen echte Instanz
   mit Token-Suche als Prüfkriterium.
6. **Container-/Portkonflikt** mit der Monorepo-Instanz. Gegenmittel: eigener `container_name`,
   README-Hinweis.
7. **Tag/Version-Drift** (Tag `v0.1.1`, `package.json` 0.1.0). Gegenmittel: `verify-release-tag.mjs`
   bricht vor dem Build ab.
8. **Supply Chain in Workflows** (`hacs/action` ist eine Docker-Action von Dritten). Gegenmittel:
   SHA-Pin, `permissions: {}`, Dependabot.
   *Restrisiko (akzeptiert):* Der SHA-Pin fixiert nur die `action.yml`; diese startet
   `docker://ghcr.io/hacs/action:main`, dessen Tag sich jederzeit ändern kann. Der ausgeführte Code
   ist damit nicht festgelegt. Wir belassen den Pin bei der Action-SHA, weil der Schaden durch
   `permissions: {}` und fehlende Secrets begrenzt ist und Dependabot die Action weiter aktualisiert.
   Alternative: eigener Schritt mit `docker://ghcr.io/hacs/action@sha256:…` (Image-Digest) fixiert
   den Code, verliert aber die Dependabot-Updates und erfordert manuelles Nachziehen.

## Teststrategie

- **Unit/Komponente (Vitest):** unverändert übernommen; Nachweis über `pnpm check`.
- **Fixture-E2E (Playwright, `e2e/`):** unverändert; läuft in CI.
- **HA-E2E (`e2e-ha/`):** Harness-Tests sind das Sicherheitsnetz für die Pfadumstellung und werden
  zuerst auf das neue Layout angepasst (rot), dann die Pfade im Code (grün). Danach ein voller
  `pnpm test:ha`-Lauf gegen die neue Dev-Instanz inkl. Token-Suche (wie ADR 0004, Nachtrag „Beleg“).
- **Release-Skript:** `node:test` für `verify-release-tag.mjs` (gültiger Tag, falsches Muster,
  Versionskonflikt, fehlende `package.json`).
- **HACS:** `hacs/action` in CI (`validate.yml`).
- **Bewusst nicht automatisiert:** Installation über den Marketplace in der Dev-Instanz
  (benutzerdefiniertes Repository hinzufügen, Karte installieren, Ressource unter
  `/local/community/ha-room-temperature-card/room-temperature-card.js`, Karte rendert). Einmalig von
  Hand mit Protokoll in `docs/protokolle/`; ein automatischer Test bräuchte Netz und GitHub-Zugriff im
  E2E-Lauf. Ebenfalls nicht getestet: Inhalt der Workflows über Strukturtests hinaus (Review prüft
  SHA-Pins und Rechte).

## Umsetzungsreihenfolge

Jedes Inkrement im neuen Repo, Kette `/tdd` → Review. Commits und Push macht der Mensch bzw. das
Hauptgespräch nach Freigabe.

1. **Gerüst, Karte, Unit- und Fixture-Tests** (Layout 1A). Allowlist-Kopie von `src/`,
   `test-support/`, `e2e/`, `vite.config.ts`, `playwright.config.ts`, zusammengeführte
   `package.json`, `tsconfig.json`, `biome.json`, `.nvmrc`, `.gitignore`; `git init -b main`.
   *Prüfkriterium:* `pnpm install` erzeugt neuen Lockfile; `pnpm check` und `pnpm test:e2e` grün;
   `dist/room-temperature-card.js` entsteht; keine `pnpm-workspace.yaml`, kein `tsconfig.base.json`;
   `git status --porcelain -uall` enthält nur Allowlist-Dateien.
2. **HA-E2E-Layer und Dev-HA** (Abschnitte 1A/Einzelheiten „E2E-Pfade“, „Dev-HA“). Kopie von
   `e2e-ha/`, `playwright.ha.config.ts`, `scripts/deploy-card.mjs`, `.env.example`,
   `dev/homeassistant/docker-compose.yml`, `config/configuration.yaml`, `config/.gitkeep`. Erst
   Harness-Tests auf neue Pfade (rot), dann `run.mjs`, `paths.ts`, `deploy:dev`, `.gitignore` (grün).
   *Prüfkriterium:* Harness-Projekt grün; nach neuem Onboarding und neuer `.env.local` voller
   `pnpm test:ha` gegen die neue Instanz grün, Teardown grün; Token-Suche in Log, `ha-e2e-results/`,
   `dist/`, `dev/homeassistant/config/www/cards/`, `test-results/`: 0 Treffer; `git status` zeigt
   nichts aus `dev/homeassistant/config/` außer den zwei versionierten Dateien.
3. **Factory-Regeln und Dokumente** (4A, 5A). Gekürzte `CLAUDE.md`, `.claude/agents`, vier
   Commands, `settings.json`, `scripts/format-hook.mjs`, Specs, ADR 0000–0005 mit Kopfvermerken,
   Designleitfaden, Protokoll, Nutzer-README (Installation per Marketplace/HACS und von Hand,
   Konfiguration, Dev-Hinweise), `LICENSE`, Issue-/PR-Vorlagen.
   *Prüfkriterium:* Suche nach `apps/`, `packages/`, `new:app`, `new:card`, `new.mjs`,
   `templates/` in `CLAUDE.md` und `.claude/` ohne Treffer; Format-Hook formatiert eine bearbeitete
   Datei; `pnpm check` grün; README nennt Ressource-URL und `type: custom:room-temperature-card`.
4. **CI, CodeQL, Release, Tag-Prüfung, `hacs.json`** (2A, 3A). `scripts/verify-release-tag.mjs`
   test-first, `ci.yml`, `codeql.yml`, `release.yml`, `dependabot.yml`, `hacs.json`.
   *Prüfkriterium:* `node --test` grün für gültige/ungültige Tags und Versionskonflikt; alle
   `uses:` mit 40-stelligem SHA plus Versionskommentar; jede Workflow-Datei mit expliziten
   `permissions`; jeder Checkout mit `persist-credentials: false`; `ci.yml` ohne `test:ha`;
   `pnpm check` grün.
5. **Veröffentlichung und HACS-Validierung.** Mensch: öffentliches Repo anlegen, Beschreibung,
   Topics, Issues, Push; CI grün; Tag `v0.1.0` → Release mit Asset `room-temperature-card.js`.
   Danach `validate.yml` einführen.
   *Prüfkriterium:* Release v0.1.0 veröffentlicht (kein Draft/Pre-Release) mit genau einem Asset;
   `validate.yml` grün; Handprüfung in der Dev-Instanz: Marketplace → benutzerdefiniertes
   Repository (Typ Dashboard) → Installation → Karte rendert mit Demo-Sensor; Protokoll in
   `docs/protokolle/`.
6. **Abgrenzung im Monorepo** (6A, Entscheidung 5). Vermerk in `cards/room-temperature/README.md`
   („eingefroren, keine Weiterentwicklung mehr hier, führend ist `ha-room-temperature-card`“) und
   Nachtrag in ADR 0001/0003 dieses Repos.
   *Prüfkriterium:* Vermerk vorhanden, `pnpm check` im Monorepo grün; keine Codeänderung an der Karte.

## Beantwortete Fragen (Entscheidungen des Menschen, 2026-12-13)

1. **Eigene Spec:** nicht nötig. Der ADR mit seinen Prüfkriterien reicht (Umzug ohne neue
   Funktion; die Karten-Spec wird mitkopiert).
2. **Lizenz:** MIT (`LICENSE`, `package.json` `license: "MIT"`). Rechteinhaber noch offen, wird vom
   Menschen eingetragen (siehe Einzelheiten „Lizenz“).
3. **HA-Mindestversion:** `2026.12.0` in `hacs.json`.
4. **Sprache:** README und `hacs.json`-Anzeigename auf Deutsch.
5. **Erstes Release und Monorepo-Original:** `v0.1.0`. Das Original in `cards/room-temperature/`
   wird eingefroren (Hinweis auf das neue Repo, keine Weiterentwicklung mehr dort); umgesetzt in
   Inkrement 6.

## Nachtrag (2026-12-13)

`validate.yml` ist umgesetzt (Inkrement 5); der Erst-Lauf auf GitHub steht aus. Restrisiko zum
Docker-Image der `hacs/action` siehe Risiko 8.
