/**
 * The stage's parts, as the server placed them: every part the scenes move, found once by its `data-part`, with the
 * box it was placed in (world units, read off its `--x/--y/--w/--h`) and the lanes' points (`data-pts`).
 */
export type Pt = [number, number];
export type Box = { x: number; y: number; w: number; h: number };
export type LaneKind = "req" | "mint" | "door" | "ghost";
export type Lane = { kind: LaneKind; slot: number; pts: Pt[]; line: SVGPathElement; flow: SVGPathElement | null; door: string | null };
export type Chip = { el: HTMLElement; slot: number; i: number };
export type Cell = { el: HTMLElement; r: number; c: number };
export type DoorPart = { el: HTMLElement; box: Box; door: string };
export type ScreenPart = { el: HTMLElement; box: Box; page: HTMLElement | null };

export type StoryView = {
  name: "wide" | "tall";
  root: HTMLElement;
  world: HTMLElement;
  worldW: number;
  worldH: number;
  term: HTMLElement | null;
  termBox: Box;
  caret: HTMLElement | null;
  cmds: { el: HTMLElement; type: HTMLElement; len: number }[];
  outs: HTMLElement[];
  reqChip: HTMLElement | null;
  mintChip: HTMLElement | null;
  gateway: HTMLElement | null;
  gatewayBox: Box;
  doors: DoorPart[];
  agent: HTMLElement | null;
  ghostAgents: HTMLElement[];
  ws: HTMLElement | null;
  wsBox: Box;
  wsHead: HTMLElement | null;
  alone: HTMLElement | null;
  screens: ScreenPart[];
  followed: number;
  cursor: HTMLElement | null;
  click: HTMLElement | null;
  viewNext: HTMLElement | null;
  target: HTMLElement | null;
  inbox: HTMLElement | null;
  ledger: HTMLElement | null;
  ledgerBox: Box;
  rows: HTMLElement[];
  verifier: HTMLElement | null;
  verifierBox: Box;
  checks: HTMLElement[];
  verdict: HTMLElement | null;
  scan: HTMLElement | null;
  ghostWs: HTMLElement[];
  chips: Chip[];
  lanes: Lane[];
  slices: HTMLElement | null;
  slicesBox: Box;
  cells: Cell[];
  areas: HTMLElement[];
  layers: HTMLElement[];
  slicesFoot: HTMLElement | null;
};

const NONE: Box = { x: 0, y: 0, w: 0, h: 0 };
const num = (el: Element, name: string): number => Number.parseFloat((el as HTMLElement).style.getPropertyValue(name)) || 0;
/** A part's box in world units: its own, or (inside the workspace) its own moved by the workspace's. */
export const boxOf = (el: Element | null, origin: Box = NONE): Box => (el ? { x: num(el, "--x") + origin.x, y: num(el, "--y") + origin.y, w: num(el, "--w"), h: num(el, "--h") } : NONE);

export const union = (...boxes: Box[]): Box => {
  const real = boxes.filter((b) => b.w > 0 || b.h > 0);
  if (!real.length) return NONE;
  const x = Math.min(...real.map((b) => b.x));
  const y = Math.min(...real.map((b) => b.y));
  return { x, y, w: Math.max(...real.map((b) => b.x + b.w)) - x, h: Math.max(...real.map((b) => b.y + b.h)) - y };
};

const ptsOf = (raw: string | null): Pt[] =>
  (raw ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => p.split(",").map(Number) as Pt);

/** The point `f` (0 to 1) of the way along a lane, its points evenly spread. */
export function pointAt(pts: readonly Pt[], f: number): Pt {
  if (!pts.length) return [0, 0];
  const at = Math.min(1, Math.max(0, f)) * (pts.length - 1);
  const i = Math.min(pts.length - 2, Math.floor(at));
  const a = pts[Math.max(0, i)] as Pt;
  const b = (pts[i + 1] ?? a) as Pt;
  const t = at - Math.max(0, i);
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

export function partsOf(root: HTMLElement): StoryView | null {
  const world = root.querySelector<HTMLElement>("[data-part=world]");
  if (!world) return null;
  const one = (part: string) => root.querySelector<HTMLElement>(`[data-part="${part}"]`);
  const all = (part: string) => [...root.querySelectorAll<HTMLElement>(`[data-part="${part}"]`)];
  const [ww, wh] = (root.dataset.world ?? "1000 560").split(" ").map(Number) as [number, number];
  const ws = one("ws");
  const wsBox = boxOf(ws);
  const screenEls = all("screen");
  const followed = Math.max(0, screenEls.findIndex((s) => s.classList.contains("is-followed")));
  const flows = [...root.querySelectorAll<SVGPathElement>("path.sc-flow")];
  const lanes = [...root.querySelectorAll<SVGPathElement>("path.sc-lane")].map((p): Lane => {
    const kind = (p.dataset.lane ?? "door") as LaneKind;
    const slot = Number(p.dataset.slot ?? 0);
    return { kind, slot, pts: ptsOf(p.getAttribute("data-pts")), line: p, flow: flows.find((f) => f.dataset.flow === kind && Number(f.dataset.slot ?? 0) === slot) ?? null, door: p.dataset.laneDoor ?? null };
  });
  const slices = one("slices");
  return {
    name: root.dataset.layout === "tall" ? "tall" : "wide",
    root,
    world,
    worldW: ww,
    worldH: wh,
    term: one("term"),
    termBox: boxOf(one("term")),
    caret: one("caret"),
    cmds: all("cmd").map((el) => ({ el, type: el.querySelector<HTMLElement>(".sc-type") ?? el, len: Number(el.dataset.len ?? 0) })),
    outs: all("out"),
    reqChip: one("req-chip"),
    mintChip: one("mint-chip"),
    gateway: one("gateway"),
    gatewayBox: boxOf(one("gateway")),
    doors: all("door").map((el) => ({ el, box: boxOf(el), door: el.dataset.door ?? "page" })),
    agent: one("agent"),
    ghostAgents: all("ghost-agent"),
    ws,
    wsBox,
    wsHead: one("ws-head"),
    alone: one("alone"),
    screens: screenEls.map((el) => ({ el, box: boxOf(el, wsBox), page: el.querySelector<HTMLElement>(".mini-page") })),
    followed,
    cursor: one("cursor"),
    click: one("click"),
    viewNext: one("view-next"),
    target: one("target"),
    inbox: one("inbox"),
    ledger: one("ledger"),
    ledgerBox: boxOf(one("ledger"), wsBox),
    rows: all("ledger-row"),
    verifier: one("verifier"),
    verifierBox: boxOf(one("verifier"), wsBox),
    checks: all("check"),
    verdict: one("verdict"),
    scan: one("scan"),
    ghostWs: all("ghost-ws"),
    chips: all("act-chip").map((el) => ({ el, slot: Number(el.dataset.slot ?? 0), i: Number(el.dataset.i ?? 0) })),
    lanes,
    slices,
    slicesBox: boxOf(slices),
    cells: all("cell").map((el) => ({ el, r: Number(el.dataset.r ?? 0), c: Number(el.dataset.c ?? 0) })),
    areas: all("area"),
    layers: all("layer"),
    slicesFoot: one("slices-foot"),
  };
}
