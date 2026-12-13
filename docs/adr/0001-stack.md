# ADR 0001: Basis-Stack der Software Factory

> **Herkunft:** Übernommen aus Software Factory; Aussagen zu Webapps/Monorepo gelten hier nicht.
> Maßgeblich für dieses Repo ist ADR 0005.

- **Status:** Akzeptiert
- **Datum:** 2026-12-12

## Kontext

Die Factory soll Webapps und Home-Assistant-Karten testgetrieben und mit moderner Oberfläche
hervorbringen, bedient ausschließlich über Claude Code.

## Entscheidung

- **Monorepo** mit pnpm-Workspaces: ein Toolchain-Stand, geteilte Konfiguration, atomare Änderungen.
- **TypeScript strict** überall – gibt Agenten und Compiler ein enges Sicherheitsnetz.
- **Webapps:** Vite + React + Tailwind CSS v4. Breites Ökosystem, schnelle Feedbackzyklen.
- **HA-Karten:** Lit. Das ist der Standard im HA-Frontend, kleine Bundles, Web Components laufen
  ohne zusätzliche Laufzeit im Dashboard.
- **Tests:** Vitest (Unit/Komponente), Playwright (E2E). Testen vor Implementierung ist Pflicht.
- **Lint/Format:** Biome – ein Tool, schnell, wenig Konfiguration.

## Konsequenzen

- Karten und Webapps teilen Tooling, aber keine Laufzeit-Abhängigkeiten (React nie in Karten).
- Für HACS-Veröffentlichung muss eine Karte in ein eigenes Repo ausgekoppelt werden, weil HACS
  ein Plugin pro Repository erwartet. Interim: GitHub-Release-Asset über `release-card.yml`.
- Neue Frameworks (z. B. Svelte, Next.js) benötigen einen eigenen ADR.
