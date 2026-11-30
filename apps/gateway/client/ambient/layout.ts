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
  readonly compact: boolean;
  readonly chip: number;
  readonly workspaces: readonly WorkspaceBox[];
}

/** The scene is designed in a 640 × 560 space (the figure's own proportions) and scaled to its box as a whole. */
export const DESIGN = { w: 640, h: 560 } as const;
/** The workspace in front, at full size in the design space. */
const FRONT = Math.min((DESIGN.w * 0.62) / WS_W, (DESIGN.h * 0.5) / WS_H, 1.45);

export function layoutOf(box: { width: number; height: number }): SceneLayout {
  const w = Math.max(1, box.width);
  const h = Math.max(1, box.height);
  const k = Math.min(w / DESIGN.w, h / DESIGN.h);
  const compact = w < 420;
  return {
    w,
    h,
    compact,
    chip: compact ? CHIP_PX[1] : CHIP_PX[0],
    workspaces: [
      { cx: w * 0.47, cy: h * 0.55, scale: FRONT * k, depth: 1, launch: { x: -0.06 * w, y: 0.08 * h }, exit: { x: 0.3 * w, y: -0.12 * h } },
      { cx: w * 0.84, cy: h * 0.19, scale: FRONT * k * 0.66, depth: 0.5, launch: { x: 0.52 * w, y: -0.12 * h }, exit: { x: 1.1 * w, y: 0.42 * h } },
      { cx: w * 0.88, cy: h * 0.86, scale: FRONT * k * 0.74, depth: 0.68, launch: { x: 1.1 * w, y: 0.6 * h }, exit: { x: 0.6 * w, y: 1.1 * h } },
    ],
  };
}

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
