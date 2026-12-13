import { spawnSync } from "node:child_process";
import { dirname } from "node:path";

// Directory of the real `git` executable. Fake runs use a reduced PATH and append this
// directory, because the runner's post-run check (AC-18) fails closed without a readable git.
export const GIT_DIR = dirname(
  spawnSync("sh", ["-c", "command -v git"], { encoding: "utf8" }).stdout.trim(),
);

// Obviously fake values. The harness tests never talk to a real instance.
export const FAKE_URL = "http://ha-e2e-test.invalid:8123";
export const FAKE_TOKEN = "test-token-not-real";

/** Message of the error a promise rejects with, or "" when it resolves. */
export async function rejectionMessage(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  return "";
}
