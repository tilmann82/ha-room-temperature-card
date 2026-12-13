import { beforeEach, describe, expect, it, vi } from "vitest";

const entries = () => (window.customCards ?? []).filter((c) => c.type === "room-temperature-card");

describe("index registration", () => {
  beforeEach(() => {
    window.customCards = [];
    vi.resetModules();
  });

  it("AC-25: registers exactly one customCards entry after a single import", async () => {
    await import("./index");

    expect(entries()).toHaveLength(1);
  });

  it("AC-25: keeps exactly one customCards entry when the module is loaded twice", async () => {
    await import("./index");
    vi.resetModules();
    await import("./index");

    expect(entries()).toHaveLength(1);
  });

  it("AC-25: keeps entries of other cards when registering", async () => {
    window.customCards = [{ type: "other-card", name: "Other" }];

    await import("./index");

    expect(window.customCards.map((c) => c.type)).toEqual(["other-card", "room-temperature-card"]);
  });
});
