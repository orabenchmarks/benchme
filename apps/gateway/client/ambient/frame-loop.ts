/**
 * THE FRAME LOOP (ported from ora's kalanu-site, src/ambient/globe/frame-loop.ts): one animation frame at a time
 * while running, none at all while stopped (off screen, a hidden tab, a still). A frame's step is the time since the
 * last one, capped, and a restart measures from the restart: a resumed loop never jumps the scene forward by the pause.
 */
import { GOVERN_INTERVAL_MS, GOVERN_MS, GOVERN_WINDOW, MAX_STEP_S } from "./tuning";

export interface FrameClock {
  request(callback: (now: number) => void): number;
  cancel(id: number): void;
  now(): number;
}

export const browserClock: FrameClock = {
  request: (callback) => requestAnimationFrame(callback),
  cancel: (id) => cancelAnimationFrame(id),
  now: () => performance.now(),
};

export class FrameLoop {
  private id = 0;
  private last = 0;
  private on = false;

  constructor(
    private readonly clock: FrameClock,
    private readonly onFrame: (stepS: number, intervalMs: number) => void,
  ) {}

  get running(): boolean {
    return this.on;
  }

  start(): void {
    if (this.on) return;
    this.on = true;
    this.last = this.clock.now();
    this.id = this.clock.request(this.tick);
  }

  stop(): void {
    if (!this.on) return;
    this.on = false;
    if (this.id) this.clock.cancel(this.id);
    this.id = 0;
  }

  private readonly tick = (now: number): void => {
    this.id = 0;
    if (!this.on) return;
    const interval = now - this.last;
    this.last = now;
    this.onFrame(Math.min(MAX_STEP_S, Math.max(0, interval / 1000)), interval);
    if (this.on) this.id = this.clock.request(this.tick);
  };
}

/** What the governor asks of the loop after a window of frames. */
export type GovernStep = "hold" | "lower" | "stop";

/**
 * A device that keeps missing the budget (its draw time, or the interval the browser delivers) first drops to a
 * lower device ratio, then, if still hopeless, stops on the frame it reached. Never back up: one view, one decision.
 */
export function governStepOf(drawMs: number, intervalMs: number, lowered: boolean): GovernStep {
  if (!lowered) return drawMs > GOVERN_MS[0] || intervalMs > GOVERN_INTERVAL_MS[0] ? "lower" : "hold";
  return drawMs > GOVERN_MS[1] || intervalMs > GOVERN_INTERVAL_MS[1] ? "stop" : "hold";
}

export class Governor {
  private frames = 0;
  private drawMs = 0;
  private intervalMs = 0;
  private lowered = false;

  add(drawMs: number, intervalMs: number): GovernStep {
    this.drawMs += drawMs;
    this.intervalMs += Math.min(intervalMs, 250);
    if (++this.frames < GOVERN_WINDOW) return "hold";
    const step = governStepOf(this.drawMs / this.frames, this.intervalMs / this.frames, this.lowered);
    this.frames = 0;
    this.drawMs = 0;
    this.intervalMs = 0;
    if (step === "lower") this.lowered = true;
    return step;
  }
}
