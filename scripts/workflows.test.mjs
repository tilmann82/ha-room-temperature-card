// Structure tests for .github/workflows and dependabot.yml (ADR 0005, options 2A/3A, increment 4).
// Line/regex based on purpose: no YAML dependency. Content beyond structure is covered by review.
// Run with: node --test scripts/workflows.test.mjs
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const WORKFLOWS = join(ROOT, ".github", "workflows");
const workflowPath = (name) => join(WORKFLOWS, name);
const readWorkflow = (name) => readFileSync(workflowPath(name), "utf8");
const workflowFiles = () =>
  existsSync(WORKFLOWS) ? readdirSync(WORKFLOWS).filter((file) => /\.ya?ml$/.test(file)) : [];

const stripComments = (text) =>
  text
    .split("\n")
    .filter((line) => !line.trim().startsWith("#"))
    .join("\n");

const usesLines = (text) =>
  text
    .split("\n")
    .filter((line) => /^\s*(-\s+)?uses:\s/.test(line) && !line.trim().startsWith("#"));

// Returns the step block (lines) that contains the given `uses:` line index.
const stepBlock = (lines, usesIndex) => {
  const keyIndent = lines[usesIndex].indexOf("uses:");
  const block = [lines[usesIndex]];
  for (let i = usesIndex + 1; i < lines.length; i++) {
    const indent = lines[i].search(/\S/);
    if (/^\s*- /.test(lines[i]) && indent < keyIndent) break;
    if (lines[i].trim() !== "" && indent !== -1 && indent < keyIndent - 2) break;
    block.push(lines[i]);
  }
  return block;
};

describe("workflow files present", () => {
  for (const file of ["ci.yml", "codeql.yml", "release.yml"]) {
    it(`has .github/workflows/${file}`, () => {
      assert.equal(existsSync(workflowPath(file)), true);
    });
  }

  it("has .github/workflows/validate.yml (increment 5)", () => {
    assert.equal(existsSync(workflowPath("validate.yml")), true);
  });
});

describe("all workflows: hardening", () => {
  it("finds at least four workflow files", () => {
    assert.ok(workflowFiles().length >= 4);
  });

  for (const file of ["ci.yml", "codeql.yml", "release.yml", "validate.yml"]) {
    it(`${file}: every uses: is pinned to a 40-character SHA with a version comment`, () => {
      const uses = usesLines(readWorkflow(file));

      assert.ok(uses.length > 0);
      for (const line of uses) {
        assert.match(
          line,
          /uses:\s+[\w./-]+@[0-9a-f]{40}\s+#\s*v?\d+(\.\d+){0,2}\s*$/,
          `not SHA-pinned with version comment: ${line.trim()}`,
        );
      }
    });

    it(`${file}: declares explicit top-level permissions`, () => {
      assert.match(readWorkflow(file), /^permissions:/m);
    });

    it(`${file}: every checkout sets persist-credentials: false`, () => {
      const lines = readWorkflow(file).split("\n");
      const checkouts = lines
        .map((line, index) => ({ line, index }))
        .filter(({ line }) => /uses:\s+actions\/checkout@/.test(line));

      // validate.yml: the HACS action is a docker action and may run without a checkout.
      if (file !== "validate.yml") assert.ok(checkouts.length > 0);
      for (const { index } of checkouts) {
        assert.ok(
          stepBlock(lines, index).some((line) => /^\s*persist-credentials:\s*false\s*$/.test(line)),
          `checkout at line ${index + 1} lacks persist-credentials: false`,
        );
      }
    });
  }
});

describe("ci.yml", () => {
  const ci = () => stripComments(readWorkflow("ci.yml"));

  it("runs on push to main and on pull requests", () => {
    assert.match(ci(), /^on:[\s\S]*push:[\s\S]*branches:\s*\[main\]/m);
    assert.match(ci(), /^\s+pull_request:/m);
  });

  it("has read-only contents permission at top level", () => {
    assert.match(ci(), /^permissions:\s*\n\s+contents:\s*read\s*$/m);
  });

  it("does not call test:ha or the HA E2E layer", () => {
    assert.doesNotMatch(ci(), /test:ha|e2e-ha|playwright\.ha\.config|docker/);
  });

  for (const [label, pattern] of [
    ["frozen-lockfile install", /run:\s*pnpm install --frozen-lockfile\s*$/m],
    ["audit", /pnpm audit\b/],
    ["lint", /run:\s*pnpm lint\s*$/m],
    ["typecheck", /run:\s*pnpm typecheck\s*$/m],
    ["test", /run:\s*pnpm test\s*$/m],
    ["build", /run:\s*pnpm build\s*$/m],
  ]) {
    it(`runs ${label}`, () => {
      assert.match(ci(), pattern);
    });
  }

  it("has a separate e2e job that runs the Playwright fixture tests", () => {
    assert.match(ci(), /^ {2}e2e:/m);
    assert.match(ci(), /run:\s*pnpm test:e2e\s*$/m);
  });

  it("installs Chromium for Playwright", () => {
    assert.match(ci(), /playwright install[^\n]*chromium/);
  });

  it("does not use monorepo filters", () => {
    assert.doesNotMatch(ci(), /--filter|apps\/|cards\//);
  });
});

describe("release.yml", () => {
  const release = () => stripComments(readWorkflow("release.yml"));

  it("triggers on tags v*.*.* only", () => {
    assert.match(release(), /^on:\s*\n\s+push:\s*\n\s+tags:\s*\[\s*["']v\*\.\*\.\*["']\s*\]/m);
    assert.doesNotMatch(release(), /card-\*/);
  });

  it("has empty top-level permissions", () => {
    assert.match(release(), /^permissions:\s*\{\}\s*$/m);
  });

  it("grants contents: write only in the job", () => {
    const [top, jobs] = release().split(/^jobs:/m);

    assert.doesNotMatch(top, /contents:\s*write/);
    assert.match(jobs, /permissions:\s*\n\s+contents:\s*write/);
  });

  it("passes the tag through env, not inline into a run script", () => {
    assert.match(release(), /^\s+TAG:\s*\$\{\{\s*github\.ref_name\s*\}\}\s*$/m);
    for (const line of release()
      .split("\n")
      .filter((l) => /^\s*(-\s+)?run:/.test(l))) {
      assert.doesNotMatch(line, /\$\{\{/);
    }
  });

  it("verifies the tag with scripts/verify-release-tag.mjs", () => {
    assert.match(release(), /node scripts\/verify-release-tag\.mjs "\$TAG"/);
  });

  it("verifies the tag before pnpm install", () => {
    const text = release();

    assert.ok(text.indexOf("verify-release-tag.mjs") !== -1);
    assert.ok(text.indexOf("verify-release-tag.mjs") < text.indexOf("pnpm install"));
  });

  it("installs with a frozen lockfile and runs pnpm check before releasing", () => {
    const text = release();

    assert.match(text, /run:\s*pnpm install --frozen-lockfile\s*$/m);
    assert.match(text, /run:\s*pnpm check\s*$/m);
    assert.ok(text.indexOf("pnpm check") < text.indexOf("softprops/action-gh-release"));
  });

  it("publishes exactly the asset dist/room-temperature-card.js", () => {
    assert.match(release(), /^\s+files:\s*dist\/room-temperature-card\.js\s*$/m);
    assert.doesNotMatch(release(), /dist\/\*/);
  });

  it("H1: fails the release when the asset file is missing (fail_on_unmatched_files)", () => {
    assert.match(release(), /^\s+fail_on_unmatched_files:\s*true\s*$/m);
  });

  it("generates release notes", () => {
    assert.match(release(), /generate_release_notes:\s*true/);
  });

  it("is neither a draft nor a pre-release", () => {
    assert.doesNotMatch(release(), /draft:\s*true/);
    assert.doesNotMatch(release(), /prerelease:\s*true/);
  });
});

describe("validate.yml", () => {
  const validate = () => stripComments(readWorkflow("validate.yml"));

  it("runs the official hacs/action", () => {
    assert.match(validate(), /uses:\s+hacs\/action@/);
  });

  it("validates category plugin", () => {
    assert.match(validate(), /^\s+category:\s*["']?plugin["']?\s*$/m);
  });

  for (const [label, pattern] of [
    ["push", /^\s+push:/m],
    ["pull_request", /^\s+pull_request:/m],
    ["schedule with a cron entry", /^\s+schedule:\s*\n\s+- cron:\s*["'][^"']+["']/m],
    ["workflow_dispatch", /^\s+workflow_dispatch:/m],
  ]) {
    it(`triggers on ${label}`, () => {
      assert.match(validate(), /^on:/m);
      assert.match(validate(), pattern);
    });
  }

  it("runs the schedule weekly (fixed weekday, other date fields are wildcards)", () => {
    assert.match(validate(), /cron:\s*["']\S+ \S+ \* \* [0-6]["']/);
  });

  it("has empty top-level permissions and grants nothing", () => {
    assert.match(validate(), /^permissions:\s*\{\}\s*$/m);
    assert.doesNotMatch(validate(), /^\s+(contents|pull-requests|issues):\s*(read|write)\b/m);
  });

  it("ignores only the brands check (integration-only)", () => {
    assert.match(validate(), /^\s+ignore:\s*["']?brands["']?\s*$/m);
  });

  it("disables PR comments because permissions are empty", () => {
    assert.match(validate(), /^\s+comment:\s*["']?false["']?\s*$/m);
  });

  it("needs no secret (only the default github.token may be referenced)", () => {
    assert.doesNotMatch(validate(), /secrets\.(?!GITHUB_TOKEN)/);
  });
});

describe("codeql.yml", () => {
  const codeql = () => stripComments(readWorkflow("codeql.yml"));

  it("is not gated by the ENABLE_CODEQL variable", () => {
    assert.doesNotMatch(codeql(), /ENABLE_CODEQL/);
  });

  it("analyzes javascript-typescript with init and analyze", () => {
    assert.match(codeql(), /languages:\s*javascript-typescript/);
    assert.match(codeql(), /github\/codeql-action\/init@/);
    assert.match(codeql(), /github\/codeql-action\/analyze@/);
  });

  it("grants security-events: write and contents: read", () => {
    assert.match(codeql(), /security-events:\s*write/);
    assert.match(codeql(), /contents:\s*read/);
  });
});

describe(".github/dependabot.yml", () => {
  const dependabotPath = join(ROOT, ".github", "dependabot.yml");

  it("exists", () => {
    assert.equal(existsSync(dependabotPath), true);
  });

  for (const ecosystem of ["npm", "github-actions"]) {
    it(`updates ${ecosystem} in the repo root`, () => {
      const text = readFileSync(dependabotPath, "utf8");

      assert.match(
        text,
        new RegExp(
          `package-ecosystem:\\s*${ecosystem}\\s*\\n\\s+directory:\\s*["']?/["']?\\s*$`,
          "m",
        ),
      );
    });
  }
});
