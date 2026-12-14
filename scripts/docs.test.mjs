// Tests for increment 3 of ADR 0005: factory rules and documents in the standalone card repo.
// Run with: node --test scripts/docs.test.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const path = (...parts) => join(ROOT, ...parts);
const read = (...parts) => readFileSync(path(...parts), "utf8");
const isFile = (...parts) => existsSync(path(...parts)) && statSync(path(...parts)).isFile();
const listFiles = (directory) =>
  existsSync(path(directory))
    ? readdirSync(path(directory), { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => join(entry.parentPath, entry.name))
    : [];
const head = (file, lines = 15) => read(file).split("\n").slice(0, lines).join("\n");

describe("factory rules: no monorepo leftovers in CLAUDE.md and .claude/", () => {
  const forbidden = ["apps/", "packages/", "new:app", "new:card", "new.mjs", "templates/"];
  const files = () => [path("CLAUDE.md"), ...listFiles(".claude")];

  it("contains CLAUDE.md and a .claude/ directory", () => {
    assert.equal(isFile("CLAUDE.md"), true);
    assert.ok(listFiles(".claude").length > 0);
  });

  for (const term of forbidden) {
    it(`does not mention ${term}`, () => {
      const offending = files().filter((file) => readFileSync(file, "utf8").includes(term));

      assert.deepEqual(offending, []);
    });
  }
});

describe(".claude/settings.json", () => {
  const settings = () => JSON.parse(read(".claude", "settings.json"));

  it("is valid JSON", () => {
    assert.doesNotThrow(settings);
  });

  it("registers the format hook for Write and Edit", () => {
    const entries = settings().hooks?.PostToolUse ?? [];
    const entry = entries.find((candidate) => /Write/.test(candidate.matcher ?? ""));

    assert.match(entry?.matcher ?? "", /Edit/);
    assert.ok(entry.hooks.some((hook) => /scripts\/format-hook\.mjs/.test(hook.command)));
  });

  const globToRegExp = (glob) =>
    new RegExp(`^${glob.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")}$`);
  const deniedReadPatterns = () =>
    (settings().permissions?.deny ?? [])
      .map((rule) => /^Read\((.*)\)$/.exec(rule)?.[1])
      .filter((pattern) => pattern !== undefined);

  it("denies reading .env, .env.local and .env.*.local", () => {
    const deny = settings().permissions?.deny ?? [];

    assert.ok(deny.includes("Read(./.env)"));
    assert.ok(deny.includes("Read(./.env.local)"));
    assert.ok(deny.includes("Read(./.env.*.local)"));
  });

  it("keeps .env.example readable: no deny rule matches it", () => {
    const matching = deniedReadPatterns().filter((pattern) =>
      globToRegExp(pattern).test("./.env.example"),
    );

    assert.deepEqual(matching, []);
  });

  it("does not deny .env.example by name", () => {
    const deny = settings().permissions?.deny ?? [];

    assert.ok(!deny.some((rule) => rule.includes(".env.example")));
  });

  it("keeps denying force push and rm -rf", () => {
    const deny = settings().permissions?.deny ?? [];

    assert.ok(deny.includes("Bash(git push --force:*)"));
    assert.ok(deny.includes("Bash(rm -rf:*)"));
  });

  it("does not mention new.mjs", () => {
    assert.doesNotMatch(read(".claude", "settings.json"), /new\.mjs/);
  });

  it("enables the plugin agent-skills", () => {
    assert.equal(settings().enabledPlugins?.["agent-skills@addy-agent-skills"], true);
  });
});

describe(".claude agents and commands", () => {
  const names = (directory) =>
    existsSync(path(directory))
      ? readdirSync(path(directory))
          .filter((file) => file.endsWith(".md"))
          .sort()
      : [];

  it("has exactly the 6 agents", () => {
    assert.deepEqual(names(".claude/agents"), [
      "architect.md",
      "implementer.md",
      "requirements-interviewer.md",
      "reviewer.md",
      "test-engineer.md",
      "ui-designer.md",
    ]);
  });

  it("has exactly the 4 commands discover, architect, tdd, spec-review", () => {
    assert.deepEqual(names(".claude/commands"), [
      "architect.md",
      "discover.md",
      "spec-review.md",
      "tdd.md",
    ]);
  });

  for (const command of ["new-app", "new-card"]) {
    it(`has no ${command} command`, () => {
      assert.equal(existsSync(path(".claude", "commands", `${command}.md`)), false);
    });
  }
});

describe("docs: ADRs and specs", () => {
  for (const file of [
    "docs/adr/0000-template.md",
    "docs/adr/0001-stack.md",
    "docs/adr/0002-design-sprache.md",
    "docs/adr/0003-raumtemperatur-karte.md",
    "docs/adr/0004-ha-e2e-tests-raumtemperatur-karte.md",
    "docs/adr/0005-eigenstaendiges-karten-repo-hacs.md",
    "docs/specs/_template.md",
    "docs/specs/room-temperature-card.md",
    "docs/specs/room-temperature-card-ha-e2e.md",
    "docs/design/apple-design-principles.md",
    "docs/protokolle/room-temperature-card-manuelle-pruefung.md",
    "docs/protokolle/hacs-installation-manuelle-pruefung.md",
  ]) {
    it(`contains ${file}`, () => {
      assert.equal(isFile(...file.split("/")), true);
    });
  }

  it("HACS installation protocol references ADR 0005 Inkrement 5 and release v0.1.0", () => {
    const protocol = read("docs/protokolle/hacs-installation-manuelle-pruefung.md");

    assert.match(protocol, /0005-eigenstaendiges-karten-repo-hacs\.md/);
    assert.match(protocol, /Inkrement 5/);
    assert.match(protocol, /v0\.1\.0/);
  });

  for (const file of ["docs/adr/0001-stack.md", "docs/adr/0002-design-sprache.md"]) {
    it(`${file} carries the origin note (Software Factory, web apps/monorepo do not apply)`, () => {
      const top = head(file);

      assert.match(top, /Übernommen aus Software\s+Factory/);
      assert.match(top, /Webapps\/Monorepo gelten hier nicht/);
    });
  }

  for (const file of [
    "docs/adr/0003-raumtemperatur-karte.md",
    "docs/adr/0004-ha-e2e-tests-raumtemperatur-karte.md",
    "docs/specs/room-temperature-card.md",
    "docs/specs/room-temperature-card-ha-e2e.md",
  ]) {
    it(`${file} carries the path note (cards/room-temperature/ is the repo root)`, () => {
      const top = head(file, 20);

      assert.match(top, /cards\/room-temperature\//);
      assert.match(top, /Repo-Wurzelverzeichnis/);
    });
  }
});

describe("README.md (user documentation, German)", () => {
  const readme = () => read("README.md");

  it("exists", () => {
    assert.equal(isFile("README.md"), true);
  });

  it("no longer says the HACS release is still in progress or HACS installation unavailable", () => {
    const text = readme().replace(/\s+/g, " ");

    assert.doesNotMatch(text, /Release ist noch in Arbeit/);
    assert.doesNotMatch(text, /Installation per HACS noch nicht/);
  });

  it("names the resource URL under /local/cards/", () => {
    assert.match(readme(), /\/local\/cards\/room-temperature-card\.js/);
  });

  it("names the card type custom:room-temperature-card", () => {
    assert.match(readme(), /type:\s*custom:room-temperature-card/);
  });

  describe("Karten-Spec AC-52/AC-53: release v1.1.0 (ADR 0006)", () => {
    const yamlBlocks = () => [...readme().matchAll(/```yaml\n([\s\S]*?)```/g)].map((m) => m[1]);

    it("AC-53: README names Raumklima-Karte", () => {
      assert.match(readme(), /Raumklima-Karte/);
    });

    // Release v1.2.0 (AC-76/AC-77): the status line names exactly the current release.
    it("AC-53: README status line names release v1.2.0", () => {
      const statusLine = readme().match(/> \*\*Status:\*\*[^\n]*/)?.[0] ?? "";

      assert.match(statusLine, /v1\.2\.0/);
      assert.doesNotMatch(statusLine, /v1\.1\.0/);
    });

    it("AC-53: README mentions humidity sensors (Luftfeuchtigkeit)", () => {
      assert.match(readme(), /Luftfeuchtigkeit/);
    });

    it("AC-53: README has a YAML example with a temperature sensor", () => {
      assert.ok(yamlBlocks().some((b) => /entity:\s*sensor\.\w*temperatur/.test(b)));
    });

    it("AC-53: README has a YAML example with a humidity sensor", () => {
      assert.ok(yamlBlocks().some((b) => /entity:\s*sensor\.\w*(feucht|humidity)/i.test(b)));
    });

    it("AC-52: README keeps the unchanged card type in every YAML example", () => {
      const blocks = yamlBlocks().filter((b) => /entity:/.test(b));
      assert.ok(blocks.length >= 2);
      for (const block of blocks) {
        assert.match(block, /type:\s*custom:room-temperature-card/);
      }
    });

    it("AC-53: README option table describes entity as temperature and humidity sensor", () => {
      const row = readme()
        .split("\n")
        .find((line) => /^\|\s*`entity`\s*\|/.test(line));

      assert.ok(row);
      assert.match(row, /Temperatur/);
      assert.match(row, /Feuchte/);
      assert.match(row, /`sensor\.`/);
      assert.doesNotMatch(row, /Temperatursensor,/);
    });

    it("AC-53: README image alt text starts with Raumklima-Karte", () => {
      const alt = /!\[([^\]]*)\]\(/.exec(readme())?.[1] ?? "";

      assert.match(alt, /^Raumklima-Karte/);
    });

    it("AC-53: README states the decimal place once for temperature and humidity after both YAML examples", () => {
      const text = readme();
      const lastYamlEnd = [...text.matchAll(/```yaml\n[\s\S]*?```/g)].at(1);
      const after = text.slice(lastYamlEnd.index + lastYamlEnd[0].length);
      const sentence = after
        .replace(/\s+/g, " ")
        .split(/(?<=[.!?])\s+/)
        .find((candidate) => /Nachkommastelle/.test(candidate));

      assert.ok(sentence);
      assert.match(sentence, /Temperatur/);
      assert.match(sentence, /Luftfeuchtigkeit/);
    });

    it("AC-52: README says the card type and existing configurations stay unchanged", () => {
      const text = readme().replace(/\s+/g, " ");

      assert.match(
        text,
        /(Kartentyp|Typ)[^.]*unverändert|unverändert[^.]*(Kartentyp|Typ|Konfiguration)|bestehende Konfiguration[^.]*weiter/i,
      );
    });
  });

  it("is written in German", () => {
    const text = readme();

    assert.match(text, /Installation/);
    assert.match(text, /Konfiguration/);
    assert.match(text, /\b(und|die|der|oder)\b/);
  });

  it("describes installation via HACS", () => {
    assert.match(readme(), /HACS/);
  });

  it("describes installation via Marketplace", () => {
    assert.match(readme(), /Marketplace/i);
  });

  it("describes manual installation", () => {
    assert.match(readme(), /von Hand/i);
  });

  // The version assertion of v1.1.0 (AC-53) is replaced here: AC-76 sets the package version to 1.2.0.
  describe("Karten-Spec AC-76/AC-77: release v1.2.0 (ADR 0007)", () => {
    const yamlBlocks = () => [...readme().matchAll(/```yaml\n([\s\S]*?)```/g)].map((m) => m[1]);

    it("AC-76: package.json version is 1.2.0", () => {
      assert.equal(JSON.parse(read("package.json")).version, "1.2.0");
    });

    it("AC-77: README names warn_above", () => {
      assert.match(readme(), /warn_above/);
    });

    it("AC-77: README names warn_below", () => {
      assert.match(readme(), /warn_below/);
    });

    it("AC-77: README has an option table row for warn_above", () => {
      assert.ok(
        readme()
          .split("\n")
          .some((line) => /^\|\s*`warn_above`\s*\|/.test(line)),
      );
    });

    it("AC-77: README has an option table row for warn_below", () => {
      assert.ok(
        readme()
          .split("\n")
          .some((line) => /^\|\s*`warn_below`\s*\|/.test(line)),
      );
    });

    it("AC-77: README warns that thresholds are not converted and mentions °F", () => {
      assert.match(readme(), /°F/);
    });

    it("AC-77: README says the comparison uses the rounded displayed value", () => {
      assert.match(readme(), /gerundet/);
    });

    it("AC-77: README states that the contrast is only assured for the standard themes", () => {
      assert.match(readme(), /Kontrast[^\n]*Standardthemes|Standardthemes[^\n]*Kontrast/);
    });

    it("AC-77: README says in the Warnstufen section that each threshold works on its own", () => {
      const section =
        readme()
          .split(/^### Warnstufen\s*$/m)[1]
          ?.split(/^#{1,3} /m)[0] ?? "";
      // "Farbe allein" in the same section must not count: the wording has to relate to the thresholds.
      assert.match(
        section,
        /Schwelle[^.]{0,80}(allein|einzeln)|(allein|einzeln)[^.]{0,80}Schwelle/i,
      );
    });

    it("AC-77: README states that warn_below must be smaller than warn_above, else an error is shown", () => {
      const stated = readme()
        .split("\n")
        .some(
          (line) =>
            /warn_below/.test(line) &&
            /warn_above/.test(line) &&
            /kleiner/i.test(line) &&
            /Fehlermeldung/i.test(line),
        );
      assert.ok(stated);
    });

    it("AC-77: README has a YAML example with a humidity sensor and warn_above: 60", () => {
      assert.ok(
        yamlBlocks().some(
          (b) => /entity:\s*sensor\.\w*(feucht|humidity)/i.test(b) && /warn_above:\s*60\b/.test(b),
        ),
      );
    });
  });

  describe("release process for contributors (H3)", () => {
    const releaseSection = () => {
      const match = /^#{1,4}\s+.*Release.*$/im.exec(readme());

      return match ? readme().slice(match.index) : "";
    };

    it("H3: has a release heading", () => {
      assert.match(readme(), /^#{1,4}\s+.*Release.*$/im);
    });

    it("H3: tells to bump the version in package.json", () => {
      assert.match(releaseSection(), /package\.json/);
    });

    it("H3: names the tag format vX.Y.Z or v0.1.0", () => {
      assert.match(releaseSection(), /v(X\.Y\.Z|\d+\.\d+\.\d+)/);
    });

    it("H3: names the release workflow or the asset room-temperature-card.js", () => {
      assert.match(releaseSection(), /release\.yml|room-temperature-card\.js/);
    });
  });

  it("warns that only one dev instance may run on port 8123", () => {
    assert.match(readme(), /8123/);
    assert.match(readme(), /nur eine/i);
  });

  describe("images for the HACS validation (hacs/action checks for `![` or `<img` in the README)", () => {
    const REPO_RAW = "https://raw.githubusercontent.com/tilmann82/ha-room-temperature-card/";
    const MAX_BYTES = 500 * 1024;
    const images = () => {
      const markdown = [...readme().matchAll(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)].map(
        (match) => ({ alt: match[1].trim(), src: match[2] }),
      );
      const html = [...readme().matchAll(/<img\b[^>]*>/gi)].map((match) => ({
        alt: /\balt\s*=\s*"([^"]*)"/i.exec(match[0])?.[1].trim() ?? "",
        src: /\bsrc\s*=\s*"([^"]*)"/i.exec(match[0])?.[1] ?? "",
      }));

      return [...markdown, ...html];
    };
    const localPath = (src) =>
      src.startsWith(REPO_RAW) ? src.slice(REPO_RAW.length).replace(/^[^/]+\//, "") : src;

    it("contains at least one image", () => {
      assert.ok(images().length > 0);
    });

    it("gives every image a non-empty alt text", () => {
      const withoutAlt = images().filter((image) => image.alt === "");

      assert.ok(images().length > 0);
      assert.deepEqual(withoutAlt, []);
    });

    it("references only files in docs/images/ (relative or raw.githubusercontent.com of this repo)", () => {
      const foreign = images().filter(
        (image) =>
          !(
            image.src.startsWith("docs/images/") ||
            (image.src.startsWith(REPO_RAW) && localPath(image.src).startsWith("docs/images/"))
          ),
      );

      assert.ok(images().length > 0);
      assert.deepEqual(foreign, []);
    });

    it("references existing PNG, JPG, WebP or SVG files", () => {
      const bad = images().filter(
        (image) =>
          !/\.(png|jpe?g|webp|svg)$/i.test(image.src) ||
          !isFile(...localPath(image.src).split("/")),
      );

      assert.ok(images().length > 0);
      assert.deepEqual(bad, []);
    });

    it("keeps every referenced image below 500 KB", () => {
      const tooLarge = images().filter(
        (image) =>
          !isFile(...localPath(image.src).split("/")) ||
          statSync(path(...localPath(image.src).split("/"))).size >= MAX_BYTES,
      );

      assert.ok(images().length > 0);
      assert.deepEqual(tooLarge, []);
    });

    it("does not gitignore any referenced image", () => {
      const ignored = images()
        .map((image) => localPath(image.src))
        .filter(
          (file) => spawnSync("git", ["check-ignore", "--quiet", file], { cwd: ROOT }).status === 0,
        );

      assert.ok(images().length > 0);
      assert.deepEqual(ignored, []);
    });
  });
});

describe("LICENSE", () => {
  it("contains the MIT license text", () => {
    const text = read("LICENSE");

    assert.match(text, /MIT License/);
    assert.match(text, /Permission is hereby granted, free of charge/);
    assert.match(text, /THE SOFTWARE IS PROVIDED "AS IS"/);
  });

  it("has a Copyright line (the right holder may still be a marked placeholder)", () => {
    assert.match(read("LICENSE"), /^Copyright \(c\) .+$/m);
  });
});

describe("GitHub templates", () => {
  it("has a pull request template", () => {
    assert.equal(isFile(".github", "PULL_REQUEST_TEMPLATE.md"), true);
  });

  it("has at least one issue template", () => {
    assert.ok(listFiles(".github/ISSUE_TEMPLATE").length > 0);
  });

  it("has validate.yml (increment 5)", () => {
    assert.equal(existsSync(path(".github", "workflows", "validate.yml")), true);
  });
});
