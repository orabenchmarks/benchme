/**
 * The stage's camera: for each scene, the part of the world it frames (the terminal, the workspace, the whole run,
 * the ledger, the verdict, the table), and the move from one framing to the next. A framing is a centre and a scale;
 * the world is moved so the centre sits in the middle of the view, never leaving an empty edge where the world is
 * big enough to cover the view.
 */
import { union, type Box, type StoryView } from "./parts";

export type Camera = { cx: number; cy: number; s: number };
/** The view, in world units: always 1000 across; as tall as its box (a phone's stage shows part of its world). */
export type ViewSize = { w: number; h: number };

/** How far each composition may zoom: the wide one in, up to twice, to make small type readable; the tall one barely. */
const ZOOM: Readonly<Record<StoryView["name"], [number, number]>> = { wide: [1, 2], tall: [0.84, 1.24] };

function frameOf(box: Box, view: ViewSize, name: StoryView["name"], margin = 0.9): Camera {
  const [lo, hi] = ZOOM[name];
  const fit = Math.min(view.w / Math.max(box.w, 1), view.h / Math.max(box.h, 1)) * margin;
  return { cx: box.x + box.w / 2, cy: box.y + box.h / 2, s: Math.min(hi, Math.max(lo, fit)) };
}

/** The six framings, one a scene. */
export function framings(v: StoryView, view: ViewSize): Camera[] {
  const followed = v.screens[v.followed]?.box ?? v.wsBox;
  const gwTop: Box = { x: v.gatewayBox.x, y: v.gatewayBox.y, w: v.gatewayBox.w, h: 40 };
  if (v.name === "wide")
    return [
      frameOf(union(v.termBox, gwTop), view, v.name, 0.94),
      frameOf(union(v.wsBox, gwTop), view, v.name, 0.96),
      frameOf(union({ x: 150, y: v.gatewayBox.y - 40, w: 10, h: 10 }, v.gatewayBox, followed, v.ledgerBox, { x: v.wsBox.x + v.wsBox.w, y: 300, w: 1, h: 1 }), view, v.name, 0.97),
      frameOf(v.ledgerBox, view, v.name, 0.86),
      frameOf(union(v.ledgerBox, v.verifierBox), view, v.name, 0.9),
      frameOf(v.slicesBox, view, v.name, 0.97),
    ];
  const agentTop: Box = { x: 40, y: v.gatewayBox.y - 200, w: v.worldW - 80, h: 10 };
  return [
    frameOf(v.termBox, view, v.name, 0.97),
    frameOf(v.wsBox, view, v.name, 0.97),
    frameOf(union(agentTop, v.gatewayBox, followed), view, v.name, 0.97),
    frameOf(v.ledgerBox, view, v.name, 0.92),
    frameOf(union(v.ledgerBox, v.verifierBox), view, v.name, 0.95),
    frameOf(v.slicesBox, view, v.name, 0.97),
  ];
}

const smooth = (t: number) => t * t * (3 - 2 * t);

/** The camera at story time `p` (scene k runs from k to k+1): it moves to scene k's framing at the start of the scene. */
export function cameraAt(frames: readonly Camera[], p: number): Camera {
  const k = Math.max(0, Math.min(frames.length - 1, Math.floor(p)));
  const here = frames[k] as Camera;
  const before = frames[k - 1];
  if (!before) return here;
  const t = smooth(Math.min(1, Math.max(0, (p - k + 0.04) / 0.34)));
  return { cx: before.cx + (here.cx - before.cx) * t, cy: before.cy + (here.cy - before.cy) * t, s: before.s + (here.s - before.s) * t };
}

/** Where the world goes for a camera: its offset in world units (scaled) and its scale. */
export function placement(c: Camera, view: ViewSize, world: { w: number; h: number }): { tx: number; ty: number; s: number } {
  const fit = (centre: number, viewLen: number, worldLen: number) => {
    const len = worldLen * c.s;
    if (len <= viewLen) return (viewLen - len) / 2;
    return Math.min(0, Math.max(viewLen - len, viewLen / 2 - centre * c.s));
  };
  return { tx: fit(c.cx, view.w, world.w), ty: fit(c.cy, view.h, world.h), s: c.s };
}
