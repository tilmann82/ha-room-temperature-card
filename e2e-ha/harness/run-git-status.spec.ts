import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { expect, test } from "@playwright/test";
import { FAKE_TOKEN, FAKE_URL } from "./fixtures";
import { PACKAGE_DIR } from "./paths";

// Harness tests for the runner's git status comparison (ADR 0004 item 5/6, AC-18).
// A fake `pnpm` (exit 0) and a fake `git` (scripted, logs its arguments) sit in a temp dir.

const RUNNER = join(PACKAGE_DIR, "e2e-ha", "run.mjs");

const scratchDirs: string[] = [];

test.afterAll(() => {
  for (const dir of scratchDirs) rmSync(dir, { recursive: true, force: true });
});

function baseEnv(): Record<string, string> {
  return Object.fromEntries(
    Object.entries(process.env).filter(
      (entry): entry is [string, string] =>
        entry[1] !== undefined &&
        !entry[0].startsWith("PW_") &&
        !entry[0].startsWith("PLAYWRIGHT_") &&
        !entry[0].startsWith("HA_E2E_"),
    ),
  );
}

interface FakeGit {
  /** Exit code per call (index = call number); calls beyond the list use the last entry. */
  exitCodes: number[];
  /** Stdout per call, same indexing. */
  outputs?: string[];
}

function runWithFakeGit(git: FakeGit): {
  status: number | null;
  output: string;
  calls: string[][];
} {
  const bin = mkdtempSync(join(tmpdir(), "ha-e2e-fake-git-"));
  scratchDirs.push(bin);
  const log = join(bin, "git-calls.log");
  const counter = join(bin, "git-counter");
  const pnpm = join(bin, "pnpm");
  writeFileSync(pnpm, `#!${process.execPath}\nprocess.exitCode = 0;\n`);
  chmodSync(pnpm, 0o755);
  const gitFile = join(bin, "git");
  writeFileSync(
    gitFile,
    [
      `#!${process.execPath}`,
      'import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";',
      `const spec = ${JSON.stringify(git)};`,
      `const counter = ${JSON.stringify(counter)};`,
      "const n = existsSync(counter) ? Number(readFileSync(counter, 'utf8')) : 0;",
      "writeFileSync(counter, String(n + 1));",
      `appendFileSync(${JSON.stringify(log)}, JSON.stringify(process.argv.slice(2)) + "\\n");`,
      "const pick = (list, fallback) => list[Math.min(n, list.length - 1)] ?? fallback;",
      "process.stdout.write(pick(spec.outputs ?? [''], ''));",
      "process.exitCode = pick(spec.exitCodes, 0);",
      "",
    ].join("\n"),
  );
  chmodSync(gitFile, 0o755);
  // Only the fake directory and node's own directory: no real git can be found.
  const result = spawnSync(process.execPath, [RUNNER], {
    cwd: PACKAGE_DIR,
    env: {
      ...baseEnv(),
      PATH: `${bin}:${dirname(process.execPath)}`,
      HA_E2E_URL: FAKE_URL,
      HA_E2E_TOKEN: FAKE_TOKEN,
    },
    encoding: "utf8",
    timeout: 30_000,
  });
  const calls = existsSync(log)
    ? readFileSync(log, "utf8")
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line) as string[])
    : [];
  return { status: result.status, output: `${result.stdout}${result.stderr}`, calls };
}

test.describe("AC-18: unreadable git status fails the run (fail-closed)", () => {
  test("AC-18: exits non-zero when git status fails before and after the run", () => {
    const { status } = runWithFakeGit({ exitCodes: [128] });

    expect(status).toBe(1);
  });

  test("AC-18: the message names git status as unreadable", () => {
    const { output } = runWithFakeGit({ exitCodes: [128] });

    expect(output).toMatch(/git status/i);
  });

  test("AC-18: exits non-zero when git status fails only after the run", () => {
    const { status } = runWithFakeGit({ exitCodes: [0, 128] });

    expect(status).toBe(1);
  });

  test("AC-18: exits non-zero when git status fails only before the run", () => {
    const { status } = runWithFakeGit({ exitCodes: [128, 0] });

    expect(status).toBe(1);
  });

  test("AC-18: a readable, unchanged git status keeps a clean run green", () => {
    const { status } = runWithFakeGit({ exitCodes: [0], outputs: [" M a.ts\n"] });

    expect(status).toBe(0);
  });
});

test.describe("AC-18: git status lists files inside untracked folders", () => {
  test("AC-18: every git status call uses --porcelain with -uall", () => {
    const { calls } = runWithFakeGit({ exitCodes: [0] });

    const statusCalls = calls.filter((args) => args[0] === "status");
    expect(statusCalls.length).toBeGreaterThanOrEqual(2);
    for (const args of statusCalls) {
      expect(args, `arguments: ${args.join(" ")}`).toEqual(
        expect.arrayContaining(["--porcelain", "-uall"]),
      );
    }
  });

  test("AC-18: a new file reported after the run fails the run", () => {
    const { status, output } = runWithFakeGit({
      exitCodes: [0],
      outputs: ["?? newdir/a.txt\n", "?? newdir/a.txt\n?? newdir/b.txt\n"],
    });

    expect(status).toBe(1);
    expect(output).toContain("newdir/b.txt");
  });
});
