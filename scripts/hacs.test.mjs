// Tests for hacs.json (ADR 0005, option 2A, section "Einzelheiten", increment 4).
// Run with: node --test scripts/hacs.test.mjs
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const hacsPath = join(ROOT, "hacs.json");
const readHacs = () => JSON.parse(readFileSync(hacsPath, "utf8"));

describe("hacs.json", () => {
  it("exists at the repo root", () => {
    assert.equal(existsSync(hacsPath), true);
  });

  // ADR 0006 / Karten-Spec AC-53: display name changes from "Raumtemperatur-Karte" (v1.1.0).
  it("Karten-Spec AC-53: has the German display name Raumklima-Karte", () => {
    assert.equal(readHacs().name, "Raumklima-Karte");
  });

  it("points filename at the build output room-temperature-card.js", () => {
    assert.equal(readHacs().filename, "room-temperature-card.js");
  });

  it("hides the default branch", () => {
    assert.equal(readHacs().hide_default_branch, true);
  });

  it("requires Home Assistant 2026.12.0", () => {
    assert.equal(readHacs().homeassistant, "2026.12.0");
  });

  it("does not set content_in_root", () => {
    assert.equal("content_in_root" in readHacs(), false);
  });

  it("does not set zip_release", () => {
    assert.equal("zip_release" in readHacs(), false);
  });

  it("contains only the keys defined in the ADR", () => {
    assert.deepEqual(Object.keys(readHacs()).sort(), [
      "filename",
      "hide_default_branch",
      "homeassistant",
      "name",
    ]);
  });
});
