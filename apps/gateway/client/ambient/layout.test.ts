import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DESIGN, FRONT_AT, FRONT_SHARE, WS_W, layoutOf } from "./layout";

describe("the hero scene's layout", () => {
  it("is the poster's: the server draws the no-script frame in the same design space, with the same workspace in front", () => {
    const poster = readFileSync(new URL("../../src/landing/hero-scene.ts", import.meta.url), "utf8");
    expect(Number(/const W = (\d+);/.exec(poster)?.[1])).toBe(DESIGN.w);
    expect(Number(/const H = (\d+);/.exec(poster)?.[1])).toBe(DESIGN.h);
    expect(Number(/const FRONT_SHARE = ([\d.]+);/.exec(poster)?.[1])).toBe(FRONT_SHARE);
    expect(Number(/const FRONT_X = ([\d.]+);/.exec(poster)?.[1])).toBe(FRONT_AT.named);
  });

  it("puts the workspace in front in the figure's own column, three quarters of its width, its doors' names clear of the left edge", () => {
    const column = layoutOf({ width: 724, height: 706, inner: 596 });
    const front = column.workspaces[0];
    const half = ((front?.scale ?? 0) * WS_W) / 2;
    expect(front?.cx).toBeCloseTo(596 * FRONT_AT.named);
    expect(half * 2).toBeCloseTo(596 * FRONT_SHARE, 0);
    // Its left wall leaves room for the doors' names (about 70px at this size) inside the column, never over the copy.
    expect((front?.cx ?? 0) - half).toBeGreaterThan(70);
    // A compact scene names no door: its front workspace stands in the middle of its room, the whole scene where the
    // figure has no column (a phone's).
    const whole = layoutOf({ width: 390, height: 359, inner: 390 });
    expect(whole.compact).toBe(true);
    expect(whole.workspaces[0]?.cx).toBe(195);
    expect(whole.inner).toBe(390);
  });
});
