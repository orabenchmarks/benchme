import { rgba } from "./palette";
import type { AmbientPalette, Rgb } from "./seam";
import { DOT_PITCH } from "./tuning";

/**
 * THE DOT FIELD behind the scene, on a 2D canvas, so the scene stands on its own where there is no GPU: a quiet grid
 * that swells slowly, lit around whatever is happening (an agent's badge, a door at work, a tile it touched) in that
 * thing's colour, and stirred by rings that spread from a landing and from a verdict.
 */
export type Light =
  | { readonly kind: "glow"; readonly x: number; readonly y: number; readonly r: number; readonly color: Rgb; readonly k: number }
  | { readonly kind: "ring"; readonly x: number; readonly y: number; readonly r: number; readonly w: number; readonly color: Rgb; readonly k: number };

/** How much `light` lights a point `d` away from it, 0..1. */
export function lightAt(light: Light, d: number): number {
  if (light.kind === "glow") return light.k * Math.exp(-(d * d) / (light.r * light.r));
  const x = (d - light.r) / light.w;
  return light.k * Math.exp(-x * x);
}

export function drawDots(ctx: CanvasRenderingContext2D, w: number, h: number, t: number, lights: readonly Light[], p: AmbientPalette, pitch = DOT_PITCH): void {
  const base = rgba(p.fg, 1);
  const quiet = p.dark ? 0.06 : 0.075;
  const swell = p.dark ? 0.05 : 0.045;
  const size = 1.6;
  ctx.fillStyle = base;
  const half = pitch / 2;
  for (let y = half; y < h; y += pitch) {
    for (let x = half; x < w; x += pitch) {
      // a slow swell travelling across the field, and a faint twinkle of its own for each dot
      const wave = 0.5 + 0.5 * Math.sin(t * 0.55 - x * 0.012 - y * 0.018);
      const twinkle = 0.5 + 0.5 * Math.sin(t * 1.7 + x * 12.9898 + y * 78.233);
      let lit = 0;
      let color: Rgb | null = null;
      for (const l of lights) {
        const v = lightAt(l, Math.hypot(x - l.x, y - l.y));
        if (v > lit) {
          lit = v;
          color = l.color;
        }
      }
      ctx.globalAlpha = quiet + swell * wave * (0.7 + 0.3 * twinkle);
      ctx.fillRect(x - size / 2, y - size / 2, size, size);
      if (color && lit > 0.02) {
        const s = size * (1 + 1.3 * lit);
        ctx.fillStyle = rgba(color, 1);
        ctx.globalAlpha = Math.min(1, lit * (p.dark ? 0.95 : 0.8));
        ctx.fillRect(x - s / 2, y - s / 2, s, s);
        ctx.fillStyle = base;
      }
    }
  }
  ctx.globalAlpha = 1;
}
