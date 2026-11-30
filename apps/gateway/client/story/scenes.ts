/**
 * The six scenes, as one picture of story time: `render(view, p)` sets every part for time `p` (scene k runs from k
 * to k+1), so a scene played forwards, backwards or jumped to always shows the same thing at the same time. The
 * scenes: the request typed and its answer streamed (0); the workspace coming up, its sites built from the seed,
 * other runs behind it (1); the errand through each door, each with its own signature, every step landing in the
 * ledger (2); the ledger read line by line (3); the end state scanned, checked, and the verdict (4); the journey's
 * cell in the benchmark's table, which fills, one table for each agent (5).
 */
import { cameraAt, placement, type Camera, type ViewSize } from "./camera";
import { pointAt, type Lane, type StoryView } from "./parts";

export const SCENES = 6;
/** How long each scene plays, in seconds, once the reader has scrolled to it. */
export const SCENE_SECONDS: readonly number[] = [2.8, 2.6, 4.8, 2.4, 2.8, 3.2];

const c01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const span = (p: number, a: number, b: number) => c01((p - a) / (b - a));
const smooth = (t: number) => t * t * (3 - 2 * t);
const out3 = (t: number) => 1 - (1 - t) ** 3;
const bump = (p: number, a: number, b: number) => Math.sin(Math.PI * span(p, a, b));
const hold = (p: number, a: number, b: number, c: number, d: number) => Math.min(span(p, a, b), 1 - span(p, c, d));
const f3 = (v: number) => String(Math.round(v * 1000) / 1000);
const units = (v: number) => `calc(${f3(v)} * var(--u))`;

/** Writes a style only when it changes: a scene sets every part every frame, and most stay as they were. */
export class Styler {
  private last = new WeakMap<Element, Map<string, string>>();
  set(el: HTMLElement | SVGElement | null | undefined, prop: string, value: string): void {
    if (!el) return;
    let seen = this.last.get(el);
    if (!seen) {
      seen = new Map();
      this.last.set(el, seen);
    }
    if (seen.get(prop) === value) return;
    seen.set(prop, value);
    el.style.setProperty(prop, value);
  }
}

export type RenderContext = { view: ViewSize; frames: readonly Camera[] };
/** Where the stage's light should sit (per cent of the view) and how bright the moment is. */
export type Light = { fx: number; fy: number; fk: number };

/** Each door's call reaches the site this far into the door's turn: a click, a request, a tool call. */
const LANDS: Readonly<Record<string, number>> = { page: 0.58, rest: 0.46, mcp: 0.62, webmcp: 0.64 };

type Focus = { term: number; gw: number; agent: number; ws: number; screens: number; ledger: number; verifier: number };
type Glow = { screens: number[]; rows: number[]; rowIn: number[]; doors: number[]; agent: number; fk: number; focus: Focus };

/** How bright each part of the stage is in each scene: what the scene is about at full, the rest stepped back. */
const FOCUS: readonly Focus[] = [
  { term: 1, gw: 1, agent: 1, ws: 1, screens: 1, ledger: 1, verifier: 1 },
  { term: 0.32, gw: 0.42, agent: 1, ws: 1, screens: 1, ledger: 0.75, verifier: 0.75 },
  { term: 0.3, gw: 1, agent: 1, ws: 1, screens: 0.55, ledger: 1, verifier: 0.6 },
  { term: 0.3, gw: 0.4, agent: 0.4, ws: 1, screens: 0.4, ledger: 1, verifier: 0.5 },
  { term: 0.3, gw: 0.4, agent: 0.4, ws: 1, screens: 0.4, ledger: 0.8, verifier: 1 },
  { term: 0.3, gw: 0.4, agent: 0.4, ws: 1, screens: 0.4, ledger: 0.8, verifier: 1 },
];

/** The focus at story time `p`: it moves with the camera, at the start of each scene. */
function focusAt(p: number): Focus {
  const k = Math.max(0, Math.min(FOCUS.length - 1, Math.floor(p)));
  const here = FOCUS[k] as Focus;
  const before = FOCUS[k - 1];
  if (!before) return here;
  const t = smooth(span(p, k, k + 0.3));
  const mixed = {} as Focus;
  for (const key of Object.keys(here) as (keyof Focus)[]) mixed[key] = before[key] + (here[key] - before[key]) * t;
  return mixed;
}

function travel(st: Styler, el: HTMLElement | null | undefined, lane: Lane | undefined, f: number, alpha: number, back = false): void {
  if (!el) return;
  st.set(el, "opacity", f3(alpha));
  if (!lane) return;
  const [x, y] = pointAt(lane.pts, back ? 1 - smooth(f) : smooth(f));
  st.set(el, "--cx", f3(x));
  st.set(el, "--cy", f3(y));
  st.set(el, "--cs", f3(0.82 + 0.18 * alpha));
}

const laneOf = (v: StoryView, kind: Lane["kind"], slot = 0) => v.lanes.find((l) => l.kind === kind && l.slot === slot);

function mintScene(v: StoryView, p: number, st: Styler, g: Glow): void {
  const typing: [number, number][] = [
    [0.04, 0.17],
    [0.17, 0.27],
    [0.27, 0.38],
  ];
  let line = 0;
  let col = 2;
  v.cmds.forEach((c, i) => {
    const [a, b] = typing[i] ?? [0.38, 0.38];
    const k = span(p, a, b);
    const n = Math.round(c.len * k);
    st.set(c.type, "width", k >= 1 ? "auto" : `${n + 2}ch`);
    st.set(c.type, "text-overflow", k >= 1 ? "ellipsis" : "clip");
    st.set(c.el, "visibility", k > 0 || i === 0 ? "visible" : "hidden");
    if (p >= a) {
      line = i;
      col = 2 + n;
    }
  });
  let shown = 0;
  v.outs.forEach((el, j) => {
    const a = 0.56 + 0.052 * j;
    const k = out3(span(p, a, a + 0.06));
    if (k > 0.5) shown = j + 1;
    st.set(el, "opacity", f3(k));
    st.set(el, "transform", `translateY(${f3((1 - k) * 0.4)}em)`);
  });
  if (p >= 0.56) {
    line = v.cmds.length + shown + 0.31;
    col = 0;
  }
  st.set(v.caret, "--kx", f3(col));
  st.set(v.caret, "--ky", f3(line));
  st.set(v.caret, "opacity", p < 1.6 ? "1" : "0");
  const req = laneOf(v, "req");
  st.set(req?.line, "opacity", f3(span(p, 0.32, 0.4)));
  travel(st, v.reqChip, req, span(p, 0.38, 0.55), hold(p, 0.37, 0.4, 0.52, 0.56));
  st.set(req?.flow, "opacity", f3(hold(p, 0.36, 0.4, 0.58, 0.66) * 0.9));
  st.set(v.gateway, "opacity", f3(span(p, 0.3, 0.44) * g.focus.gw));
  st.set(v.gateway, "--on", f3(Math.max(bump(p, 0.5, 0.84), 0.8 * bump(p, 1.0, 1.22))));
  g.fk = Math.max(g.fk, 0.5 * bump(p, 0.5, 0.84));
}

function workspaceScene(v: StoryView, p: number, st: Styler, g: Glow): void {
  const mint = laneOf(v, "mint");
  st.set(mint?.line, "opacity", f3(span(p, 1.0, 1.06)));
  travel(st, v.mintChip, mint, span(p, 1.02, 1.18), hold(p, 1.01, 1.04, 1.15, 1.19));
  st.set(mint?.flow, "opacity", f3(hold(p, 1.0, 1.04, 1.18, 1.26) * 0.9));
  const kw = out3(span(p, 1.1, 1.26));
  st.set(v.ws, "opacity", f3(kw));
  st.set(v.ws, "transform", `scale(${f3(0.965 + 0.035 * kw)})`);
  st.set(v.ws, "--on", f3(0.9 * bump(p, 1.1, 1.55)));
  st.set(v.wsHead, "opacity", f3(span(p, 1.18, 1.28)));
  v.screens.forEach((s, i) => {
    const a = 1.22 + 0.055 * i;
    const k = out3(span(p, a, a + 0.12));
    st.set(s.el, "opacity", f3(k * (i === v.followed ? 1 : g.focus.screens)));
    st.set(s.el, "transform", `translateY(${units((1 - k) * 10)}) scale(${f3(0.94 + 0.06 * k)})`);
    st.set(s.page, "clip-path", `inset(0 0 ${f3((1 - span(p, a + 0.04, a + 0.18)) * 100)}% 0)`);
    g.screens[i] = Math.max(g.screens[i] ?? 0, 0.7 * bump(p, a + 0.06, a + 0.26));
  });
  st.set(v.inbox, "opacity", f3(span(p, 1.56, 1.66) * g.focus.screens));
  const kp = span(p, 1.6, 1.72);
  st.set(v.ledger, "opacity", f3(kp * g.focus.ledger));
  st.set(v.verifier, "opacity", f3(kp * g.focus.verifier));
  v.ghostWs.forEach((el, i) => st.set(el, "opacity", f3(span(p, 1.62 + 0.06 * i, 1.8 + 0.06 * i) * g.focus.ws)));
  v.ghostAgents.forEach((el, i) => st.set(el, "opacity", f3(span(p, 1.7 + 0.05 * i, 1.84 + 0.05 * i) * g.focus.agent)));
  for (const lane of v.lanes.filter((l) => l.kind === "ghost")) {
    st.set(lane.line, "opacity", f3(span(p, 1.7, 1.86) * g.focus.agent));
    st.set(lane.flow, "opacity", f3(span(p, 1.74, 1.86) * 0.45 * g.focus.agent));
  }
  st.set(v.alone, "--on", f3(bump(p, 1.78, 2.0)));
}

function doorsScene(v: StoryView, p: number, st: Styler, g: Glow): void {
  const ka = out3(span(p, 2.0, 2.12));
  st.set(v.agent, "opacity", f3(ka * g.focus.agent));
  st.set(v.agent, "transform", `scale(${f3(0.7 + 0.3 * ka)})`);
  const n = Math.max(v.doors.length, 1);
  const turn = 0.78 / n;
  const followed = v.followed;
  v.doors.forEach((d, i) => {
    const k = out3(span(p, 2.04 + 0.04 * i, 2.16 + 0.04 * i));
    st.set(d.el, "opacity", f3(k * g.focus.gw));
    st.set(d.el, "transform", `translateX(${units((1 - k) * -10)})`);
    const a = 2.16 + i * turn;
    const b = a + turn;
    const at = (x: number) => a + x * turn;
    const lane = laneOf(v, "door", i);
    st.set(lane?.line, "opacity", f3(span(p, 2.06, 2.2) * g.focus.gw));
    st.set(lane?.line, "stroke", p >= a ? `color-mix(in srgb,var(--d-${d.door}) 45%,transparent)` : "");
    st.set(lane?.flow, "opacity", f3(hold(p, a, at(0.06), at(0.94), b + 0.02) * 0.95));
    st.set(lane?.flow, "--lc", `var(--d-${d.door})`);
    g.doors[i] = Math.max(g.doors[i] ?? 0, p < a ? 0 : Math.max(0.25 * span(p, a, at(0.5)), bump(p, a, b)));
    g.agent = Math.max(g.agent, bump(p, a, b));
    const chip = (j: number) => v.chips.find((c) => c.slot === i && c.i === j)?.el;
    const go = (j: number, from: number, to: number, back = false) => travel(st, chip(j), lane, span(p, at(from), at(to)), hold(p, at(from - 0.01), at(from + 0.05), at(to - 0.05), at(to + 0.01)), back);
    switch (d.door) {
      case "page":
        go(0, 0.04, 0.4);
        break;
      case "rest":
        go(0, 0.04, 0.46);
        go(1, 0.5, 0.92, true);
        break;
      case "mcp":
        go(2, 0.0, 0.28);
        go(0, 0.3, 0.62);
        go(1, 0.66, 0.96, true);
        break;
      default:
        go(2, 0.0, 0.3, true);
        go(0, 0.32, 0.64);
        go(1, 0.68, 0.97, true);
    }
    const land = at(LANDS[d.door] ?? 0.5);
    g.screens[followed] = Math.max(g.screens[followed] ?? 0, bump(p, land - 0.05, land + 0.12));
    g.rowIn[i] = out3(span(p, land, land + 0.06));
    g.rows[i] = Math.max(g.rows[i] ?? 0, bump(p, land, land + 0.14));
    g.fk = Math.max(g.fk, 0.35 * bump(p, land - 0.05, land + 0.18));
    if (d.door === "page") clickScene(v, p, st, at);
  });
}

/** The pages' door: the cursor goes to the search on the site's front page, clicks, and the results come up. */
function clickScene(v: StoryView, p: number, st: Styler, at: (x: number) => number): void {
  const screen = v.screens[v.followed];
  const target = v.target;
  let tx = 62;
  let ty = 56;
  if (screen && target && screen.el.offsetWidth > 0) {
    let x = target.offsetWidth * 0.86;
    let y = target.offsetHeight * 0.5;
    for (let el: HTMLElement | null = target; el && el !== screen.el; el = el.offsetParent as HTMLElement | null) {
      x += el.offsetLeft;
      y += el.offsetTop;
    }
    tx = (x / screen.el.offsetWidth) * 100;
    ty = (y / screen.el.offsetHeight) * 100;
  }
  const km = smooth(span(p, at(0.3), at(0.56)));
  st.set(v.cursor, "--kx", `${f3(80 + (tx - 80) * km)}%`);
  st.set(v.cursor, "--ky", `${f3(94 + (ty - 94) * km)}%`);
  st.set(v.cursor, "opacity", f3(hold(p, at(0.26), at(0.32), at(0.92), at(1.02))));
  const kc = span(p, at(0.56), at(0.82));
  st.set(v.click, "--kx", `${f3(tx)}%`);
  st.set(v.click, "--ky", `${f3(ty)}%`);
  st.set(v.click, "opacity", f3(kc > 0 && kc < 1 ? 1 - kc : 0));
  st.set(v.click, "--ks", f3(0.4 + 1.4 * kc));
  st.set(v.viewNext, "opacity", f3(span(p, at(0.6), at(0.78))));
}

function ledgerScene(v: StoryView, p: number, st: Styler, g: Glow): void {
  v.rows.forEach((row, i) => {
    const appear = g.rowIn[i] ?? 0;
    const a = 3.24 + 0.15 * i;
    const read = bump(p, a, a + 0.28);
    st.set(row, "opacity", f3(appear));
    st.set(row, "transform", `translateX(${units((1 - appear) * -8)})`);
    st.set(row, "--on", f3(Math.max(g.rows[i] ?? 0, read)));
    g.doors[i] = Math.max(g.doors[i] ?? 0, 0.25 + 0.75 * read);
  });
}

function verdictScene(v: StoryView, p: number, st: Styler, g: Glow): void {
  st.set(v.scan, "opacity", f3(hold(p, 4.06, 4.12, 4.46, 4.54)));
  st.set(v.scan, "transform", `translateX(${f3(span(p, 4.08, 4.5) * 355)}%)`);
  v.checks.forEach((el, i) => {
    const k = out3(span(p, 4.3 + 0.1 * i, 4.42 + 0.1 * i));
    st.set(el, "--tick", f3(k));
    st.set(el, "opacity", f3(0.3 + 0.7 * k));
  });
  const kv = out3(span(p, 4.68, 4.82));
  st.set(v.verdict, "opacity", f3(kv));
  st.set(v.verdict, "transform", `scale(${f3(1.3 - 0.3 * kv)})`);
  st.set(v.ws, "--ok", f3(span(p, 4.68, 4.8) * (1 - 0.65 * span(p, 4.9, 5.3))));
  g.fk = Math.max(g.fk, bump(p, 4.64, 5.2));
}

function tableScene(v: StoryView, p: number, st: Styler, g: Glow): void {
  const kt = out3(span(p, 5.06, 5.24));
  st.set(v.slices, "opacity", f3(kt));
  st.set(v.slices, "visibility", kt > 0 ? "visible" : "hidden");
  st.set(v.slices, "transform", `translateY(${units((1 - kt) * 14)}) scale(${f3(0.97 + 0.03 * kt)})`);
  const rows = 12;
  const cols = 4;
  let followedRow = -1;
  for (const cell of v.cells) {
    if (cell.el.classList.contains("is-followed")) {
      followedRow = cell.r;
      st.set(cell.el, "transform", `scale(${f3(1 + 0.22 * bump(p, 5.24, 5.44))})`);
      continue;
    }
    const t0 = 5.34 + 0.44 * ((cell.r + cell.c * 1.4) / (rows + cols * 1.4));
    st.set(cell.el, "--lit", f3(out3(span(p, t0, t0 + 0.08))));
  }
  for (const area of v.areas) st.set(area, "--on", f3(Number(area.dataset.r) === followedRow ? span(p, 5.24, 5.34) : 0));
  v.layers.forEach((el, i) => st.set(el, "opacity", f3(span(p, 5.74 + 0.05 * i, 5.86 + 0.05 * i))));
  st.set(v.slicesFoot, "opacity", f3(span(p, 5.78, 5.9)));
  g.fk = Math.max(g.fk, 0.6 * bump(p, 5.2, 5.6));
}

/** Everything at story time `p`; answers where the light should be. */
export function render(v: StoryView, p: number, st: Styler, ctx: RenderContext): Light {
  const cam = cameraAt(ctx.frames, p);
  const at = placement(cam, ctx.view, { w: v.worldW, h: v.worldH });
  st.set(v.world, "transform", `translate(${units(at.tx)},${units(at.ty)}) scale(${f3(at.s)})`);
  const g: Glow = { screens: [], rows: [], rowIn: [], doors: [], agent: 0, fk: 0, focus: focusAt(p) };
  st.set(v.term, "opacity", f3(g.focus.term));
  mintScene(v, p, st, g);
  workspaceScene(v, p, st, g);
  doorsScene(v, p, st, g);
  ledgerScene(v, p, st, g);
  verdictScene(v, p, st, g);
  tableScene(v, p, st, g);
  v.screens.forEach((s, i) => st.set(s.el, "--on", f3(g.screens[i] ?? 0)));
  v.doors.forEach((d, i) => st.set(d.el, "--on", f3(g.doors[i] ?? 0)));
  st.set(v.agent, "--on", f3(g.agent));
  return { fx: ((cam.cx * at.s + at.tx) / ctx.view.w) * 100, fy: ((cam.cy * at.s + at.ty) / ctx.view.h) * 100, fk: g.fk };
}
