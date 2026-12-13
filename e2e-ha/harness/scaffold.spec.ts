import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, type PlaywrightTestConfig, test } from "@playwright/test";
import { PACKAGE_DIR, REPO_ROOT } from "./paths";

// Harness tests for the scaffold: AC-13 (sequential run), configuration for AC-16 (no trace, video
// or HTML report), AC-18 (ignored output folder) and the pinned image (ADR 0004, decisions 1A, 6A).

async function loadHaConfig(): Promise<PlaywrightTestConfig> {
  const url = pathToFileURL(join(PACKAGE_DIR, "playwright.ha.config.ts")).href;
  const loaded = (await import(url)) as { default: PlaywrightTestConfig };
  return loaded.default;
}

test.describe("AC-13: tests run one after another", () => {
  test("AC-13: HA config uses a single worker", async () => {
    const config = await loadHaConfig();

    expect(config.workers).toBe(1);
  });

  test("AC-13: HA config disables fully parallel mode", async () => {
    const config = await loadHaConfig();

    expect(config.fullyParallel).toBe(false);
  });

  test("AC-13: HA config does not retry failed tests", async () => {
    const config = await loadHaConfig();

    expect(config.retries).toBe(0);
  });
});

test.describe("AC-1: HA config is separate from the standard config", () => {
  test("AC-1: HA config reads tests from e2e-ha", async () => {
    const config = await loadHaConfig();

    expect(config.testDir).toBe("e2e-ha");
  });

  test("AC-1: HA config has a project named harness", async () => {
    const config = await loadHaConfig();

    expect((config.projects ?? []).map((project) => project.name)).toContain("harness");
  });
});

test.describe("AC-16: configuration produces no trace, video or HTML report", () => {
  test("AC-16: trace is off", async () => {
    const config = await loadHaConfig();

    expect(config.use?.trace).toBe("off");
  });

  test("AC-16: video is off", async () => {
    const config = await loadHaConfig();

    expect(config.use?.video).toBe("off");
  });

  test("AC-16: no project turns trace or video on", async () => {
    const config = await loadHaConfig();

    const overrides = (config.projects ?? []).flatMap((project) => [
      project.use?.trace ?? "off",
      project.use?.video ?? "off",
    ]);

    expect(overrides.every((value) => value === "off")).toBe(true);
  });

  test("AC-16: reporter is set and has no html reporter", async () => {
    const config = await loadHaConfig();

    expect(config.reporter).toBeDefined();
    expect(JSON.stringify(config.reporter)).not.toMatch(/html/i);
  });

  test("AC-16: output goes to ha-e2e-results", async () => {
    const config = await loadHaConfig();

    expect(config.outputDir).toMatch(/^(\.\/)?ha-e2e-results(\/|$)/);
  });
});

test.describe("AC-18: output folder is ignored by git", () => {
  test("AC-18: ha-e2e-results is ignored by git", () => {
    const result = spawnSync("git", ["check-ignore", "-q", "ha-e2e-results/artifacts/x.png"], {
      cwd: REPO_ROOT,
      encoding: "utf8",
    });

    expect(result.status).toBe(0);
  });
});

test.describe("AC-2/AC-15: .env.example documents the variables without values", () => {
  const examplePath = join(REPO_ROOT, ".env.example");

  function assignments(): Array<[string, string]> {
    return readFileSync(examplePath, "utf8")
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line !== "" && !line.startsWith("#"))
      .map((line): [string, string] => {
        const index = line.indexOf("=");
        return index === -1 ? [line, ""] : [line.slice(0, index), line.slice(index + 1)];
      });
  }

  test(".env.example exists in the repo root", () => {
    expect(existsSync(examplePath)).toBe(true);
  });

  test(".env.example lists exactly HA_E2E_URL and HA_E2E_TOKEN", () => {
    expect(assignments().map(([name]) => name)).toEqual(["HA_E2E_URL", "HA_E2E_TOKEN"]);
  });

  test(".env.example has no values", () => {
    expect(assignments().map(([, value]) => value)).toEqual(["", ""]);
  });
});

test.describe("AC-8/AC-9: the setup project has its own timeout for deploy:dev", () => {
  // The setup runs `pnpm run deploy:dev` (vite build), which does not fit into the 30 s default.
  test("AC-9: the project ha-setup has a timeout of at least 120 s", async () => {
    const config = await loadHaConfig();

    const setup = (config.projects ?? []).find((project) => project.name === "ha-setup");

    expect(setup?.timeout ?? 0).toBeGreaterThanOrEqual(120_000);
  });

  test("AC-9: the timeout stays a per-project value, the default is not raised", async () => {
    const config = await loadHaConfig();

    expect(config.timeout ?? 30_000).toBeLessThanOrEqual(30_000);
  });
});

test.describe("Image of the dev instance is pinned (ADR 0004, decision 6A)", () => {
  const compose = () =>
    readFileSync(join(REPO_ROOT, "dev", "homeassistant", "docker-compose.yml"), "utf8");

  test("docker-compose uses the pinned Home Assistant tag 2026.12.2", () => {
    expect(compose()).toMatch(
      /^\s*image:\s*ghcr\.io\/home-assistant\/home-assistant:2026\.12\.2\s*$/m,
    );
  });

  test("docker-compose does not use the stable tag", () => {
    expect(compose()).not.toContain(":stable");
  });
});
