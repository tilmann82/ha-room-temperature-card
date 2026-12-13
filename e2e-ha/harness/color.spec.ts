import { expect, test } from "@playwright/test";
import { contrastRatio, luminance, parseAlpha, parseRgb } from "../../test-support/color";

// Harness test for the shared color helpers (ADR 0004, "Darstellung"): used by e2e/ and e2e-ha/.

test("parseRgb reads the channels of an rgb color", () => {
  expect(parseRgb("rgb(33, 150, 243)")).toEqual([33, 150, 243]);
});

test("parseRgb ignores the alpha channel of an rgba color", () => {
  expect(parseRgb("rgba(1, 2, 3, 0.5)")).toEqual([1, 2, 3]);
});

test("parseRgb throws a clear error for a value that is not an rgb color", () => {
  expect(() => parseRgb("transparent")).toThrow("Not an rgb color: transparent");
});

test("parseAlpha is 1 for an rgb color without alpha channel", () => {
  expect(parseAlpha("rgb(33, 150, 243)")).toBe(1);
});

test("parseAlpha reads the alpha channel of an rgba color", () => {
  expect(parseAlpha("rgba(1, 2, 3, 0.5)")).toBe(0.5);
});

test("parseAlpha is 0 for a fully transparent color", () => {
  expect(parseAlpha("rgba(0, 0, 0, 0)")).toBe(0);
});

test("luminance is 0 for black and 1 for white", () => {
  expect(luminance([0, 0, 0])).toBe(0);
  expect(luminance([255, 255, 255])).toBeCloseTo(1, 5);
});

test("contrastRatio between black and white is 21", () => {
  expect(contrastRatio([0, 0, 0], [255, 255, 255])).toBeCloseTo(21, 5);
});

test("contrastRatio does not depend on the order of the colors", () => {
  expect(contrastRatio([10, 120, 30], [250, 250, 250])).toBe(
    contrastRatio([250, 250, 250], [10, 120, 30]),
  );
});

test("contrastRatio of identical colors is 1", () => {
  expect(contrastRatio([90, 90, 90], [90, 90, 90])).toBe(1);
});
