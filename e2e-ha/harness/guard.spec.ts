import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import {
  filterArgs,
  findForbiddenArtifacts,
  findTokenInFiles,
  newStatusEntries,
} from "../guard.mjs";
import { FAKE_TOKEN } from "./fixtures";

// Harness tests for e2e-ha/guard.mjs (ADR 0004, increment 6): the rest of the token protection
// as pure functions. Only fake tokens, temp directories, no HA instance.
//
// Contract the tests pin down (public interface of guard.mjs):
//   filterArgs(args: string[]) -> { ok: true; args: string[] } | { ok: false; message: string }
//     Allow list: file filters (arguments not starting with "-"), `--grep <v>` / `--grep=<v>` /
//     `-g <v>`, `--project=harness` and `--project=ha`. Everything else is rejected; the message
//     names the offending argument. ok:true returns the arguments unchanged.
//   findForbiddenArtifacts(packageDir) -> Promise<string[]>
//     Paths (absolute) of `trace.zip`, `*.webm` files and `playwright-report` directories below
//     packageDir. `node_modules` is not searched. No findings -> [].
//   findTokenInFiles(dirs: string[], token) -> Promise<string[]>
//     Paths (absolute) of files below dirs (recursive, binary-safe) that contain the token.
//     Missing dirs are ignored. Never returns file contents.
//   newStatusEntries(before: string, after: string) -> string[]
//     Lines of `git status --porcelain` output in `after` that are not in `before`.

const scratchDirs: string[] = [];

test.afterAll(() => {
  for (const dir of scratchDirs) rmSync(dir, { recursive: true, force: true });
});

function scratch(): string {
  const dir = mkdtempSync(join(tmpdir(), "ha-e2e-guard-"));
  scratchDirs.push(dir);
  return dir;
}

function put(file: string, content: string | Buffer): string {
  mkdirSync(join(file, ".."), { recursive: true });
  writeFileSync(file, content);
  return file;
}

test.describe("AC-15: argument filter (protection against bypass)", () => {
  test("AC-15: --no-deps is rejected", () => {
    const result = filterArgs(["--no-deps"]);

    expect(result.ok).toBe(false);
  });

  test("AC-15: rejection message names the offending argument", () => {
    const result = filterArgs(["--no-deps"]);

    expect(result.ok === false && result.message).toContain("--no-deps");
  });

  test("AC-15: --no-deps next to an allowed argument is still rejected", () => {
    const result = filterArgs(["--project=harness", "--no-deps"]);

    expect(result.ok).toBe(false);
  });

  test("AC-15: --project=harness is allowed", () => {
    const result = filterArgs(["--project=harness"]);

    expect(result).toEqual({ ok: true, args: ["--project=harness"] });
  });

  test("AC-15: --project=ha is allowed", () => {
    const result = filterArgs(["--project=ha"]);

    expect(result).toEqual({ ok: true, args: ["--project=ha"] });
  });

  test("AC-15: --project=ha-teardown is rejected", () => {
    const result = filterArgs(["--project=ha-teardown"]);

    expect(result.ok).toBe(false);
  });

  test("AC-15: --project=ha-setup is rejected", () => {
    const result = filterArgs(["--project=ha-setup"]);

    expect(result.ok).toBe(false);
  });

  test("AC-15: a file filter is allowed", () => {
    const result = filterArgs(["restore.spec.ts"]);

    expect(result).toEqual({ ok: true, args: ["restore.spec.ts"] });
  });

  test("AC-15: --grep with a value is allowed", () => {
    const result = filterArgs(["--grep", "AC-6"]);

    expect(result).toEqual({ ok: true, args: ["--grep", "AC-6"] });
  });

  test("AC-15: -g with a value is allowed", () => {
    const result = filterArgs(["-g", "AC-6"]);

    expect(result).toEqual({ ok: true, args: ["-g", "AC-6"] });
  });

  test("AC-15: --grep=value is allowed", () => {
    const result = filterArgs(["--grep=AC-6"]);

    expect(result).toEqual({ ok: true, args: ["--grep=AC-6"] });
  });

  test("AC-15: the value of --grep is not mistaken for a forbidden flag", () => {
    const result = filterArgs(["--grep", "-weird"]);

    expect(result.ok).toBe(true);
  });

  for (const forbidden of [
    "--trace=on",
    "--video=on",
    "--reporter=html",
    "--ui",
    "--debug",
    "--config=other.config.ts",
    "-c",
    "--headed",
  ]) {
    test(`AC-16: ${forbidden} is rejected`, () => {
      const result = filterArgs([forbidden]);

      expect(result.ok).toBe(false);
    });
  }

  test("AC-15: no arguments are allowed", () => {
    const result = filterArgs([]);

    expect(result).toEqual({ ok: true, args: [] });
  });
});

test.describe("AC-16: artifacts that must not exist", () => {
  test("AC-16: a trace.zip is reported", async () => {
    const dir = scratch();
    const trace = put(join(dir, "ha-e2e-results", "artifacts", "t", "trace.zip"), "x");

    expect(await findForbiddenArtifacts(dir)).toEqual([trace]);
  });

  test("AC-16: a .webm video is reported", async () => {
    const dir = scratch();
    const video = put(join(dir, "ha-e2e-results", "artifacts", "t", "video.webm"), "x");

    expect(await findForbiddenArtifacts(dir)).toEqual([video]);
  });

  test("AC-16: a playwright-report directory is reported", async () => {
    const dir = scratch();
    put(join(dir, "playwright-report", "index.html"), "<html></html>");

    expect(await findForbiddenArtifacts(dir)).toEqual([join(dir, "playwright-report")]);
  });

  test("AC-16: screenshots and other files are not reported", async () => {
    const dir = scratch();
    put(join(dir, "ha-e2e-results", "screenshots", "dark.png"), "x");
    put(join(dir, "ha-e2e-results", "artifacts", "t", "test-failed-1.png"), "x");

    expect(await findForbiddenArtifacts(dir)).toEqual([]);
  });

  test("AC-16: node_modules is not searched", async () => {
    const dir = scratch();
    put(join(dir, "node_modules", "pkg", "trace.zip"), "x");

    expect(await findForbiddenArtifacts(dir)).toEqual([]);
  });
});

test.describe("AC-17: token search in files", () => {
  test("AC-17: a file containing the token is reported by path", async () => {
    const dir = scratch();
    const leaky = put(join(dir, "artifacts", "log.txt"), `before ${FAKE_TOKEN} after`);

    expect(await findTokenInFiles([dir], FAKE_TOKEN)).toEqual([leaky]);
  });

  test("AC-17: a binary file containing the token is reported", async () => {
    const dir = scratch();
    const leaky = put(
      join(dir, "shot.bin"),
      Buffer.concat([Buffer.from([0, 255, 1]), Buffer.from(FAKE_TOKEN), Buffer.from([2, 0])]),
    );

    expect(await findTokenInFiles([dir], FAKE_TOKEN)).toEqual([leaky]);
  });

  test("AC-17: files without the token are not reported", async () => {
    const dir = scratch();
    put(join(dir, "clean.txt"), "nothing to see");

    expect(await findTokenInFiles([dir], FAKE_TOKEN)).toEqual([]);
  });

  test("AC-17: all given directories are searched", async () => {
    const first = scratch();
    const second = scratch();
    const a = put(join(first, "a.txt"), FAKE_TOKEN);
    const b = put(join(second, "deep", "b.txt"), FAKE_TOKEN);

    const found = await findTokenInFiles([first, second], FAKE_TOKEN);

    expect([...found].sort()).toEqual([a, b].sort());
  });

  test("AC-17: a missing directory is ignored", async () => {
    const dir = scratch();

    expect(await findTokenInFiles([join(dir, "does-not-exist")], FAKE_TOKEN)).toEqual([]);
  });

  test("AC-17: an empty token matches nothing", async () => {
    const dir = scratch();
    put(join(dir, "a.txt"), "content");

    expect(await findTokenInFiles([dir], "")).toEqual([]);
  });

  test("AC-17: results are paths only, never content", async () => {
    const dir = scratch();
    put(join(dir, "a.txt"), `secret ${FAKE_TOKEN}`);

    const found = await findTokenInFiles([dir], FAKE_TOKEN);

    expect(found.join("\n").includes(FAKE_TOKEN), "result contains the token").toBe(false);
  });
});

test.describe("AC-18: git status comparison", () => {
  test("AC-18: identical status yields no new entries", () => {
    const status = " M README.md\n?? notes.txt\n";

    expect(newStatusEntries(status, status)).toEqual([]);
  });

  test("AC-18: a new untracked file is reported", () => {
    const entries = newStatusEntries(" M README.md\n", " M README.md\n?? ha-e2e-results/x.png\n");

    expect(entries).toEqual(["?? ha-e2e-results/x.png"]);
  });

  test("AC-18: a file changed during the run is reported", () => {
    const entries = newStatusEntries("", " M cards/room-temperature/README.md\n");

    expect(entries).toEqual([" M cards/room-temperature/README.md"]);
  });

  test("AC-18: entries that disappeared are not reported", () => {
    expect(newStatusEntries("?? old.txt\n", "")).toEqual([]);
  });

  test("AC-18: empty before and after yield nothing", () => {
    expect(newStatusEntries("", "")).toEqual([]);
  });
});
