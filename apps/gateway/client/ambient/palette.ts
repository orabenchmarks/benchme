import type { AmbientPalette, Rgb } from "./seam";

/**
 * The scene's colours come from the PAGE's own tokens (style.ts: --bg, --surface, --ink, --ink-2, --line), read at
 * mount and again when the colour scheme flips, so the canvas and the poster under it never disagree about the theme.
 */
function rgbOf(value: string, fallback: Rgb): Rgb {
  const v = value.trim();
  const hex = /^#([0-9a-f]{6})$/i.exec(v);
  if (hex) {
    const n = Number.parseInt(hex[1] as string, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const rgb = /^rgba?\((\d+)[ ,]+(\d+)[ ,]+(\d+)/i.exec(v);
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  return fallback;
}

export function readPalette(root: Element): AmbientPalette {
  const s = getComputedStyle(root);
  const page = rgbOf(s.getPropertyValue("--bg"), [249, 247, 242]);
  return {
    dark: page[0] + page[1] + page[2] < 384,
    page,
    panel: rgbOf(s.getPropertyValue("--surface"), page),
    fg: rgbOf(s.getPropertyValue("--ink"), [26, 26, 26]),
    fg2: rgbOf(s.getPropertyValue("--ink-3"), [92, 89, 83]),
    line: rgbOf(s.getPropertyValue("--line"), [227, 223, 207]),
  };
}

export function rgba([r, g, b]: Rgb, a: number): string {
  return `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${a})`;
}

export function mix(a: Rgb, b: Rgb, t: number): Rgb {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

export function hexRgb(hex: string): Rgb {
  return rgbOf(hex, [128, 128, 128]);
}
