import { expect, test } from "@playwright/test";
import type * as Deploy from "../support/deploy";
import { FAKE_TOKEN, rejectionMessage } from "./fixtures";

// Harness tests for e2e-ha/support/deploy.ts (ADR 0004, step 5; review note H4, AC-9).
//
// Import contract (shared by setup/ha.setup.ts and e2e-ha/provision.spec.ts, no second copy):
//   import { BUILD_FILE, deploy } from "../support/deploy"   (resp. "./support/deploy")
//     BUILD_FILE: URL of dist/room-temperature-card.js in the card package
//     deploy(): Promise<void>  runs `pnpm run deploy:dev` in the card package
//     createDeploy({ command, args, env }) -> deploy function; `deploy` is createDeploy() with the
//       defaults pnpm / ["run", "deploy:dev"] / process.env. The options exist so the tests run a
//       small Node script instead of vite.
//   A failing run rejects with a message that contains the exit code and the end of the output of
//   the process (stdout and stderr, at most the last 4000 characters). The value of
//   env.HA_E2E_TOKEN is replaced by "***", it never appears in the message.

let deployModule: typeof Deploy;
test.beforeAll(async () => {
  deployModule = await import("../support/deploy");
});

const ENV = { ...process.env, HA_E2E_TOKEN: FAKE_TOKEN };

function failingDeploy(script: string): () => Promise<void> {
  return deployModule.createDeploy({
    command: process.execPath,
    args: ["-e", script],
    env: ENV,
  });
}

test.describe("AC-9: the failing deploy step explains itself", () => {
  test("AC-9: a successful run resolves", async () => {
    const run = failingDeploy("process.exit(0)");

    await expect(run()).resolves.toBeUndefined();
  });

  test("AC-9: the message contains the exit code", async () => {
    const run = failingDeploy("process.exit(3)");

    const message = await rejectionMessage(run());

    expect(message).toContain("3");
  });

  test("AC-9: when the process is ended by a signal the message names the signal", async () => {
    // The signal name is assembled at runtime so the command line in the message cannot contain it.
    const run = failingDeploy(
      "process.kill(process.pid, 'SIG' + 'TERM'); setTimeout(() => {}, 10000)",
    );

    const message = await rejectionMessage(run());

    expect(message).toContain("SIGTERM");
  });

  test("AC-9: when the process is ended by a signal the message has no question mark", async () => {
    const run = failingDeploy(
      "process.kill(process.pid, 'SIG' + 'TERM'); setTimeout(() => {}, 10000)",
    );

    const message = await rejectionMessage(run());

    expect(message).not.toContain("?");
  });

  test("AC-9: the message contains the stderr output of the build", async () => {
    const run = failingDeploy("console.error('vite: build exploded'); process.exit(1)");

    const message = await rejectionMessage(run());

    expect(message).toContain("vite: build exploded");
  });

  test("AC-9: the message contains the stdout output of the build", async () => {
    const run = failingDeploy("console.log('vite: transforming'); process.exit(1)");

    const message = await rejectionMessage(run());

    expect(message).toContain("vite: transforming");
  });

  test("AC-9: of a long output the message keeps the end, not the whole text", async () => {
    const run = failingDeploy(
      "for (let i = 0; i < 5000; i++) console.log('line ' + i); process.exit(1)",
    );

    const message = await rejectionMessage(run());

    expect(message).toContain("line 4999");
    expect(message.length).toBeLessThan(6000);
  });

  test("AC-9: the token in the output of the build is masked", async () => {
    const run = failingDeploy(
      "console.error('leak:' + process.env.HA_E2E_TOKEN + ':end'); process.exit(1)",
    );

    const message = await rejectionMessage(run());

    expect(message).toContain("leak:***:end");
  });

  test("AC-9: the message never contains the token", async () => {
    const run = failingDeploy(
      "console.error(process.env.HA_E2E_TOKEN); console.log(process.env.HA_E2E_TOKEN); process.exit(1)",
    );

    const message = await rejectionMessage(run());

    expect(message).not.toBe("");
    expect(message.includes(FAKE_TOKEN), "message contains the token").toBe(false);
  });

  test("AC-9: a command that does not exist rejects", async () => {
    const run = deployModule.createDeploy({ command: "ha-e2e-no-such-command", args: [] });

    const message = await rejectionMessage(run());

    expect(message).not.toBe("");
  });
});

test.describe("build file", () => {
  test("AC-8: BUILD_FILE points to dist/room-temperature-card.js in the card package", () => {
    expect(deployModule.BUILD_FILE.pathname.endsWith("/dist/room-temperature-card.js")).toBe(true);
  });
});
