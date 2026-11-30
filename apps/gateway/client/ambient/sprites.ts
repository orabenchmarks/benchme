import { mix, rgba } from "./palette";
import type { AmbientPalette, Rgb, Traveler } from "./seam";
import { GLYPH_SHARE } from "./tuning";

/**
 * THE TRAVELERS' BADGES (after kalanu-site's src/ambient/globe/marks.ts): each agent's mark in a ring of its maker's
 * colour, with a soft halo, pre-rendered once per theme and size at the device ratio, so a frame only blits them.
 */
export interface Sprite {
  readonly halo: HTMLCanvasElement;
  readonly haloPx: number;
  readonly chip: HTMLCanvasElement;
  readonly chipBox: number;
}

const HALO_CHIPS = 2.7;
const PAD = 2;
const RING = 2;

function canvasOf(px: number, dpr: number) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = Math.ceil(px * dpr);
  const ctx = canvas.getContext("2d");
  ctx?.scale(dpr, dpr);
  return { canvas, ctx };
}

/** A traveler's colour in this theme. */
export const hueOf = (t: Traveler, p: AmbientPalette): Rgb => (p.dark ? t.color.dark : t.color.light);

export function drawMark(ctx: CanvasRenderingContext2D, t: Traveler, cx: number, cy: number, size: number, ink: string): void {
  const [vx, vy, vw, vh] = t.viewBox;
  const k = size / Math.max(vw, vh);
  ctx.save();
  ctx.translate(cx - (vw * k) / 2 - vx * k, cy - (vh * k) / 2 - vy * k);
  ctx.scale(k, k);
  ctx.fillStyle = ink;
  for (const p of t.paths) ctx.fill(new Path2D(p.d), p.evenodd ? "evenodd" : "nonzero");
  ctx.restore();
}

export function spriteOf(t: Traveler, p: AmbientPalette, chipPx: number, dpr: number): Sprite {
  const hue = hueOf(t, p);
  const haloPx = chipPx * HALO_CHIPS;
  const halo = canvasOf(haloPx, dpr);
  if (halo.ctx) {
    const mid = haloPx / 2;
    const g = halo.ctx.createRadialGradient(mid, mid, 0, mid, mid, mid);
    g.addColorStop(0, rgba(hue, p.dark ? 0.55 : 0.3));
    g.addColorStop(0.34, rgba(hue, p.dark ? 0.18 : 0.1));
    g.addColorStop(1, rgba(hue, 0));
    halo.ctx.fillStyle = g;
    halo.ctx.fillRect(0, 0, haloPx, haloPx);
  }
  const chipBox = chipPx + PAD * 2;
  const chip = canvasOf(chipBox, dpr);
  const c = chip.ctx;
  if (c) {
    const mid = chipBox / 2;
    // the badge: a chip of the page's panel, a ring of the maker's colour, the mark itself in that colour
    c.beginPath();
    c.arc(mid, mid, chipPx / 2 - 0.5, 0, Math.PI * 2);
    c.fillStyle = rgba(mix(p.panel, hue, p.dark ? 0.14 : 0.05), 1);
    c.fill();
    c.lineWidth = RING;
    c.strokeStyle = rgba(hue, p.dark ? 0.9 : 0.75);
    c.stroke();
    drawMark(c, t, mid, mid, chipPx * GLYPH_SHARE, rgba(hue, 1));
  }
  return { halo: halo.canvas, haloPx, chip: chip.canvas, chipBox };
}
