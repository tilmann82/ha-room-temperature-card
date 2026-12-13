import { expect, test } from "@playwright/test";
import { waitForFirstRender } from "../support/ha-browser";
import { rejectionMessage } from "./fixtures";

// Harness test for `waitForFirstRender` in e2e-ha/support/ha-browser.ts, used by `openView`
// (ADR 0004, group G follow-up): instead of an AggregateError from Promise.any, a timeout of its
// own and a clear message.
//
// Contract the tests pin down:
//   waitForFirstRender(page, timeoutMs) -> Promise<void>
//     page = { locator(selector): { first(): { waitFor(opts: { state: "visible"; timeout: number }) } };
//              waitForURL(predicate, opts: { timeout: number }) }
//     Resolves as soon as the card/error-card locator becomes visible or the URL matches.
//     When both fail it rejects with an Error (not AggregateError) whose message contains
//     "weder Karte noch Fehlerkarte sichtbar". Both waits get `timeout: timeoutMs`.

interface Calls {
  locatorTimeout?: number;
  urlTimeout?: number;
}

function fakePage(options: {
  locator: () => Promise<void>;
  url: () => Promise<void>;
  calls?: Calls;
}) {
  const calls = options.calls ?? {};
  return {
    locator: () => ({
      first: () => ({
        waitFor: (opts: { state: string; timeout: number }) => {
          calls.locatorTimeout = opts.timeout;
          return options.locator();
        },
      }),
    }),
    waitForURL: (_predicate: unknown, opts: { timeout: number }) => {
      calls.urlTimeout = opts.timeout;
      return options.url();
    },
  };
}

const timeoutError = () => Promise.reject(new Error("Timeout 50ms exceeded"));
const never = () => new Promise<void>(() => {});

test("rejects with a clear message when neither card nor error card becomes visible", async () => {
  const page = fakePage({ locator: timeoutError, url: timeoutError });

  const message = await rejectionMessage(waitForFirstRender(page, 50));

  expect(message).toContain("weder Karte noch Fehlerkarte sichtbar");
});

test("rejects with a plain Error instead of an AggregateError", async () => {
  const page = fakePage({ locator: timeoutError, url: timeoutError });

  const error = await waitForFirstRender(page, 50).then(
    () => undefined,
    (reason: unknown) => reason,
  );

  expect(error).toBeInstanceOf(Error);
  expect(error).not.toBeInstanceOf(AggregateError);
});

test("keeps the original wait failures as cause of the thrown error", async () => {
  const page = fakePage({
    locator: () => Promise.reject(new Error("locator wait timed out")),
    url: () => Promise.reject(new Error("url wait timed out")),
  });

  const error = await waitForFirstRender(page, 50).then(
    () => undefined,
    (reason: unknown) => reason,
  );

  const cause = (error as Error).cause;
  expect(cause).toBeInstanceOf(AggregateError);
  const messages = (cause as AggregateError).errors.map((e: Error) => e.message);
  expect(messages).toEqual(["locator wait timed out", "url wait timed out"]);
});

test("passes its own timeout to both waits", async () => {
  const calls: Calls = {};
  const page = fakePage({ locator: async () => {}, url: never, calls });

  await waitForFirstRender(page, 1234);

  expect(calls).toEqual({ locatorTimeout: 1234, urlTimeout: 1234 });
});

test("resolves when the card becomes visible while the URL never matches", async () => {
  const page = fakePage({ locator: async () => {}, url: never });

  await expect(waitForFirstRender(page, 50)).resolves.toBeUndefined();
});

test("resolves when the URL matches while the card never becomes visible", async () => {
  const page = fakePage({ locator: never, url: async () => {} });

  await expect(waitForFirstRender(page, 50)).resolves.toBeUndefined();
});
