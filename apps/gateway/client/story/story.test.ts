import { describe, expect, it } from "vitest";
import { cameraAt, framings, placement, type Camera } from "./camera";
import { pointAt, type Box, type Lane, type Pt, type StoryView } from "./parts";
import { render, SCENES, Styler } from "./scenes";

/** An element as the scenes use one: a style they set properties on, a class or two, data, a box. */
type Fake = { props: Map<string, string>; el: HTMLElement };
function fakes() {
  const all: Fake[] = [];
  const make = (classes: string[] = [], dataset: Record<string, string> = {}): HTMLElement => {
    const props = new Map<string, string>();
    const el = {
      props,
      style: { setProperty: (k: string, v: string) => props.set(k, v) },
      classList: { contains: (c: string) => classes.includes(c) },
      dataset,
      offsetWidth: 100,
      offsetHeight: 80,
      offsetLeft: 10,
      offsetTop: 10,
      offsetParent: null,
    } as unknown as HTMLElement;
    all.push({ props, el });
    return el;
  };
  return { all, make };
}

const DOORS = ["page", "rest", "mcp", "webmcp"];
const box = (x: number, y: number, w: number, h: number): Box => ({ x, y, w, h });
const line = (a: Pt, b: Pt): Pt[] => Array.from({ length: 16 }, (_v, i) => [a[0] + ((b[0] - a[0]) * i) / 15, a[1] + ((b[1] - a[1]) * i) / 15] as Pt);

/** A wide stage as the server draws one with every door open: its parts where stage.ts places them. */
function wideView() {
  const { all, make } = fakes();
  const lane = (kind: Lane["kind"], slot: number, a: Pt, b: Pt, door: string | null = null): Lane => ({ kind, slot, pts: line(a, b), line: make() as unknown as SVGPathElement, flow: make() as unknown as SVGPathElement, door });
  const ws = box(608, 28, 364, 506);
  const v: StoryView = {
    name: "wide",
    root: make(),
    world: make(),
    worldW: 1000,
    worldH: 560,
    term: make(),
    termBox: box(24, 28, 384, 224),
    caret: make(),
    cmds: [60, 40, 30].map((len) => ({ el: make(), type: make(), len })),
    outs: Array.from({ length: 7 }, () => make()),
    reqChip: make(),
    mintChip: make(),
    gateway: make(),
    gatewayBox: box(436, 116, 132, 418),
    doors: DOORS.map((door, i) => ({ el: make([], { door }), box: box(447, 180 + i * 88, 110, 70), door })),
    agent: make(),
    ghostAgents: [make(), make()],
    ws: make(),
    wsBox: ws,
    wsHead: make(),
    alone: make(),
    screens: Array.from({ length: 6 }, (_v, i) => ({ el: make(i === 0 ? ["is-followed"] : []), box: box(622 + (i % 3) * 112, 80 + Math.floor(i / 3) * 88, 102, 78), page: make() })),
    followed: 0,
    cursor: make(),
    click: make(),
    viewNext: make(),
    target: make(),
    inbox: make(),
    ledger: make(),
    ledgerBox: box(622, 294, 336, 128),
    rows: DOORS.map(() => make()),
    verifier: make(),
    verifierBox: box(622, 430, 336, 90),
    checks: [make(), make(), make()],
    verdict: make(),
    scan: make(),
    ghostWs: [make(), make()],
    // As the markup has them: a call for every door, an answer for all but the pages', a tool list for the tools' doors.
    chips: DOORS.flatMap((door, slot) => (door === "page" ? [0] : door === "rest" ? [0, 1] : [0, 1, 2]).map((i) => ({ el: make(), slot, i }))),
    lanes: [
      lane("req", 0, [408, 158], [502, 116]),
      lane("mint", 0, [532, 116], [608, 52]),
      ...DOORS.map((door, i) => lane("door", i, [244, 384], [622, 97 + i * 14], door)),
      lane("ghost", 0, [100, 500], [436, 494]),
      lane("ghost", 1, [346, 500], [436, 508]),
    ],
    slices: make(),
    slicesBox: box(40, 22, 920, 516),
    cells: Array.from({ length: 65 }, (_v, k) => ({ el: make(k === 4 * 5 + 1 ? ["is-followed"] : []), r: Math.floor(k / 5), c: k % 5 })),
    areas: Array.from({ length: 13 }, (_v, r) => make([], { r: String(r) })),
    layers: [make(), make()],
    slicesFoot: make(),
  };
  return { v, all };
}

const view = { w: 1000, h: 560 };
const snapshot = (all: Fake[]) => all.map((f) => Object.fromEntries(f.props));

describe("the story's camera", () => {
  it("keeps the world over the whole view, however far in it goes, and centres a world smaller than the view", () => {
    for (const c of [{ cx: 0, cy: 0, s: 2 }, { cx: 1000, cy: 560, s: 2 }, { cx: 500, cy: 280, s: 1 }, { cx: 990, cy: 10, s: 1.4 }] as Camera[]) {
      const at = placement(c, view, { w: 1000, h: 560 });
      expect(at.tx).toBeLessThanOrEqual(0);
      expect(at.ty).toBeLessThanOrEqual(0);
      expect(at.tx + 1000 * at.s).toBeGreaterThanOrEqual(view.w - 1e-9);
      expect(at.ty + 560 * at.s).toBeGreaterThanOrEqual(view.h - 1e-9);
    }
    const small = placement({ cx: 500, cy: 300, s: 0.8 }, { w: 1000, h: 1400 }, { w: 1000, h: 1200 });
    expect(small.tx).toBeCloseTo((1000 - 800) / 2);
    expect(small.ty).toBeCloseTo((1400 - 960) / 2);
  });

  it("holds each scene's framing once it has moved there, and frames what the scene is about", () => {
    const { v } = wideView();
    const frames = framings(v, view);
    expect(frames).toHaveLength(SCENES);
    for (let k = 0; k < SCENES; k++) expect(cameraAt(frames, k + 0.6)).toEqual(frames[k]);
    // The terminal first, the ledger closer than the whole run, the table whole.
    expect((frames[0] as Camera).cx).toBeLessThan(500);
    expect((frames[3] as Camera).s).toBeGreaterThan((frames[2] as Camera).s);
    expect((frames[5] as Camera).cx).toBeCloseTo(500);
    expect((frames[5] as Camera).s).toBeLessThan(1.1);
  });

  it("walks a lane by its points", () => {
    const pts: Pt[] = line([0, 0], [150, 30]);
    expect(pointAt(pts, 0)).toEqual([0, 0]);
    expect(pointAt(pts, 1)).toEqual([150, 30]);
    expect(pointAt(pts, 0.5)[0]).toBeCloseTo(75);
  });
});

describe("the story's scenes", () => {
  it("end still: at the end of every scene nothing is in flight, so a scene the reader stops on is a picture", () => {
    for (let k = 1; k <= SCENES; k++) {
      const { v } = wideView();
      const frames = framings(v, view);
      render(v, k, new Styler(), { view, frames });
      const opacity = (el: HTMLElement | SVGElement | null | undefined) => Number((el as unknown as { props: Map<string, string> }).props.get("opacity"));
      for (const chip of [v.reqChip, v.mintChip, ...v.chips.map((c) => c.el)]) expect(opacity(chip), `a chip at the end of scene ${k - 1}`).toBe(0);
      for (const lane of v.lanes.filter((l) => l.kind !== "ghost")) expect(opacity(lane.flow), `the ${lane.kind} lane's flow at the end of scene ${k - 1}`).toBe(0);
      for (const el of [v.cursor, v.click, v.scan]) expect(opacity(el)).toBe(0);
    }
  });

  it("show the same picture at a time however it was reached: forwards, backwards, or jumped to", () => {
    for (const at of [0.5, 1.5, 2.3, 3.5, 4.4, 5.5]) {
      const direct = wideView();
      render(direct.v, at, new Styler(), { view, frames: framings(direct.v, view) });
      const scrubbed = wideView();
      const st = new Styler();
      const ctx = { view, frames: framings(scrubbed.v, view) };
      for (const p of [5.9, 0.2, at + 0.8, 3.1, at]) render(scrubbed.v, p, st, ctx);
      const a = snapshot(direct.all);
      const b = snapshot(scrubbed.all);
      // A part the direct render never touched keeps the server's style; one the scrub left set would differ from it.
      const stale = b.flatMap((props, i) => Object.keys(props).filter((k) => props[k] !== (a[i]?.[k] ?? "")).map((k) => `${at}: #${i} ${k}: ${a[i]?.[k]} vs ${props[k]}`));
      expect(stale).toEqual([]);
    }
  });

  it("write a style only when it changes", () => {
    const { v, all } = wideView();
    const st = new Styler();
    const ctx = { view, frames: framings(v, view) };
    render(v, 2.4, st, ctx);
    let writes = 0;
    for (const f of all) {
      const set = f.el.style.setProperty.bind(f.el.style);
      (f.el.style as unknown as { setProperty: (k: string, val: string) => void }).setProperty = (k, val) => {
        writes++;
        set(k, val);
      };
    }
    render(v, 2.4, st, ctx);
    expect(writes).toBe(0);
  });
});
