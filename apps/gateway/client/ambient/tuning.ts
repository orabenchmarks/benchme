/**
 * THE HERO SCENE'S TUNING: every constant of the workspaces scene, once. The model (layout, schedule) and the layers
 * read them from here and restate none. The frame budget's constants are kalanu's (src/ambient/globe/tuning.ts).
 */

/** One run in one workspace, seconds: an agent arrives, works through the doors, the verdict lands, it leaves. */
export const RUN_S = 11.5;
/** Each workspace's runs start this far apart, so the workspaces never move in step. */
export const RUN_OFFSET_S = [0, 3.9, 7.4] as const;
/** The arrival: a flight from off the scene to the first door, seconds. */
export const ARRIVE_S = 2.4;
/** Between two actions the agent hops to the next door along a short arc. */
export const HOP_S = 0.95;
/** An action: the spark runs from the door to the tile it touches, the tile answers, the ledger ticks. */
export const ACT_S = 1.15;
/** The verdict: its check lands and holds before the agent leaves. */
export const VERDICT_S = 1.6;
/** The departure flight, seconds. */
export const LEAVE_S = 1.6;
/** After landing: the trail retracts and the contrail fades (kalanu's values). */
export const RETRACT_S = 0.55;
export const CONTRAIL_FADE_S = 1.1;
export const RIPPLE_S = 1.1;
export const ARC_SAMPLES = 40;
/** The bright head of the trail, as a share of the arc, drawn in TRAIL_STEPS segments. */
export const TRAIL = 0.45;
export const TRAIL_STEPS = 18;
/** A traveler's badge diameter (CSS px): wide, compact; and the glyph's share of it. */
export const CHIP_PX: readonly [number, number] = [34, 27];
export const GLYPH_SHARE = 0.58;

/** The device-pixel ratio is capped here, and the governor's first step lowers it to GOVERNED_DPR. */
export const MAX_DPR = 2;
export const GOVERNED_DPR = 1.25;
/** A resumed loop never jumps the scene forward by the time it was paused. */
export const MAX_STEP_S = 0.1;
/** The governor: over a window of frames, the average draw ms and delivered interval ms past which it steps down. */
export const GOVERN_WINDOW = 90;
export const GOVERN_MS: readonly [number, number] = [9, 22];
export const GOVERN_INTERVAL_MS: readonly [number, number] = [36, 70];
/** The still a reduced-motion reader sees (and the live loop's first frame): a moment with every workspace at work. */
export const STILL_T = 6.3;
