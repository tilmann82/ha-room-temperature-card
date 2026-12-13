// Tests for scripts/verify-release-tag.mjs (ADR 0005, option 3A, increment 4).
// Run with: node --test scripts/verify-release-tag.test.mjs
//
// Interface the implementer must provide (derived from scripts/parse-card-tag.mjs of the monorepo,
// reduced to what the ADR requires: pattern ^v(\d+\.\d+\.\d+)$ and equality with package.json version):
//   - Module export: verifyReleaseTag(tag: string, { repoRoot: string }) => { version: string }
//     Throws an Error with a descriptive message for: tag not matching the pattern, missing
//     package.json, invalid JSON, missing version field, or version mismatch (message names both versions).
//     package.json is read from <repoRoot>/package.json.
//   - CLI: node scripts/verify-release-tag.mjs <tag> [--repo-root <dir>]
//     Success: prints exactly "version=<x.y.z>\n" to stdout, exit code 0 (suitable for $GITHUB_OUTPUT).
//     Failure: message on stderr, nothing on stdout, exit code 1. A missing tag argument is a failure.
//     Without --repo-root the repo root is the parent directory of scripts/.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { verifyReleaseTag } from "./verify-release-tag.mjs";

const script = join(dirname(fileURLToPath(import.meta.url)), "verify-release-tag.mjs");
let repoRoot;
let emptyRoot;
let noVersionRoot;
let badJsonRoot;

const makeRoot = (packageJson) => {
  const root = mkdtempSync(join(tmpdir(), "verify-release-tag-"));
  if (packageJson !== undefined) {
    writeFileSync(join(root, "package.json"), packageJson);
  }
  return root;
};

before(() => {
  repoRoot = makeRoot(JSON.stringify({ name: "x", version: "1.2.3" }));
  emptyRoot = makeRoot();
  noVersionRoot = makeRoot(JSON.stringify({ name: "x" }));
  badJsonRoot = makeRoot("{ not valid json");
});

describe("verifyReleaseTag", () => {
  it("returns the version for a valid tag that matches package.json", () => {
    assert.deepEqual(verifyReleaseTag("v1.2.3", { repoRoot }), { version: "1.2.3" });
  });

  it("accepts multi-digit version parts", () => {
    const root = makeRoot(JSON.stringify({ version: "10.20.30" }));

    assert.deepEqual(verifyReleaseTag("v10.20.30", { repoRoot: root }), { version: "10.20.30" });
  });

  it("rejects a version that differs from package.json and names both versions", () => {
    assert.throws(
      () => verifyReleaseTag("v1.2.4", { repoRoot }),
      /1\.2\.4[\s\S]*1\.2\.3|1\.2\.3[\s\S]*1\.2\.4/,
    );
  });

  it("rejects a package.json that is missing", () => {
    assert.throws(() => verifyReleaseTag("v1.2.3", { repoRoot: emptyRoot }), /package\.json/);
  });

  it("rejects a package.json without a version field", () => {
    assert.throws(() => verifyReleaseTag("v1.2.3", { repoRoot: noVersionRoot }), /version/i);
  });

  it("rejects a package.json with invalid JSON", () => {
    assert.throws(() => verifyReleaseTag("v1.2.3", { repoRoot: badJsonRoot }), /json/i);
  });

  for (const [label, tag] of [
    ["empty tag", ""],
    ["missing v prefix", "1.2.3"],
    ["monorepo card prefix", "card-room-temperature-v1.2.3"],
    ["uppercase V", "V1.2.3"],
    ["double v", "vv1.2.3"],
    ["only major and minor", "v1.2"],
    ["four version parts", "v1.2.3.4"],
    ["pre-release suffix", "v1.2.3-rc.1"],
    ["build metadata", "v1.2.3+build.5"],
    ["leading text", "xv1.2.3"],
    ["trailing text", "v1.2.3x"],
    ["non-numeric part", "v1.x.3"],
    ["whitespace", "v1.2.3 "],
    ["semicolon", "v1.2.3;id"],
    ["command substitution", "v$(id).2.3"],
    ["backtick", "v1.2.`id`"],
    ["path traversal", "v../../1.2.3"],
    ["newline injection", "v1.2.3\nversion=9.9.9"],
  ]) {
    it(`rejects an invalid tag: ${label}`, () => {
      assert.throws(() => verifyReleaseTag(tag, { repoRoot }), /tag/i);
    });
  }
});

describe("verify-release-tag CLI", () => {
  const run = (...args) =>
    execFileSync("node", [script, ...args], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });

  it("prints exactly version=<x.y.z> for a valid tag", () => {
    assert.equal(run("v1.2.3", "--repo-root", repoRoot), "version=1.2.3\n");
  });

  it("exits with code 1, a message on stderr and no stdout for an invalid tag", () => {
    assert.throws(
      () => run("v1.2.3-rc.1", "--repo-root", repoRoot),
      (error) => error.status === 1 && /tag/i.test(String(error.stderr)) && error.stdout === "",
    );
  });

  it("exits with code 1 and names both versions for a version conflict", () => {
    assert.throws(
      () => run("v9.9.9", "--repo-root", repoRoot),
      (error) => error.status === 1 && /9\.9\.9/.test(error.stderr) && /1\.2\.3/.test(error.stderr),
    );
  });

  it("exits with code 1 when the tag argument is missing", () => {
    assert.throws(
      () => run("--repo-root", repoRoot),
      (error) => error.status === 1 && /tag/i.test(String(error.stderr)),
    );
  });

  it("exits with code 1 when package.json is missing", () => {
    assert.throws(
      () => run("v1.2.3", "--repo-root", emptyRoot),
      (error) => error.status === 1 && /package\.json/.test(String(error.stderr)),
    );
  });

  it("uses the parent directory of scripts/ as default repo root (matches the real package.json)", () => {
    const rootPackage = JSON.parse(
      execFileSync("node", ["-p", "JSON.stringify(require('../package.json'))"], {
        cwd: dirname(script),
        encoding: "utf8",
      }),
    );

    assert.equal(run(`v${rootPackage.version}`), `version=${rootPackage.version}\n`);
  });
});
