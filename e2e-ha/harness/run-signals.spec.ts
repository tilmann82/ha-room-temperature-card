import { spawn, spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { expect, test } from "@playwright/test";
import { FAKE_TOKEN, FAKE_URL, GIT_DIR } from "./fixtures";
import { PACKAGE_DIR } from "./paths";

// Harness tests for signal handling of the runner (ADR 0004, increment 2, review round 1).
// The signal is sent to the wrapper process only (not to the process group), as a
// terminal-less `kill <pid>` would. A fake `pnpm` stands in for Playwright. Fake tokens only.

const RUNNER = join(PACKAGE_DIR, "e2e-ha", "run.mjs");
const SIGNALS = ["SIGINT", "SIGTERM"] as const;

interface RunnerResult {
  status: number | null;
  termSignal: NodeJS.Signals | null;
  output: string;
}

const scratchDirs: string[] = [];

// The fake child's command line contains its unique scratch directory. With the child in its
// own process group, a watchdog kill of the wrapper must still not leave any of them behind
// (the orphan guard ends them). Checked with pgrep after all runs of this file.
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

// Both fake children print "ready" and then wait. They exit on their own when orphaned
// (parent pid changed), so a wrapper without signal forwarding cannot leave processes behind.
const ORPHAN_GUARD = [
  "const startParent = process.ppid;",
  "setInterval(() => { if (process.ppid !== startParent) process.exit(3); }, 100);",
];

function installFakePnpm(lines: string[]): string {
  const bin = mkdtempSync(join(tmpdir(), "ha-e2e-fake-pnpm-sig-"));
  scratchDirs.push(bin);
  const file = join(bin, "pnpm");
  // ADR 0004 step 4a: after a signal the runner starts a second call with
  // `--project=ha-teardown --no-deps`; the fake answers it at once with exit code 0.
  const teardownGuard = [
    'if (process.argv.slice(2).includes("--project=ha-teardown")) process.exit(0);',
  ];
  writeFileSync(file, [`#!${process.execPath}`, ...teardownGuard, ...lines, ""].join("\n"));
  chmodSync(file, 0o755);
  return bin;
}

/** Child that handles SIGINT/SIGTERM: writes more lines containing the token, then exits 0. */
function lateWritingChild(): string[] {
  return [
    ...ORPHAN_GUARD,
    `const token = ${JSON.stringify(FAKE_TOKEN)};`,
    "const pause = () => new Promise((resolve) => setTimeout(resolve, 50));",
    "const onSignal = async (name) => {",
    '  process.stdout.write("late stdout after " + name + " " + token + "\\n");',
    "  await pause();",
    '  process.stderr.write("late stderr after " + name + " " + token + "\\n");',
    "  await pause();",
    "  process.exit(0);",
    "};",
    'process.on("SIGINT", () => onSignal("SIGINT"));',
    'process.on("SIGTERM", () => onSignal("SIGTERM"));',
    'process.stdout.write("ready\\n");',
  ];
}

/** Child without handlers: dies from the signal. Optionally leaks the token before "ready". */
function dyingChild(leak: boolean): string[] {
  return [
    ...ORPHAN_GUARD,
    ...(leak ? [`process.stdout.write(${JSON.stringify(`leak ${FAKE_TOKEN}\n`)});`] : []),
    'process.stdout.write("ready\\n");',
  ];
}

/** Starts the runner, waits for the child's "ready" line, signals only the wrapper pid. */
function runAndSignal(childLines: string[], signal: NodeJS.Signals | null): Promise<RunnerResult> {
  const bin = installFakePnpm(childLines);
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
    runner.once("close", (status, termSignal) => {
      clearTimeout(watchdog);
      resolve({ status, termSignal, output });
    });
  });
}

for (const signal of SIGNALS) {
  test.describe(`AC-15: ${signal} sent to the runner only`, () => {
    test(`AC-15: ${signal} is forwarded and the child's late stdout line arrives`, async () => {
      const { output } = await runAndSignal(lateWritingChild(), signal);

      expect(output).toContain(`late stdout after ${signal} ***`);
    });

    test(`AC-15: ${signal} is forwarded and the child's late stderr line arrives`, async () => {
      const { output } = await runAndSignal(lateWritingChild(), signal);

      expect(output).toContain(`late stderr after ${signal} ***`);
    });

    test(`AC-15: output after ${signal} never contains the token`, async () => {
      const { output } = await runAndSignal(lateWritingChild(), signal);

      expect(output.includes(FAKE_TOKEN), "output contains the token").toBe(false);
    });

    test(`AC-15: runner exits with a non-zero code after ${signal}`, async () => {
      const { status } = await runAndSignal(lateWritingChild(), signal);

      expect(status).not.toBeNull();
      expect(status).not.toBe(0);
    });
  });

  test.describe(`AC-15: child ends by ${signal}`, () => {
    test(`AC-15: leak and ${signal} are both reported`, async () => {
      const { output } = await runAndSignal(dyingChild(true), signal);

      expect(output).toContain(signal);
      expect(output).toMatch(/maskiert/i);
    });

    test(`AC-15: leak and ${signal} give a non-zero exit code`, async () => {
      const { status } = await runAndSignal(dyingChild(true), signal);

      expect(status).not.toBeNull();
      expect(status).not.toBe(0);
    });

    test(`AC-15: ${signal} without leak is reported without the masking message`, async () => {
      const { output } = await runAndSignal(dyingChild(false), signal);

      expect(output).toContain(signal);
      expect(output).not.toMatch(/maskiert/i);
    });

    test(`AC-15: ${signal} without leak gives a non-zero exit code`, async () => {
      const { status } = await runAndSignal(dyingChild(false), signal);

      expect(status).not.toBeNull();
      expect(status).not.toBe(0);
    });
  });
}

// Review round 2: the child must receive exactly one signal. After the first signal the fake
// child waits 400 ms (so a duplicate can still arrive), then prints how often it was signalled.
function countingChild(): string[] {
  return [
    ...ORPHAN_GUARD,
    "const counts = { SIGINT: 0, SIGTERM: 0, SIGHUP: 0 };",
    "let timer = null;",
    "for (const name of Object.keys(counts)) {",
    "  process.on(name, () => {",
    "    counts[name] += 1;",
    "    timer ??= setTimeout(() => {",
    '      const parts = Object.entries(counts).map(([key, value]) => key + "=" + value);',
    '      process.stdout.write("counts " + parts.join(" ") + "\\n");',
    "      process.exit(0);",
    "    }, 400);",
    "  });",
    "}",
    'process.stdout.write("ready\\n");',
  ];
}

// Pseudo-TTY without a new dependency: python3's pty module gives the runner a controlling
// terminal as foreground process group. Actions once the child printed "ready":
//   ctrlc        write ^C (0x03) to the master: the line discipline sends SIGINT to the whole
//                foreground group, exactly like Ctrl+C in a terminal
//   kill-wrapper os.kill(wrapper pid, SIGINT) only, like `kill -INT <pid>` from outside
//   none         send nothing (the fake child ends on its own)
// stdin "devnull" redirects the wrapper's stdin to /dev/null (`pnpm test:ha < /dev/null`).
// The driver finally prints "wrapper-exit <code>" ("wrapper-exit hung" if it had to be killed).
const PTY_DRIVER = [
  "import os, pty, select, signal, sys, time",
  "action = sys.argv[3]",
  "stdin_kind = sys.argv[4]",
  "pid, fd = pty.fork()",
  "if pid == 0:",
  "    if stdin_kind == 'devnull':",
  "        os.dup2(os.open(os.devnull, os.O_RDONLY), 0)",
  "    os.execv(sys.argv[1], [sys.argv[1], sys.argv[2]])",
  "out = b''",
  "sent = False",
  "deadline = time.time() + 8",
  "while time.time() < deadline:",
  "    ready, _, _ = select.select([fd], [], [], 0.2)",
  "    if not ready:",
  "        continue",
  "    try:",
  "        data = os.read(fd, 4096)",
  "    except OSError:",
  "        break",
  "    if not data:",
  "        break",
  "    out += data",
  "    sys.stdout.buffer.write(data)",
  "    sys.stdout.flush()",
  "    if not sent and b'ready' in out:",
  "        sent = True",
  "        if action == 'ctrlc':",
  "            os.write(fd, b'\\x03')",
  "        elif action == 'kill-wrapper':",
  "            os.kill(pid, signal.SIGINT)",
  "code = 'hung'",
  "wait_until = time.time() + 2",
  "while time.time() < wait_until:",
  "    done, status = os.waitpid(pid, os.WNOHANG)",
  "    if done:",
  "        code = str(os.WEXITSTATUS(status)) if os.WIFEXITED(status) else 'signal'",
  "        break",
  "    time.sleep(0.05)",
  "if code == 'hung':",
  "    os.kill(pid, signal.SIGKILL)",
  "    os.waitpid(pid, 0)",
  "sys.stdout.write('\\nwrapper-exit ' + code + '\\n')",
  "sys.stdout.flush()",
].join("\n");

const PTY_SKIP_REASON =
  "python3 with the pty module is required for the pseudo-TTY tests (probe: python3 -c 'import pty')";

function findPython(): string | null {
  // The driver runs with a reduced PATH, so the probe also resolves the absolute interpreter path.
  const probe = spawnSync("python3", ["-c", "import pty, sys; print(sys.executable)"], {
    encoding: "utf8",
  });
  const path = probe.status === 0 ? probe.stdout.trim() : "";
  return path === "" ? null : path;
}

/** Exit code the wrapper had on the pseudo-TTY, or null if it hung or the line is missing. */
function wrapperExitCode(output: string): number | null {
  const match = /wrapper-exit (\d+)/.exec(output);
  return match ? Number(match[1]) : null;
}

interface PtyOptions {
  action: "ctrlc" | "kill-wrapper" | "none";
  stdin: "tty" | "devnull";
}

/** Runs the runner on a pseudo-TTY and performs the given action once the child is ready. */
function runOnPty(
  python: string,
  childLines: string[],
  options: PtyOptions,
): Promise<RunnerResult> {
  const bin = installFakePnpm(childLines);
  const driver = spawn(
    python,
    ["-c", PTY_DRIVER, process.execPath, RUNNER, options.action, options.stdin],
    {
      cwd: PACKAGE_DIR,
      env: {
        ...baseEnv(),
        PATH: `${bin}:${dirname(process.execPath)}:${GIT_DIR}`,
        HA_E2E_URL: FAKE_URL,
        HA_E2E_TOKEN: FAKE_TOKEN,
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );

  return new Promise((resolve) => {
    let output = "";
    driver.stdout.on("data", (chunk: Buffer) => {
      output += chunk.toString("utf8");
    });
    driver.stderr.on("data", (chunk: Buffer) => {
      output += chunk.toString("utf8");
    });
    const watchdog = setTimeout(() => driver.kill("SIGKILL"), 15_000);
    driver.once("close", (status, termSignal) => {
      clearTimeout(watchdog);
      resolve({ status, termSignal, output });
    });
  });
}

const ONE_SIGINT = "counts SIGINT=1 SIGTERM=0 SIGHUP=0";

/** Child that reports its process group, the wrapper's group and whether its stdin is a TTY. */
function reportingChild(): string[] {
  return [
    ...ORPHAN_GUARD,
    'const { execFileSync } = require("node:child_process");',
    'const pgidOf = (pid) => execFileSync("/bin/ps", ["-o", "pgid=", "-p", String(pid)], { encoding: "utf8" }).trim();',
    'process.stdout.write("pgids child=" + pgidOf(process.pid) + " wrapper=" + pgidOf(process.ppid) + "\\n");',
    'process.stdout.write("child-stdin isatty=" + require("node:tty").isatty(0) + "\\n");',
    "process.exit(0);",
  ];
}

test.describe("AC-15: SIGINT reaches the child exactly once", () => {
  // Unchanged test. With the old runner (TTY special case) it is green; it must stay green
  // with the detached child, which only gets the signal through the wrapper.
  test("AC-15: Ctrl+C on a TTY (signal to the whole process group) gives the child one SIGINT", async () => {
    const python = findPython();
    test.skip(python === null, PTY_SKIP_REASON);

    const { output } = await runOnPty(python as string, countingChild(), {
      action: "ctrlc",
      stdin: "tty",
    });

    expect(output).toContain(ONE_SIGINT);
  });

  test("AC-15: Ctrl+C with stdin from /dev/null on a TTY gives the child one SIGINT", async () => {
    const python = findPython();
    test.skip(python === null, PTY_SKIP_REASON);

    const { output } = await runOnPty(python as string, countingChild(), {
      action: "ctrlc",
      stdin: "devnull",
    });

    expect(output).toContain(ONE_SIGINT);
  });

  test("AC-15: SIGINT sent to the wrapper pid only on a TTY gives the child one SIGINT", async () => {
    const python = findPython();
    test.skip(python === null, PTY_SKIP_REASON);

    const { output } = await runOnPty(python as string, countingChild(), {
      action: "kill-wrapper",
      stdin: "tty",
    });

    expect(output).toContain(ONE_SIGINT);
  });

  test("AC-15: SIGINT sent to the wrapper pid only on a TTY reports the abort", async () => {
    const python = findPython();
    test.skip(python === null, PTY_SKIP_REASON);

    const { output } = await runOnPty(python as string, countingChild(), {
      action: "kill-wrapper",
      stdin: "tty",
    });

    expect(output).toContain("Der Lauf wurde durch das Signal SIGINT abgebrochen.");
  });

  test("AC-15: SIGINT sent to the wrapper pid only on a TTY ends with a non-zero exit code and does not hang", async () => {
    const python = findPython();
    test.skip(python === null, PTY_SKIP_REASON);

    const { output } = await runOnPty(python as string, countingChild(), {
      action: "kill-wrapper",
      stdin: "tty",
    });

    const code = wrapperExitCode(output);
    expect(code).not.toBeNull();
    expect(code).not.toBe(0);
  });

  test("AC-15: SIGINT sent to the wrapper pid only (no TTY) gives the child one SIGINT", async () => {
    const { output } = await runAndSignal(countingChild(), "SIGINT");

    expect(output).toContain("counts SIGINT=1 SIGTERM=0 SIGHUP=0");
  });
});

test.describe("AC-15: the child is isolated from the wrapper's terminal", () => {
  test("AC-15: the child runs in its own process group", async () => {
    const { output } = await runAndSignal(reportingChild(), null);

    const match = /pgids child=(\d+) wrapper=(\d+)/.exec(output);
    expect(match).not.toBeNull();
    expect(match?.[1]).not.toBe(match?.[2]);
  });

  test("AC-15: the child's stdin is not the wrapper's TTY", async () => {
    const python = findPython();
    test.skip(python === null, PTY_SKIP_REASON);

    const { output } = await runOnPty(python as string, reportingChild(), {
      action: "none",
      stdin: "tty",
    });

    expect(output).toContain("child-stdin isatty=false");
  });
});

test.describe("AC-15: SIGHUP sent to the runner only", () => {
  test("AC-15: SIGHUP is forwarded to the child exactly once", async () => {
    const { output } = await runAndSignal(countingChild(), "SIGHUP");

    expect(output).toContain("counts SIGINT=0 SIGTERM=0 SIGHUP=1");
  });

  test("AC-15: SIGTERM is forwarded to the child exactly once", async () => {
    const { output } = await runAndSignal(countingChild(), "SIGTERM");

    expect(output).toContain("counts SIGINT=0 SIGTERM=1 SIGHUP=0");
  });
});
