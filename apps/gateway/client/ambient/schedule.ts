import { ACT_S, ARRIVE_S, HOP_S, LEAVE_S, RUN_OFFSET_S, RUN_S, VERDICT_S } from "./tuning";

/**
 * WHO DOES WHAT, WHEN: each workspace runs one agent at a time, again and again. A run: the agent flies in to a door,
 * acts through it on one of the sites (a spark to the tile, a row in the ledger), hops to the next door and acts
 * again, and once its last action is in, the verdict lands and it leaves. Every workspace keeps to its own agents and
 * its own tiles: no agent ever reaches into another workspace. Pure and seeded: the frame at time t is a function of
 * t, so a still is just a moment, and a paused scene resumes where it stopped.
 */
export const ACTIONS = 3;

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

/** The run in workspace `ws` at time t (the one under way; runs never overlap within a workspace). */
export function runAt(t: number, ws: number, seed: number, counts: { travelers: number; doors: number; tiles: number }): Run | null {
  if (counts.travelers === 0 || counts.doors === 0 || counts.tiles === 0) return null;
  const local = t - (RUN_OFFSET_S[ws % RUN_OFFSET_S.length] ?? 0);
  if (local < 0) return null;
  const k = Math.floor(local / RUN_S);
  // Three workspaces, three agents at a time, never the same one twice at once.
  const traveler = (ws * 4 + k * 3 + Math.floor(hash(seed, ws, k) * 2)) % counts.travelers;
  const start = Math.floor(hash(seed, ws, k, 7) * counts.doors);
  const doors = Array.from({ length: ACTIONS }, (_, i) => (start + i) % counts.doors);
  const tiles: number[] = [];
  for (let i = 0; i < ACTIONS; i++) {
    let tile = Math.floor(hash(seed, ws, k, 11 + i) * counts.tiles);
    while (tiles.includes(tile) && counts.tiles > ACTIONS) tile = (tile + 1) % counts.tiles;
    tiles.push(tile);
  }
  return { ws, k, t0: k * RUN_S + (RUN_OFFSET_S[ws % RUN_OFFSET_S.length] ?? 0), traveler, doors, tiles };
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

/** How many of its actions a run has finished at u: what its ledger shows. */
export function doneBy(u: number): number {
  let n = 0;
  for (let i = 0; i < ACTIONS; i++) if (u >= actStart(i) + ACT_S * 0.62) n++;
  return n;
}
