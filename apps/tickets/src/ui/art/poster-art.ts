import { type Box, type Ctx, shade } from "./poster-canvas.js";
import type { Plan } from "./poster-plan.js";
import { n, Rng } from "./poster-rng.js";

/**
 * A plan drawn as an SVG document: the layout's picture, then what every print has (a film of grain, a vignette),
 * and on a backdrop a dark fade over the left third where the page sets its text. No text is ever drawn here.
 */
export function drawArt(plan: Plan, wide: boolean): string {
  const W = wide ? 1600 : 400;
  const H = wide ? 900 : 600;
  const calmTop = wide ? 0 : plan.calmTop;
  const calmBot = wide ? 0 : plan.calmBot;
  const st: Box = wide ? { x: 560, y: 90, w: 960, h: 720 } : { x: 30, y: calmTop + 8, w: 340, h: Math.max(160, H - calmTop - calmBot - 16) };
  let next = 0;
  const c: Ctx = { W, H, wide, st, calmTop, calmBot, p: plan.palette, r: new Rng(plan.seed), motif: plan.motif, defs: [], id: (name) => `${name}${next++}` };
  const body = plan.layout.draw(c);
  const p = plan.palette;
  const grain = `<filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="${wide ? 0.62 : 0.85}" numOctaves="2" seed="${plan.seed % 97}" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/></filter>`;
  const vig = `<radialGradient id="vig" cx=".5" cy=".46" r=".72"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="${p.light ? 0.22 : 0.55}"/></radialGradient>`;
  const fade = wide
    ? `<linearGradient id="left" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${shade(p)}" stop-opacity=".96"/><stop offset=".55" stop-color="${shade(p)}" stop-opacity=".6"/><stop offset="1" stop-color="${shade(p)}" stop-opacity="0"/></linearGradient>`
    : "";
  let over = `<rect width="${W}" height="${H}" filter="url(#grain)" opacity="${p.light ? 0.3 : 0.22}" style="mix-blend-mode:${p.light ? "multiply" : "overlay"}"/>`;
  over += `<rect width="${W}" height="${H}" fill="url(#vig)"/>`;
  if (wide) over += `${p.light ? `<rect width="${W}" height="${H}" fill="#000" opacity=".22"/>` : ""}<rect width="${n(W * 0.62)}" height="${H}" fill="url(#left)"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice"><defs>${grain}${vig}${fade}${c.defs.join("")}</defs><rect width="${W}" height="${H}" fill="${p.bg}"/>${body}${over}</svg>`;
}
