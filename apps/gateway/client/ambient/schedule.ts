import { ACT_S, ARRIVE_S, EFFECT_S, HOP_S, LEAVE_S, RUN_ORDER, VERDICT_S } from "./tuning";

/**
 * WHO DOES WHAT, WHEN: each workspace runs one agent at a time, again and again, the next arriving as the last one
 * leaves. A run: the agent flies in to a door, acts through it on one of the sites (a spark to the tile, a row in the
 * ledger), hops to the next door and acts again, and once its last action is in, the verdict lands and it leaves.
 * Every workspace keeps to its own agents and its own tiles: no agent ever reaches into another workspace. Pure and
 * seeded: the frame at time t is a function of t, so a still is just a moment, and a paused scene resumes where it
 * stopped.
 */
export const ACTIONS = 3;
/** A run from its arrival to the end of its departure, and the time between two runs' arrivals in one workspace. */
export const RUN_S = ARRIVE_S + ACTIONS * ACT_S + (ACTIONS - 1) * HOP_S + VERDICT_S + LEAVE_S;
export const PERIOD_S = RUN_S - LEAVE_S;

export interface Run {
  readonly ws: number;
  readonly k: number;
  /** When the run began, seconds. */
  readonly t0: number;
  readonly traveler: number;
  /** The door of each action, and the tile it touches. */
  readonly doors: readonly number[];
  readonly tiles: readonly number[];
}

/** A small, stable hash: the same inputs always give the same draw. */
export function hash(...n: number[]): number {
  let h = 2166136261;
  for (const v of n) {
    h ^= Math.imul(v | 0, 2654435761);
    h = Math.imul(h ^ (h >>> 15), 2246822519);
    h ^= h >>> 13;
  }
  return (h >>> 0) / 4294967296;
}

export type Counts = { travelers: number; doors: number; tiles: number; workspaces: number };

const offsetOf = (ws: number, n: number): number => ((RUN_ORDER[ws % RUN_ORDER.length] ?? ws) / Math.max(n, RUN_ORDER.length)) * PERIOD_S;

function runOf(k: number, ws: number, seed: number, c: Counts): Run {
  // Every workspace's k-th agent: the workspaces hold different agents at once, and a workspace never the same twice in a row.
  const traveler = (k * 7 + ws * 3 + Math.floor(hash(seed, ws, k) * 3)) % c.travelers;
  const start = Math.floor(hash(seed, ws, k, 7) * c.doors);
  const doors = Array.from({ length: ACTIONS }, (_, i) => (start + i) % c.doors);
  const tiles: number[] = [];
  for (let i = 0; i < ACTIONS; i++) {
    let tile = Math.floor(hash(seed, ws, k, 11 + i) * c.tiles);
    while (tiles.includes(tile) && c.tiles > ACTIONS) tile = (tile + 1) % c.tiles;
    tiles.push(tile);
  }
  return { ws, k, t0: k * PERIOD_S + offsetOf(ws, c.workspaces), traveler, doors, tiles };
}

/** The runs on screen in workspace `ws` at time t: the current one, and the last one while it is still leaving. */
export function runsAt(t: number, ws: number, seed: number, c: Counts): { current: Run | null; leaving: Run | null } {
  if (c.travelers === 0 || c.doors === 0 || c.tiles === 0) return { current: null, leaving: null };
  const local = t - offsetOf(ws, c.workspaces);
  if (local < 0) return { current: null, leaving: null };
  const k = Math.floor(local / PERIOD_S);
  const current = runOf(k, ws, seed, c);
  const before = k > 0 ? runOf(k - 1, ws, seed, c) : null;
  return { current, leaving: before && t - before.t0 < RUN_S ? before : null };
}

/** Where a run is at its own time u (seconds since it began). */
export type Phase =
  | { kind: "arrive"; p: number }
  | { kind: "act"; i: number; p: number }
  | { kind: "hop"; i: number; p: number }
  | { kind: "verdict"; p: number }
  | { kind: "leave"; p: number }
  | { kind: "rest" };

export const actStart = (i: number): number => ARRIVE_S + i * (ACT_S + HOP_S);
export const verdictStart = (): number => actStart(ACTIONS - 1) + ACT_S;
export const leaveStart = (): number => verdictStart() + VERDICT_S;

export function phaseOf(u: number): Phase {
  if (u < 0) return { kind: "rest" };
  if (u < ARRIVE_S) return { kind: "arrive", p: u / ARRIVE_S };
  for (let i = 0; i < ACTIONS; i++) {
    const a = actStart(i);
    if (u < a + ACT_S) return { kind: "act", i, p: (u - a) / ACT_S };
    if (i < ACTIONS - 1 && u < a + ACT_S + HOP_S) return { kind: "hop", i, p: (u - a - ACT_S) / HOP_S };
  }
  const v = verdictStart();
  if (u < v + VERDICT_S) return { kind: "verdict", p: (u - v) / VERDICT_S };
  if (u < leaveStart() + LEAVE_S) return { kind: "leave", p: (u - leaveStart()) / LEAVE_S };
  return { kind: "rest" };
}

/** The action whose effect is on screen at u, and how far it is (it outlasts the stop at the door). */
export function effectAt(u: number): { i: number; p: number } | null {
  for (let i = ACTIONS - 1; i >= 0; i--) {
    const e = u - actStart(i);
    if (e >= 0 && e < EFFECT_S) return { i, p: e / EFFECT_S };
  }
  return null;
}

/** How many of its actions a run has in the ledger at u. */
export function doneBy(u: number): number {
  let n = 0;
  for (let i = 0; i < ACTIONS; i++) if (u >= actStart(i) + EFFECT_S * 0.45) n++;
  return n;
}

/** When the ledger's row `i` landed (the time doneBy counts it from). */
export const rowAt = (i: number): number => actStart(i) + EFFECT_S * 0.45;
