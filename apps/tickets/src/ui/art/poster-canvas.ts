import type { Ink, Motif } from "./poster-motifs.js";
import type { Palette } from "./poster-palettes.js";
import { mix, n, type Rng } from "./poster-rng.js";
import type { Tag } from "./poster-tags.js";

/** The box a layout puts its subject in. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * What a layout draws with. `W`×`H` is the whole canvas (400×600 for a poster, 1600×900 for a backdrop); `st` is
 * where its subject goes (clear of the lettering on a poster; the right two-thirds on a backdrop); `calmTop` and
 * `calmBot` are the heights at the top and bottom a poster's lettering sits in, which the layout keeps quiet.
 * Gradients and filters a layout needs go in `defs` under ids it names with `id()`.
 */
export interface Ctx {
  W: number;
  H: number;
  wide: boolean;
  st: Box;
  calmTop: number;
  calmBot: number;
  p: Palette;
  r: Rng;
  motif: Motif;
  defs: string[];
  id(name: string): string;
}

/** Where a layout's lettering zones are dark or light: the colour the lettering at the top or bottom sits on. */
export type Zone = "top" | "bottom";

export interface ArtLayout {
  id: string;
  tags: readonly Tag[];
  /** The palettes it is drawn well in. */
  pal: "dark" | "light" | "any";
  /** The kinds of event it suits; all when absent. */
  kinds?: readonly string[];
  /** The colour under a lettering zone, so the lettering can be inked to read on it. */
  tone(p: Palette, zone: Zone): string;
  draw(c: Ctx): string;
}

// ---- small drawing helpers shared by the layouts ----

export const cx = (b: Box): number => b.x + b.w / 2;
export const cy = (b: Box): number => b.y + b.h / 2;
export const unit = (b: Box): number => Math.min(b.w, b.h);

/** A linear gradient into defs; returns `url(#id)`. Stops are [offset 0..1, colour, opacity?]. */
export function linear(c: Ctx, name: string, from: [number, number], to: [number, number], stops: readonly (readonly [number, string, number?])[], user = false): string {
  const id = c.id(name);
  const s = stops.map(([o, col, op]) => `<stop offset="${n(o)}" stop-color="${col}"${op === undefined ? "" : ` stop-opacity="${n(op)}"`}/>`).join("");
  c.defs.push(`<linearGradient id="${id}" x1="${n(from[0])}" y1="${n(from[1])}" x2="${n(to[0])}" y2="${n(to[1])}"${user ? ` gradientUnits="userSpaceOnUse"` : ""}>${s}</linearGradient>`);
  return `url(#${id})`;
}

/** A radial gradient (objectBoundingBox) into defs; returns `url(#id)`. */
export function radial(c: Ctx, name: string, stops: readonly (readonly [number, string, number?])[], at: [number, number] = [0.5, 0.5], r = 0.5): string {
  const id = c.id(name);
  const s = stops.map(([o, col, op]) => `<stop offset="${n(o)}" stop-color="${col}"${op === undefined ? "" : ` stop-opacity="${n(op)}"`}/>`).join("");
  c.defs.push(`<radialGradient id="${id}" cx="${n(at[0])}" cy="${n(at[1])}" r="${n(r)}">${s}</radialGradient>`);
  return `url(#${id})`;
}

/** A vertical sweep of the whole canvas, top colour to bottom colour. */
export const sky = (c: Ctx, top: string, bottom: string, until = 1): string => `<rect width="${c.W}" height="${c.H}" fill="${linear(c, "sky", [0, 0], [0, until], [[0, top], [1, bottom]])}"/>`;

/** A motif placed with its 100×100 box centred on (x, y) at `size` across. */
export function place(m: Motif, k: Ink, x: number, y: number, size: number, extra = ""): string {
  const s = size / 100;
  return `<g transform="translate(${n(x - size / 2)} ${n(y - size / 2)}) scale(${Math.round(s * 1000) / 1000})"${extra}>${m.draw(k)}</g>`;
}

/** A smooth line through points (quadratic midpoints), as path commands starting with M. */
export function smooth(points: readonly (readonly [number, number])[]): string {
  const [first] = points;
  if (!first) return "";
  let d = `M${n(first[0])},${n(first[1])}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i] as readonly [number, number];
    const [x2, y2] = points[i + 1] as readonly [number, number];
    d += `Q${n(x)},${n(y)} ${n((x + x2) / 2)},${n((y + y2) / 2)}`;
  }
  const last = points[points.length - 1] as readonly [number, number];
  return `${d}L${n(last[0])},${n(last[1])}`;
}

/** A rolling ridge across the canvas at height `y` (amplitude `amp`, `bumps` crests), filled down to the bottom. */
export function ridge(c: Ctx, y: number, amp: number, bumps: number, fill: string, extra = ""): string {
  const pts: [number, number][] = [];
  const step = c.W / bumps;
  for (let i = -1; i <= bumps + 1; i++) pts.push([i * step + c.r.range(-step * 0.25, step * 0.25), y + c.r.range(-amp, amp)]);
  return `<path d="${smooth(pts)}L${c.W + step},${c.H}L${-step},${c.H}Z" fill="${fill}"${extra}/>`;
}

/** The ink set a layout hands a motif: silhouette, light, cut-outs. */
export const inkOf = (f: string, g: string, d: string): Ink => ({ f, g, d });

/** A darker version of the palette's darkest tone, for shadows and the backdrop's calm side. */
export const shade = (p: Palette): string => mix(p.deep, "#000000", 0.45);
