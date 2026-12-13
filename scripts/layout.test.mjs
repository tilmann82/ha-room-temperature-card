// Layout tests for increment 1 of ADR 0005 (standalone card repo, layout 1A).
// Run with: node --test scripts/layout.test.mjs
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const path = (...parts) => join(ROOT, ...parts);
const read = (...parts) => readFileSync(path(...parts), "utf8");
const readPackage = () => JSON.parse(read("package.json"));
const gitignoreLines = () =>
  read(".gitignore")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "" && !line.startsWith("#"));

describe("repo layout: no monorepo leftovers", () => {
  it("has no pnpm-workspace.yaml", () => {
    assert.equal(existsSync(path("pnpm-workspace.yaml")), false);
  });

  it("has no tsconfig.base.json", () => {
    assert.equal(existsSync(path("tsconfig.base.json")), false);
  });

  for (const directory of ["cards", "apps", "packages"]) {
    it(`has no ${directory}/ directory`, () => {
      assert.equal(existsSync(path(directory)), false);
    });
  }

  it("does not extend a base tsconfig", () => {
    const tsconfig = JSON.parse(read("tsconfig.json"));

    assert.equal(tsconfig.extends, undefined);
  });
});

describe("repo layout: card sources at the repo root", () => {
  for (const file of [
    "src/index.ts",
    "src/room-temperature-card.ts",
    "src/config.ts",
    "src/display.ts",
    "src/types.ts",
    "vite.config.ts",
    "tsconfig.json",
    "biome.json",
    ".nvmrc",
  ]) {
    it(`contains ${file}`, () => {
      assert.equal(existsSync(path(file)) && statSync(path(file)).isFile(), true);
    });
  }

  it("builds the card to dist/room-temperature-card.js (configured in vite.config.ts)", () => {
    const config = read("vite.config.ts");

    assert.match(config, /fileName:\s*\(\)\s*=>\s*["']room-temperature-card\.js["']/);
    assert.match(config, /entry:\s*["']src\/index\.ts["']/);
  });
});

describe("package.json", () => {
  it("is named like the new repo", () => {
    assert.equal(readPackage().name, "ha-room-temperature-card");
  });

  it("uses the MIT license", () => {
    assert.equal(readPackage().license, "MIT");
  });

  it("is an ES module package", () => {
    assert.equal(readPackage().type, "module");
  });

  it("is private and has a valid semver version", () => {
    const pkg = readPackage();

    assert.equal(pkg.private, true);
    assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
  });

  it("depends at runtime only on lit", () => {
    assert.deepEqual(Object.keys(readPackage().dependencies ?? {}), ["lit"]);
  });

  it("declares biome as dev dependency", () => {
    assert.ok(readPackage().devDependencies?.["@biomejs/biome"]);
  });

  for (const script of ["check", "test", "test:e2e", "typecheck", "lint", "build"]) {
    it(`defines the script ${script}`, () => {
      assert.equal(typeof readPackage().scripts?.[script], "string");
    });
  }

  it("runs the node tests in scripts/ and vitest in the test script", () => {
    const commands = (readPackage().scripts?.test ?? "").split("&&").map((part) => part.trim());

    assert.ok(commands.some((command) => command.startsWith("node --test")));
    assert.ok(commands.some((command) => command.startsWith("vitest run")));
  });

  it("declares the package manager as pnpm@<semver>", () => {
    assert.match(readPackage().packageManager ?? "", /^pnpm@\d+\.\d+\.\d+$/);
  });

  it("pins biome to an exact version (no ^ or ~)", () => {
    const version = readPackage().devDependencies?.["@biomejs/biome"] ?? "";

    assert.match(version, /^\d+\.\d+\.\d+$/);
  });

  it("builds before running playwright in test:e2e", () => {
    const e2e = readPackage().scripts?.["test:e2e"] ?? "";

    assert.match(e2e, /vite build.*playwright test/);
  });

  it("composes check from lint, typecheck, test and build", () => {
    const check = readPackage().scripts?.check ?? "";

    for (const step of ["lint", "typecheck", "test", "build"]) {
      assert.match(check, new RegExp(step));
    }
  });

  it("does not reference workspace paths in scripts", () => {
    const scripts = JSON.stringify(readPackage().scripts ?? {});

    assert.doesNotMatch(scripts, /\.\.\//);
    assert.doesNotMatch(scripts, /--filter/);
  });
});

describe(".gitignore", () => {
  for (const entry of [
    "dist/",
    "node_modules/",
    ".env",
    ".env.*",
    "!.env.example",
    "dev/homeassistant/config/*",
    "ha-e2e-results/",
  ]) {
    it(`contains ${entry}`, () => {
      assert.ok(gitignoreLines().includes(entry));
    });
  }

  it("does not keep the monorepo path of the HA results", () => {
    assert.ok(!gitignoreLines().some((line) => line.startsWith("cards/")));
  });
});

// ALLOWLIST: the single place to extend when later increments add files or directories.
const ALLOWED_DIRECTORIES = [
  "src/",
  "e2e/",
  "e2e-ha/",
  "test-support/",
  "scripts/",
  ".claude/",
  "docs/",
  "docs/images/",
  ".github/ISSUE_TEMPLATE/",
  ".github/workflows/",
  "dev/homeassistant/docker-compose.yml",
  "dev/homeassistant/config/.gitkeep",
  "dev/homeassistant/config/configuration.yaml",
];
const ALLOWED_ROOT_FILES = [
  "package.json",
  "pnpm-lock.yaml",
  "tsconfig.json",
  "biome.json",
  "vite.config.ts",
  "playwright.config.ts",
  "playwright.ha.config.ts",
  ".env.example",
  ".gitignore",
  ".nvmrc",
  "CLAUDE.md",
  "README.md",
  "LICENSE",
  ".github/PULL_REQUEST_TEMPLATE.md",
  ".github/dependabot.yml",
  "hacs.json",
];
const isAllowedPath = (file) =>
  ALLOWED_ROOT_FILES.includes(file) ||
  ALLOWED_DIRECTORIES.some((directory) => file.startsWith(directory));

// Files that are tracked or would be added by `git add .` (ignored files excluded),
// so the result does not depend on leftovers like test-results/ in the working directory.
// Requires the repo to be a Git repository (`git ls-files` fails outside of one).
const trackableFiles = () =>
  execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], {
    cwd: ROOT,
    encoding: "utf8",
  })
    .split("\n")
    .filter((line) => line !== "");

describe("copy allowlist: no secrets or runtime data", () => {
  for (const entry of [
    ".env",
    ".env.local",
    ".storage",
    "test-results",
    "ha-e2e-results",
    "dist",
    "node_modules",
    "playwright-report",
    "coverage",
  ]) {
    it(`does not track ${entry}`, () => {
      const offending = trackableFiles().filter(
        (file) => file === entry || file.startsWith(`${entry}/`),
      );

      assert.deepEqual(offending, []);
    });
  }

  for (const entry of ["test-results/", "playwright-report/", "coverage/"]) {
    it(`ignores ${entry} in .gitignore`, () => {
      assert.ok(gitignoreLines().includes(entry));
    });
  }

  it("contains no JWT-like token in any trackable file except the lockfile", () => {
    const offending = trackableFiles()
      .filter((file) => file !== "pnpm-lock.yaml")
      .filter((file) => /eyJ[A-Za-z0-9_-]{10,}/.test(read(file)));

    assert.deepEqual(offending, []);
  });

  it("tracks only files that match the allowlist", () => {
    const unexpected = trackableFiles().filter((file) => !isAllowedPath(file));

    assert.deepEqual(unexpected, []);
  });

  it("rejects an unexpected file such as secrets.json (allowlist sanity check)", () => {
    assert.equal(isAllowedPath("secrets.json"), false);
    assert.equal(isAllowedPath("src/config.ts"), true);
  });

  it("allows README screenshots in docs/images/", () => {
    assert.equal(isAllowedPath("docs/images/room-temperature-card.png"), true);
  });
});
