// Behaviour tests for the Claude Code PostToolUse format hook (increment 3 of ADR 0005).
// The hook reads the tool data as JSON from stdin and runs Biome on the edited file.
// A fake `pnpm` on PATH records the call, so no real Biome run and no network is needed.
// Run with: node --test scripts/format-hook.test.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = realpathSync(join(dirname(fileURLToPath(import.meta.url)), ".."));
const HOOK = join(ROOT, "scripts", "format-hook.mjs");

let sandbox;
let binDir;
let logFile;

const writeFakePnpm = (exitCode) => {
  const script = `#!${process.execPath}
const { appendFileSync } = require("node:fs");
appendFileSync(${JSON.stringify(logFile)}, JSON.stringify({ args: process.argv.slice(2), cwd: process.cwd() }) + "\\n");
process.exit(${exitCode});
`;
  const target = join(binDir, "pnpm");
  writeFileSync(target, script);
  chmodSync(target, 0o755);
};

const calls = () =>
  existsSync(logFile)
    ? readFileSync(logFile, "utf8")
        .split("\n")
        .filter((line) => line !== "")
        .map((line) => JSON.parse(line))
    : [];

const runHook = (stdin, { path = `${binDir}${delimiter}${process.env.PATH}` } = {}) =>
  spawnSync(process.execPath, [HOOK], {
    input: stdin,
    encoding: "utf8",
    env: { ...process.env, PATH: path },
  });

before(() => {
  sandbox = mkdtempSync(join(tmpdir(), "format-hook-"));
  binDir = join(sandbox, "bin");
  logFile = join(sandbox, "calls.log");
  writeFileSync(join(sandbox, "placeholder"), "");
  // bin directory is created by writing the fake pnpm into it
  spawnSync(process.execPath, ["-e", `require("node:fs").mkdirSync(${JSON.stringify(binDir)})`]);
});

after(() => {
  rmSync(sandbox, { recursive: true, force: true });
});

const reset = (exitCode = 0) => {
  rmSync(logFile, { force: true });
  writeFakePnpm(exitCode);
};

describe("format hook: formats the edited file with Biome", () => {
  it("exists as scripts/format-hook.mjs", () => {
    assert.equal(existsSync(HOOK), true);
  });

  it("runs `pnpm exec biome check --write` for the edited file", () => {
    reset();

    const result = runHook(JSON.stringify({ tool_input: { file_path: "/tmp/example.ts" } }));

    assert.equal(result.status, 0);
    const [call] = calls();
    assert.deepEqual(call.args.slice(0, 4), ["exec", "biome", "check", "--write"]);
    assert.equal(call.args.at(-1), "/tmp/example.ts");
  });

  it("tolerates unmatched and unsupported files via Biome flags", () => {
    reset();

    runHook(JSON.stringify({ tool_input: { file_path: "/tmp/notes.xyz" } }));

    const [call] = calls();
    assert.ok(call.args.includes("--no-errors-on-unmatched"));
    assert.ok(call.args.includes("--files-ignore-unknown=true"));
  });

  it("runs Biome from the repo root", () => {
    reset();

    runHook(JSON.stringify({ tool_input: { file_path: "/tmp/example.ts" } }));

    assert.equal(realpathSync(calls()[0].cwd), ROOT);
  });
});

describe("format hook: ignores input without a file", () => {
  for (const [name, stdin] of [
    ["empty stdin", ""],
    ["a payload without tool_input", JSON.stringify({})],
    ["a payload without file_path", JSON.stringify({ tool_input: {} })],
    ["an empty file_path", JSON.stringify({ tool_input: { file_path: "" } })],
    ["a non-string file_path", JSON.stringify({ tool_input: { file_path: 42 } })],
  ]) {
    it(`does not call pnpm for ${name}`, () => {
      reset();

      const result = runHook(stdin);

      assert.equal(result.status, 0);
      assert.deepEqual(calls(), []);
    });
  }
});

describe("format hook: errors never block the edit", () => {
  it("exits with 0 for invalid JSON", () => {
    reset();

    const result = runHook("{not json");

    assert.equal(result.status, 0);
    assert.deepEqual(calls(), []);
  });

  it("exits with 0 when Biome reports errors", () => {
    reset(1);

    const result = runHook(JSON.stringify({ tool_input: { file_path: "/tmp/example.ts" } }));

    assert.equal(result.status, 0);
    assert.equal(calls().length, 1);
  });

  it("exits with 0 when pnpm is not installed", () => {
    reset();

    const result = runHook(JSON.stringify({ tool_input: { file_path: "/tmp/example.ts" } }), {
      path: join(sandbox, "does-not-exist"),
    });

    assert.equal(result.status, 0);
  });
});
