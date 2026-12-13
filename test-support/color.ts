// Shared color helpers for the browser tests of this card (e2e/ and e2e-ha/, ADR 0004, "Darstellung").
// Pure functions, no browser needed.

export type Rgb = [number, number, number];

/** Reads the channels of a computed `rgb(...)`/`rgba(...)` color; throws for anything else. */
export function parseRgb(value: string): Rgb {
  const match = value.match(/rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)/);
  if (!match) throw new Error(`Not an rgb color: ${value}`);
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

/** Alpha channel of a computed `rgb(...)`/`rgba(...)` color (1 when there is none); throws for anything else. */
export function parseAlpha(value: string): number {
  parseRgb(value);
  const match = value.match(/rgba\(\s*\d+,\s*\d+,\s*\d+,\s*([\d.]+)\s*\)/);
  return match ? Number(match[1]) : 1;
}

function linearize(channel: number): number {
  const c = channel / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** Relative luminance after WCAG 2.1. */
export function luminance([r, g, b]: Rgb): number {
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

/** Contrast ratio after WCAG 2.1 (1 to 21). */
export function contrastRatio(a: Rgb, b: Rgb): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
