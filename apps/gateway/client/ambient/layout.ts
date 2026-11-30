import { CHIP_PX } from "./tuning";

/**
 * WHERE THINGS ARE: the scene's box laid out as three workspaces, each a lit cluster of its sites' tiles with its
 * doors on its left wall, a ledger down its right and its verdict at its corner. Pure, from the box alone, so the
 * renderer and the poster place everything by one rule. A workspace is drawn in its own units (WS_W × WS_H, origin at
 * its centre) and placed by `cx, cy, scale`; depth is drawn as size and opacity.
 */
export const WS_W = 300;
export const WS_H = 196;
const TILE = 52;
const GAP = 10;

export interface Pt {
  x: number;
  y: number;
}

export interface WorkspaceBox {
  readonly cx: number;
  readonly cy: number;
  readonly scale: number;
  /** How far back it sits: 1 in front, less behind (drawn dimmer). */
  readonly depth: number;
  /** Where its agents come from and leave to, off the scene. */
  readonly launch: Pt;
  readonly exit: Pt;
}

export interface SceneLayout {
  readonly w: number;
  readonly h: number;
  /** The width the workspace in front is centred in: the figure's own column, or the whole scene where it has none. */
  readonly inner: number;
  readonly compact: boolean;
  readonly chip: number;
  readonly workspaces: readonly WorkspaceBox[];
}

/**
 * The scene is designed in a 640 × 680 space and scaled to its box as a whole: the box is about as tall as it is wide,
 * the size kalanu's globe has in its hero (visual.ts), so the scene is the first screen's picture, not an illustration.
 */
export const DESIGN = { w: 640, h: 680 } as const;
/** The workspace in front, at full size in the design space: three quarters of the figure's width. */
export const FRONT_SHARE = 0.76;
/**
 * Where the workspace in front stands across its room: a little right of the middle where its doors are named on its
 * left wall, so the names stay clear of the scene's soft left edge; in the middle where they are not (compact).
 */
export const FRONT_AT = { named: 0.55, compact: 0.5 } as const;
const FRONT = (DESIGN.w * FRONT_SHARE) / WS_W;

/**
 * Five workspaces: one in front, with real presence, and four behind it, smaller and further back, some running off
 * the figure's edges (the scene bleeds to the window's right edge where the page lets it: `inner` is the width of the
 * figure's own column, `width` the canvas's). Depth is drawn as size, opacity and blur.
 */
export function layoutOf(box: { width: number; height: number; inner?: number }): SceneLayout {
  const w = Math.max(1, box.width);
  const h = Math.max(1, box.height);
  const inner = Math.max(1, Math.min(w, box.inner ?? w));
  const k = Math.min(inner / DESIGN.w, h / DESIGN.h);
  const compact = inner < 420;
  const f = FRONT * k;
  return {
    w,
    h,
    inner,
    compact,
    chip: compact ? CHIP_PX[1] : CHIP_PX[0],
    workspaces: [
      { cx: inner * (compact ? FRONT_AT.compact : FRONT_AT.named), cy: h * 0.56, scale: f, depth: 1, launch: { x: -0.12 * inner, y: 0.08 * h }, exit: { x: 0.24 * inner, y: -0.16 * h } },
      { cx: w * 0.86, cy: h * 0.14, scale: f * 0.56, depth: 0.5, launch: { x: 0.6 * w, y: -0.16 * h }, exit: { x: 1.14 * w, y: 0.3 * h } },
      { cx: w * 0.88, cy: h * 0.9, scale: f * 0.64, depth: 0.62, launch: { x: 1.16 * w, y: 0.62 * h }, exit: { x: 0.66 * w, y: 1.16 * h } },
      { cx: inner * 0.36, cy: h * 0.05, scale: f * 0.44, depth: 0.34, launch: { x: 0.04 * inner, y: -0.22 * h }, exit: { x: 0.62 * inner, y: -0.22 * h } },
      { cx: w * 1.03, cy: h * 0.52, scale: f * 0.5, depth: 0.42, launch: { x: 1.22 * w, y: 0.24 * h }, exit: { x: 1.22 * w, y: 0.78 * h } },
    ],
  };
}

/** Which canvas a workspace is drawn on: the far ones (most blurred), the middle ones, the one in front (sharp). */
export type DepthBand = "far" | "mid" | "front";
export const bandOf = (depth: number): DepthBand => (depth >= 1 ? "front" : depth >= 0.55 ? "mid" : "far");

/** A point of a workspace (its own units) on the scene. */
export const onScene = (ws: WorkspaceBox, x: number, y: number): Pt => ({ x: ws.cx + x * ws.scale, y: ws.cy + y * ws.scale });

/** The tiles, in a workspace's units: four over three, centred between the doors and the ledger. */
export function tileOf(i: number): { x: number; y: number; s: number } {
  const row = i < 4 ? 0 : 1;
  const inRow = row === 0 ? 4 : 3;
  const col = row === 0 ? i : i - 4;
  const left = -8 - (inRow * TILE + (inRow - 1) * GAP) / 2;
  return { x: left + col * (TILE + GAP), y: -WS_H / 2 + 40 + row * (TILE + GAP + 4), s: TILE };
}

/** A door's port on the workspace's left wall, in its units; `n` doors share the wall. */
export function portOf(i: number, n: number): Pt {
  const span = Math.min(118, 38 * (n - 1));
  return { x: -WS_W / 2, y: -10 + (n > 1 ? -span / 2 + (span * i) / (n - 1) : 0) };
}

/** The ledger: a column down the right wall, a row per action. */
export const LEDGER = { x: WS_W / 2 - 26, top: -WS_H / 2 + 40, row: 13 } as const;
/** The verdict sits on the workspace's top right corner. */
export const VERDICT_AT: Pt = { x: WS_W / 2 - 4, y: -WS_H / 2 + 4 };
