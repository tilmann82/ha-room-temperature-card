import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { PACKAGE_DIR, REPO_ROOT } from "./paths";

// Harness tests for AC-1 of docs/specs/room-temperature-card-ha-e2e.md (ADR 0004, decision 1A).
// The HA tests must only run through their own command, never through the existing scripts.

type Scripts = Record<string, string | undefined>;

function readScripts(packageJsonPath: string): Scripts {
  const parsed = JSON.parse(readFileSync(packageJsonPath, "utf8")) as { scripts?: Scripts };
  return parsed.scripts ?? {};
}

const cardScripts = readScripts(join(PACKAGE_DIR, "package.json"));

function reachesHa(script: string | undefined): boolean {
  return (script ?? "").includes("test:ha") || (script ?? "").includes("e2e-ha");
}

function listDefaultConfigTests(): string {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([key]) => !key.startsWith("PW_") && !key.startsWith("PLAYWRIGHT_"),
    ),
  );
  const result = spawnSync(
    join(PACKAGE_DIR, "node_modules", ".bin", "playwright"),
    ["test", "--list", "-c", "playwright.config.ts"],
    { cwd: PACKAGE_DIR, env, encoding: "utf8", timeout: 60_000 },
  );
  return `${result.stdout}${result.stderr}`;
}

test.describe("AC-1: HA tests stay out of the standard commands", () => {
  let listing = "";

  test.beforeAll(() => {
    listing = listDefaultConfigTests();
  });

  test("AC-1: default playwright config still lists the fixture tests", () => {
    expect(listing).toContain("room-temperature-card.spec.ts");
  });

  test("AC-1: default playwright config lists no test from e2e-ha", () => {
    expect(listing).not.toContain("e2e-ha");
  });

  test("AC-1: test:ha is a separate script that starts the runner", () => {
    expect(cardScripts["test:ha"]).toBe("node e2e-ha/run.mjs");
  });

  test("AC-1: test:e2e of the card does not reach the HA tests", () => {
    expect(reachesHa(cardScripts["test:e2e"])).toBe(false);
  });

  test("AC-1: test script of the card does not reach the HA tests", () => {
    expect(reachesHa(cardScripts.test)).toBe(false);
  });

  test("AC-1: check script of the card does not reach the HA tests", () => {
    expect(reachesHa(cardScripts.check)).toBe(false);
  });

  test("AC-1: scripts check, test and test:e2e do not reach test:ha", () => {
    const reachingHa = ["check", "test", "test:e2e"].filter((name) => reachesHa(cardScripts[name]));

    expect(reachingHa).toEqual([]);
  });

  test("AC-1: package.json defines deploy:dev, ha:up and ha:down", () => {
    expect(cardScripts["deploy:dev"]).toBe("vite build && node scripts/deploy-card.mjs");
    expect(cardScripts["ha:up"]).toBeDefined();
    expect(cardScripts["ha:down"]).toBeDefined();
  });

  // The CI workflow arrives with a later increment of ADR 0005; the check applies once it exists.
  const workflowPath = join(REPO_ROOT, ".github", "workflows", "ci.yml");
  test("AC-1: CI workflow does not call test:ha", () => {
    test.skip(!existsSync(workflowPath), "ci.yml does not exist yet (ADR 0005, later increment)");
    const workflow = readFileSync(workflowPath, "utf8");

    expect(workflow).not.toMatch(/test:ha|e2e-ha|playwright\.ha\.config/);
  });
});
