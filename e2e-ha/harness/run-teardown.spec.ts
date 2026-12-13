import { spawn, spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { expect, test } from "@playwright/test";
import { FAKE_TOKEN, FAKE_URL, GIT_DIR } from "./fixtures";
import { PACKAGE_DIR } from "./paths";

// Harness tests for step 4a of the runner (ADR 0004, increment 5): after a run ended by a signal
// the runner starts `playwright test -c playwright.ha.config.ts --project=ha-teardown --no-deps`
// once more, with the runner marker and with masking. A fake `pnpm` stands in for Playwright:
// the main run prints "ready" and waits, the teardown run is recognised by its arguments.
// Fake tokens only. The signal goes to the wrapper pid only, like `kill -INT <pid>`.

const RUNNER = join(PACKAGE_DIR, "e2e-ha", "run.mjs");
const SIGNALS = ["SIGINT", "SIGTERM"] as const;

interface RunnerResult {
  status: number | null;
  output: string;
}

const scratchDirs: string[] = [];

function remainingFakeChildren(): string[] {
  return scratchDirs.filter((dir) => spawnSync("pgrep", ["-f", dir]).status === 0);
}

test.afterAll(async () => {
  const deadline = Date.now() + 3_000;
  while (remainingFakeChildren().length > 0 && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const leftovers = remainingFakeChildren();
  for (const dir of leftovers) spawnSync("pkill", ["-9", "-f", dir]);
  for (const dir of scratchDirs) rmSync(dir, { recursive: true, force: true });
  expect(leftovers, "orphaned fake child processes after the run").toEqual([]);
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

interface FakeOptions {
  /** Main run: "wait" prints ready and waits for a signal, "finish" prints ready and exits with `mainExit`. */
  main: "wait" | "finish";
  mainExit?: number;
  teardownExit?: number;
}

function installFakePnpm({ main, mainExit = 0, teardownExit = 0 }: FakeOptions): string {
  const bin = mkdtempSync(join(tmpdir(), "ha-e2e-fake-pnpm-teardown-"));
  scratchDirs.push(bin);
  const file = join(bin, "pnpm");
  const lines = [
    `#!${process.execPath}`,
    "const args = process.argv.slice(2);",
    `const token = ${JSON.stringify(FAKE_TOKEN)};`,
    'if (args.includes("--project=ha-teardown")) {',
    '  process.stdout.write("teardown-run args=" + args.join(" ") + "\\n");',
    '  process.stdout.write("teardown-env runner=" + process.env.HA_E2E_RUNNER + "\\n");',
    '  process.stdout.write("teardown-leak " + token + "\\n");',
    `  process.exit(${teardownExit});`,
    "}",
    ...(main === "wait"
      ? [
          "const startParent = process.ppid;",
          "setInterval(() => { if (process.ppid !== startParent) process.exit(3); }, 100);",
          "const done = (name) => {",
          '  process.stdout.write("main-done after " + name + "\\n");',
          "  process.exit(0);",
          "};",
          'process.on("SIGINT", () => done("SIGINT"));',
          'process.on("SIGTERM", () => done("SIGTERM"));',
          'process.stdout.write("ready\\n");',
        ]
      : ['process.stdout.write("ready\\n");', `process.exit(${mainExit});`]),
    "",
  ];
  writeFileSync(file, lines.join("\n"));
  chmodSync(file, 0o755);
  return bin;
}

function run(options: FakeOptions, signal: NodeJS.Signals | null): Promise<RunnerResult> {
  const bin = installFakePnpm(options);
  const runner = spawn(process.execPath, [RUNNER], {
    cwd: PACKAGE_DIR,
    env: {
      ...baseEnv(),
      PATH: `${bin}:${dirname(process.execPath)}:${GIT_DIR}`,
      HA_E2E_URL: FAKE_URL,
      HA_E2E_TOKEN: FAKE_TOKEN,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  return new Promise((resolve) => {
    let output = "";
    let signalled = false;
    const onData = (chunk: Buffer) => {
      output += chunk.toString("utf8");
      if (!signalled && signal !== null && output.includes("ready\n")) {
        signalled = true;
        runner.kill(signal);
      }
    };
    runner.stdout.on("data", onData);
    runner.stderr.on("data", onData);
    const watchdog = setTimeout(() => runner.kill("SIGKILL"), 15_000);
    runner.once("close", (status) => {
      clearTimeout(watchdog);
      resolve({ status, output });
    });
  });
}

const teardownRuns = (output: string): number => output.split("teardown-run").length - 1;

for (const signal of SIGNALS) {
  test.describe(`AC-11: step 4a after ${signal}`, () => {
    test(`AC-11: after ${signal} the teardown project runs once with --no-deps`, async () => {
      const { output } = await run({ main: "wait" }, signal);

      expect(output).toContain(
        "teardown-run args=exec playwright test -c playwright.ha.config.ts --project=ha-teardown --no-deps",
      );
      expect(teardownRuns(output)).toBe(1);
    });

    test(`AC-11: after ${signal} the teardown run starts after the main run has ended`, async () => {
      const { output } = await run({ main: "wait" }, signal);

      expect(output.indexOf("main-done")).toBeGreaterThanOrEqual(0);
      expect(output.indexOf("teardown-run")).toBeGreaterThan(output.indexOf("main-done"));
    });

    test(`AC-11: after ${signal} the teardown run gets the runner marker`, async () => {
      const { output } = await run({ main: "wait" }, signal);

      expect(output).toContain("teardown-env runner=1");
    });

    test(`AC-15: after ${signal} the output of the teardown run is masked`, async () => {
      const { output } = await run({ main: "wait" }, signal);

      expect(output).toContain("teardown-leak ***");
      expect(output.includes(FAKE_TOKEN), "output contains the token").toBe(false);
    });

    test(`AC-11: after ${signal} the exit code is not 0`, async () => {
      const { status } = await run({ main: "wait" }, signal);

      expect(status).not.toBeNull();
      expect(status).not.toBe(0);
    });

    test(`AC-11: after ${signal} a failing teardown run is reported as such`, async () => {
      const { output, status } = await run({ main: "wait", teardownExit: 1 }, signal);

      expect(output).toMatch(/Aufräumen/);
      expect(status).not.toBe(0);
    });
  });
}

test.describe("AC-11: step 4a only runs after an abort", () => {
  test("AC-11: a run that ends on its own does not start the teardown run", async () => {
    const { output } = await run({ main: "finish" }, null);

    expect(teardownRuns(output)).toBe(0);
  });

  test("AC-11: a failing run without a signal does not start the teardown run", async () => {
    const { output, status } = await run({ main: "finish", mainExit: 1 }, null);

    expect(teardownRuns(output)).toBe(0);
    expect(status).toBe(1);
  });
});
