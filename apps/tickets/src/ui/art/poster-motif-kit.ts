import { n } from "./poster-rng.js";

/**
 * What a motif is: one object drawn as a silhouette in a 100×100 box, standing on y≈96 when it stands at all. It is
 * drawn in three inks the layout hands it: `f` the silhouette, `g` its lit parts (a flame, a window, an eye), `d` the
 * cut-out details (the field showing through). `words` are what in a title calls it up; `rank` breaks ties when a
 * title names two things (the higher wins).
 */
export interface Ink {
  f: string;
  g: string;
  d: string;
}

export interface Motif {
  id: string;
  words: readonly string[];
  rank: number;
  draw(k: Ink): string;
}

/** A regular star of `points` points about (cx, cy). */
export function starPoints(cx: number, cy: number, outer: number, inner: number, points: number, turn = -Math.PI / 2): string {
  const out: string[] = [];
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = turn + (i * Math.PI) / points;
    out.push(`${n(cx + r * Math.cos(a))},${n(cy + r * Math.sin(a))}`);
  }
  return out.join(" ");
}

/** A cog's outline (teeth on a ring), with its hole cut out (even-odd). */
export function gearPath(cx: number, cy: number, outer: number, inner: number, hole: number, teeth: number): string {
  const step = (Math.PI * 2) / teeth;
  let d = "";
  for (let i = 0; i < teeth; i++) {
    const a = i * step;
    const pt = (r: number, t: number) => `${n(cx + r * Math.cos(a + t * step))},${n(cy + r * Math.sin(a + t * step))}`;
    d += `${i === 0 ? "M" : "L"}${pt(inner, 0)}L${pt(outer, 0.12)}L${pt(outer, 0.42)}L${pt(inner, 0.54)}`;
  }
  return `${d}ZM${n(cx + hole)},${cy}a${hole},${hole} 0 1 0 ${-2 * hole},0a${hole},${hole} 0 1 0 ${2 * hole},0Z`;
}

/** Six arms with two branches each, as strokes. */
export function snowflakeArms(cx: number, cy: number, r: number): string {
  let d = "";
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3 - Math.PI / 2;
    const at = (t: number, off = 0) => [cx + r * t * Math.cos(a + off), cy + r * t * Math.sin(a + off)] as const;
    const [x1, y1] = at(1);
    d += `M${cx},${cy}L${n(x1)},${n(y1)}`;
    for (const t of [0.45, 0.72]) {
      const [bx, by] = at(t);
      const len = r * (t === 0.45 ? 0.32 : 0.22);
      for (const s of [-1, 1]) d += `M${n(bx)},${n(by)}l${n(len * Math.cos(a + s * 0.8))},${n(len * Math.sin(a + s * 0.8))}`;
    }
  }
  return d;
}
