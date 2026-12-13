import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { PACKAGE_DIR, REPO_ROOT } from "./paths";

// Harness tests for the layout of the standalone card repo (ADR 0005, "E2E-Pfade" and "Dev-HA"):
// the dev instance must not collide with the monorepo's, the entry scripts exist and only the two
// source files of dev/homeassistant/config/ are versioned.

const read = (...parts: string[]) => readFileSync(join(PACKAGE_DIR, ...parts), "utf8");

function isIgnored(path: string): boolean {
  const result = spawnSync("git", ["check-ignore", "-q", path], {
    cwd: PACKAGE_DIR,
    encoding: "utf8",
  });
  return result.status === 0;
}

test.describe("ADR 0005: package and repo root are the same folder", () => {
  test("REPO_ROOT equals PACKAGE_DIR", () => {
    expect(REPO_ROOT).toBe(PACKAGE_DIR);
  });
});

test.describe("ADR 0005: dev instance does not collide with the monorepo instance", () => {
  test("docker-compose names the container rtc-homeassistant", () => {
    expect(read("dev", "homeassistant", "docker-compose.yml")).toMatch(
      /^\s*container_name:\s*rtc-homeassistant\s*$/m,
    );
  });

  test("docker-compose no longer uses the container name sf-homeassistant", () => {
    expect(read("dev", "homeassistant", "docker-compose.yml")).not.toContain("sf-homeassistant");
  });

  test("configuration.yaml does not keep the monorepo instance name", () => {
    expect(read("dev", "homeassistant", "config", "configuration.yaml")).not.toContain(
      "Software Factory Dev",
    );
  });

  test("configuration.yaml sets a non-empty homeassistant name", () => {
    expect(read("dev", "homeassistant", "config", "configuration.yaml")).toMatch(
      /^homeassistant:\s*\n\s+name:\s*\S+/m,
    );
  });
});

test.describe("ADR 0005: package.json entry scripts", () => {
  const scripts = (JSON.parse(read("package.json")) as { scripts: Record<string, string> }).scripts;

  test("deploy:dev builds and copies the card with the local script", () => {
    expect(scripts["deploy:dev"]).toBe("vite build && node scripts/deploy-card.mjs");
  });

  test("test:ha starts the HA runner", () => {
    expect(scripts["test:ha"]).toBe("node e2e-ha/run.mjs");
  });

  test("ha:up starts the dev compose file detached", () => {
    expect(scripts["ha:up"]).toMatch(
      /docker compose .*dev\/homeassistant\/docker-compose\.yml.* up/,
    );
  });

  test("ha:down stops the dev compose file", () => {
    expect(scripts["ha:down"]).toMatch(
      /docker compose .*dev\/homeassistant\/docker-compose\.yml.* down/,
    );
  });
});

test.describe("ADR 0005: .gitignore and versioned dev files", () => {
  test(".gitignore lists ha-e2e-results/ at the repo root", () => {
    expect(read(".gitignore").split("\n")).toContain("ha-e2e-results/");
  });

  test(".gitignore does not keep the monorepo path of the results folder", () => {
    expect(read(".gitignore")).not.toContain("cards/room-temperature");
  });

  test("dev/homeassistant/config/configuration.yaml exists and is not ignored", () => {
    const path = "dev/homeassistant/config/configuration.yaml";

    expect(existsSync(join(PACKAGE_DIR, path))).toBe(true);
    expect(isIgnored(path)).toBe(false);
  });

  test("dev/homeassistant/config/.gitkeep exists and is not ignored", () => {
    const path = "dev/homeassistant/config/.gitkeep";

    expect(existsSync(join(PACKAGE_DIR, path))).toBe(true);
    expect(isIgnored(path)).toBe(false);
  });

  for (const runtime of [
    "home-assistant_v2.db",
    "home-assistant.log",
    "secrets.yaml",
    ".storage/auth",
    "www/cards/room-temperature-card.js",
  ]) {
    test(`runtime file ${runtime} in dev/homeassistant/config/ is ignored`, () => {
      expect(isIgnored(`dev/homeassistant/config/${runtime}`)).toBe(true);
    });
  }

  test("scripts/deploy-card.mjs and .env.example exist and are not ignored", () => {
    for (const path of ["scripts/deploy-card.mjs", ".env.example"]) {
      expect(existsSync(join(PACKAGE_DIR, path)), path).toBe(true);
      expect(isIgnored(path), path).toBe(false);
    }
  });
});
