/**
 * THE HERO SCENE'S TUNING: every constant of the workspaces scene, once. The model (layout, schedule) and the layers
 * read them from here and restate none. The frame budget's constants are kalanu's (src/ambient/globe/tuning.ts).
 *
 * The run's timings were searched (by simulating every moment of a long stretch) so that, with five workspaces
 * started a fifth of a run apart, at least three agents are in flight at any moment, and no frame is still.
 */

/** An agent's arrival: a flight from off the scene to its first door, seconds. */
export const ARRIVE_S = 2.0;
/** At a door: the agent acts (the spark leaves for the tile), then hops to the next door. */
export const ACT_S = 0.6;
export const HOP_S = 1.1;
/** What an action does on screen lasts longer than the stop at the door: its response comes back during the hop. */
export const EFFECT_S = 1.15;
/** The verdict lands as the last action's effect ends, and the agent leaves. */
export const VERDICT_S = 0.6;
export const LEAVE_S = 1.5;
/** The workspaces' runs start this share of a run apart, in this order: a fifth each, never in step. */
export const RUN_ORDER = [0, 2, 4, 1, 3] as const;
/** After landing: the trail retracts, the contrail fades, the ripple spreads (kalanu's values). */
export const RETRACT_S = 0.5;
export const CONTRAIL_FADE_S = 1.0;
export const RIPPLE_S = 1.0;
export const ARC_SAMPLES = 40;
/** The bright head of the trail, as a share of the arc, drawn in TRAIL_STEPS segments. */
export const TRAIL = 0.42;
export const TRAIL_STEPS = 18;
/** A traveler's badge diameter (CSS px): wide, compact; and the mark's share of it. */
export const CHIP_PX: readonly [number, number] = [44, 34];
export const GLYPH_SHARE = 0.6;
/** The dot field behind the scene: its pitch (CSS px) and how far a head lights it (CSS px). */
export const DOT_PITCH = 20;
export const DOT_REACH = 90;

/** The device-pixel ratio is capped here, and the governor's first step lowers it to GOVERNED_DPR. */
export const MAX_DPR = 2;
export const GOVERNED_DPR = 1.25;
/** A resumed loop never jumps the scene forward by the time it was paused. */
export const MAX_STEP_S = 0.1;
/** The governor: over a window of frames, the average draw ms and delivered interval ms past which it steps down. */
export const GOVERN_WINDOW = 90;
export const GOVERN_MS: readonly [number, number] = [12, 26];
export const GOVERN_INTERVAL_MS: readonly [number, number] = [36, 70];
/** The still a reduced-motion reader sees (and the live loop's first frame): a moment with every workspace at work. */
export const STILL_T = 31.4;
