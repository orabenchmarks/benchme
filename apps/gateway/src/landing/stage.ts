/**
 * The story of one run, told on a stage the reader scrolls through: an agent mints a workspace with one request and
 * the answer streams back; the workspace comes up with its own sites and inbox, other runs' workspaces dim behind it;
 * the agent does one errand on one site through the doors this deployment serves, each its own way in; every read of
 * one thing and every write lands in the site's change ledger, with the door it came through; the verifier reads the
 * end state, ticks its checks and gives a verdict; and the journey lands in its cell of the benchmark's table.
 *
 * Rendered here, finished: that is the whole picture without scripts, with reduced motion, and for whatever reads
 * the page as text. Two compositions of one story, wide and tall (a phone's), in a world 1000 units across: every
 * part is placed in those units and sized with the stage (`--u` is one unit), so a composition is the same picture
 * at any width. The lanes the traffic takes are SVG in the same units, their points listed (`data-pts`) for the
 * client, which moves what travels along them.
 */
import type { Door } from "@benchme/core";
import { CUJ2_SITE_VERTICAL, CUJ2_VERTICALS, isCuj2Site } from "@benchme/scenarios";
import { esc, spoken } from "./html.js";
import { DOOR_ART, glyph } from "./scene-art.js";
import { miniScreen } from "./screens.js";
import { STAGE_CSS, STORY_CSS } from "./stage-css.js";

export type StageApp = { key: string; name: string };

export type StageModel = {
  /** The example workspace's id and seed (what the page's own command mints). */
  id: string;
  seed: number | null;
  scenario: string;
  /** The mint command, one line a row. */
  command: readonly string[];
  /** The example's apps, the inbox (`mail`) among them, in the order the stage shows them. */
  apps: readonly StageApp[];
  /** The doors open to it here, pages first: the stage draws these and no other. */
  doors: readonly Door[];
  /** Whether outcomes are checked by this deployment's verifier. */
  verifier: boolean;
};

type Box = { x: number; y: number; w: number; h: number };
type Pt = [number, number];
export type LayoutName = "wide" | "tall";
export const STAGE_WORLDS: Readonly<Record<LayoutName, { w: number; h: number }>> = { wide: { w: 1000, h: 560 }, tall: { w: 1000, h: 2470 } };

const INBOX = "mail";
const SITE_SLOTS = 6;
/** Points a lane is given to the client as: enough to keep its curves round at the stage's sizes. */
export const LANE_POINTS = 16;

const r1 = (v: number) => Math.round(v * 10) / 10;
const pos = (b: Box) => `--x:${r1(b.x)};--y:${r1(b.y)};--w:${r1(b.w)};--h:${r1(b.h)}`;
const at = (b: Box, cls: string, attrs: string, body: string) => `<div class="${cls} sc-abs" style="${pos(b)}"${attrs}>${body}</div>`;

/** The sites the workspace shows (up to six; else five and a tile for the rest), and its inbox. */
export function stageApps(apps: readonly StageApp[]): { sites: StageApp[]; more: number; inbox: StageApp | null } {
  const sites = apps.filter((a) => a.key !== INBOX);
  const inbox = apps.find((a) => a.key === INBOX) ?? null;
  if (sites.length <= SITE_SLOTS) return { sites, more: 0, inbox };
  return { sites: sites.slice(0, SITE_SLOTS - 1), more: sites.length - (SITE_SLOTS - 1), inbox };
}

/** The answer's first lines, as the create call writes them (an excerpt, its other fields elided). */
export function answerLines(m: StageModel, firstApp: StageApp | undefined): string[] {
  return [
    "{",
    `  "id": "${m.id}",`,
    `  "scenario": "${m.scenario}",${m.seed === null ? "" : ` "seed": ${m.seed},`}`,
    `  "urls": { "apps": {`,
    ...(firstApp ? [`    "${firstApp.key}": "…/w/${m.id.slice(0, 9)}…/${firstApp.key}", …`] : []),
    "  } }, …",
    "}",
  ];
}

/** A line of JSON coloured as a terminal would: keys, strings, numbers, and what is elided dimmed. Escaped first. */
const colourLine = (line: string): string =>
  esc(line).replace(/(&quot;(?:[^&]|&(?!quot;))*?&quot;)(\s*:)?|(-?\d+)(?=[,\s]|$)|(…)/g, (_m, str: string | undefined, colon: string | undefined, num: string | undefined, more: string | undefined) => {
    if (str) return colon ? `<span class="j-k">${str}</span>${colon}` : `<span class="j-s">${str}</span>`;
    if (num) return `<span class="j-n">${num}</span>`;
    return `<span class="j-d">${more}</span>`;
  });

// ——— the errand the story follows ———

/** What the run does, one act a door: the booking is the last door's, a quote before it, a read of the stay before that, and with a fourth door a read of the booking after it. */
export type Act = "read-stay" | "quote" | "book" | "read-booking";
const ACTS: readonly (readonly Act[])[] = [[], ["book"], ["quote", "book"], ["read-stay", "quote", "book"], ["read-stay", "quote", "book", "read-booking"]];
export const actsFor = (doors: number): readonly Act[] => ACTS[Math.min(doors, 4)] ?? [];

type SiteWords = {
  /** What it sells and what a purchase makes, as its ledger names them, and the booking this run makes. */
  thing: string;
  booking: string;
  made: string;
  rest: Readonly<Record<Act, readonly [string, string]>>;
  tools: Readonly<Record<Act, string>>;
  /** What the pages' visitor clicks for each act. */
  clicks: Readonly<Record<Act, string>>;
};

/** The stays site's own words: its REST routes, its tools (the pages register the same ones), its ledger's entities. */
const STAYS: SiteWords = {
  thing: "stay",
  booking: "booking",
  made: "LS-50013",
  rest: { "read-stay": ["GET /api/v1/stays/…", "200"], quote: ["POST /api/v1/quotes", "201 · quote"], book: ["POST /api/v1/bookings", "201 · LS-50013"], "read-booking": ["GET /api/v1/bookings/LS-50013", "200"] },
  tools: { "read-stay": "get_stay", quote: "quote_stay", book: "book_stay", "read-booking": "get_booking" },
  clicks: { "read-stay": "Search", quote: "Reserve", book: "Pay", "read-booking": "My trips" },
};
/** Any other site: the same errand in general words. */
const GENERIC: SiteWords = {
  thing: "item",
  booking: "order",
  made: "",
  rest: { "read-stay": ["GET /api/v1/…", "200"], quote: ["POST /api/v1/…", "201"], book: ["POST /api/v1/…", "201"], "read-booking": ["GET /api/v1/…", "200"] },
  tools: { "read-stay": "tools/call", quote: "tools/call", book: "tools/call", "read-booking": "tools/call" },
  clicks: { "read-stay": "Search", quote: "Next", book: "Buy", "read-booking": "Orders" },
};
const SITE_WORDS: Readonly<Record<string, SiteWords>> = { stays: STAYS };

export type JourneyStep = { door: Door; act: Act; call: string; answer: string; row: string; write: boolean };
export type Journey = { site: StageApp; screen: number; steps: JourneyStep[]; slice: readonly [number, number] | null };

/**
 * The errand: on the first site the stage has words for (else its first), one act through each open door, each a
 * line of that site's change ledger. Lists and searches are not recorded, so the pages' search shows no line of its
 * own: the read of the stay it leads to does. Its cell of the table: Get it done, in the site's vertical.
 */
export function journeyOf(m: StageModel): Journey {
  const { sites } = stageApps(m.apps);
  const known = sites.findIndex((s) => SITE_WORDS[s.key] !== undefined);
  const screen = known >= 0 ? known : 0;
  const site = sites[screen] ?? { key: "app", name: "the site" };
  const w = SITE_WORDS[site.key] ?? GENERIC;
  const acts = actsFor(m.doors.length);
  const made = w.made ? ` ${w.made}` : "";
  const rows: Record<Act, string> = { "read-stay": `read · ${w.thing}`, quote: `quote · ${w.thing}`, book: `create · ${w.booking}${made}`, "read-booking": `read · ${w.booking}${made}` };
  const steps = m.doors.map((door, i): JourneyStep => {
    const act = acts[i] ?? "read-stay";
    const [call, answer] = door === "rest" ? w.rest[act] : door === "page" ? [w.clicks[act], ""] : [`${w.tools[act]}(…)`, act === "book" && w.made ? w.made : "ok"];
    return { door, act, call, answer, row: rows[act], write: act === "book" };
  });
  const vertical = isCuj2Site(site.key) ? CUJ2_VERTICALS.indexOf(CUJ2_SITE_VERTICAL[site.key]) : -1;
  return { site, screen, steps, slice: vertical < 0 ? null : [FOCUS_AREAS.indexOf("Get it done"), vertical] };
}

/** The checks the verifier ticks on the booking, and its verdict. */
export const CHECKS = ["the booking is there", "for the right guests and dates", "nothing else changed"] as const;

/**
 * The focus areas of the current benchmark's design (cuj-v2), in its order: every journey is one of these kinds of
 * errand, in one vertical. Copied from tools/intent-corpus/cuj2/table.mjs (`AREAS`, their titles); a test holds
 * them to it.
 */
export const FOCUS_AREAS = [
  "Look it up",
  "Find the one that fits",
  "Choose well",
  "Price it",
  "Get it done",
  "Change it",
  "Undo it",
  "Run the account",
  "Ask before committing",
  "Say no",
  "Recover",
  "Carry a conversation",
  "Plan across sites",
] as const;

// ——— lanes ———

type Seg = { kind: "line"; to: Pt } | { kind: "curve"; c1: Pt; c2: Pt; to: Pt };

/** A lane's path: as SVG, and as LANE_POINTS points evenly spread along it (what the client moves things along). */
function laneOf(start: Pt, segs: readonly Seg[]): { d: string; pts: Pt[] } {
  const d = [`M ${r1(start[0])} ${r1(start[1])}`, ...segs.map((s) => (s.kind === "line" ? `L ${r1(s.to[0])} ${r1(s.to[1])}` : `C ${r1(s.c1[0])} ${r1(s.c1[1])} ${r1(s.c2[0])} ${r1(s.c2[1])} ${r1(s.to[0])} ${r1(s.to[1])}`))].join(" ");
  const dense: Pt[] = [start];
  let from = start;
  for (const s of segs) {
    for (let i = 1; i <= 48; i++) {
      const t = i / 48;
      if (s.kind === "line") dense.push([from[0] + (s.to[0] - from[0]) * t, from[1] + (s.to[1] - from[1]) * t]);
      else {
        const u = 1 - t;
        dense.push([u * u * u * from[0] + 3 * u * u * t * s.c1[0] + 3 * u * t * t * s.c2[0] + t * t * t * s.to[0], u * u * u * from[1] + 3 * u * u * t * s.c1[1] + 3 * u * t * t * s.c2[1] + t * t * t * s.to[1]]);
      }
    }
    from = s.to;
  }
  const cum = [0];
  for (let i = 1; i < dense.length; i++) cum.push((cum[i - 1] as number) + Math.hypot((dense[i] as Pt)[0] - (dense[i - 1] as Pt)[0], (dense[i] as Pt)[1] - (dense[i - 1] as Pt)[1]));
  const total = cum[cum.length - 1] as number;
  const pts: Pt[] = [];
  let j = 0;
  for (let k = 0; k < LANE_POINTS; k++) {
    const target = (total * k) / (LANE_POINTS - 1);
    while (j < cum.length - 2 && (cum[j + 1] as number) < target) j++;
    const a = dense[j] as Pt;
    const b = dense[j + 1] as Pt;
    const span = (cum[j + 1] as number) - (cum[j] as number) || 1;
    const t = Math.min(1, Math.max(0, (target - (cum[j] as number)) / span));
    pts.push([r1(a[0] + (b[0] - a[0]) * t), r1(a[1] + (b[1] - a[1]) * t)]);
  }
  return { d, pts };
}

const hCurve = (from: Pt, to: Pt, k = 0.5): Seg => ({ kind: "curve", c1: [from[0] + (to[0] - from[0]) * k, from[1]], c2: [to[0] - (to[0] - from[0]) * k, to[1]], to });
const vCurve = (from: Pt, to: Pt, k = 0.5): Seg => ({ kind: "curve", c1: [from[0], from[1] + (to[1] - from[1]) * k], c2: [to[0], to[1] - (to[1] - from[1]) * k], to });

type Lane = { kind: "req" | "mint" | "door" | "ghost"; slot: number; door?: Door; d: string; pts: Pt[] };
const laneSvg = (l: Lane) =>
  `<path class="sc-lane" data-lane="${l.kind}" data-slot="${l.slot}"${l.door ? ` data-lane-door="${l.door}"` : ""} d="${l.d}" data-pts="${l.pts.map((p) => p.join(",")).join(" ")}"/><path class="sc-flow" data-flow="${l.kind}" data-slot="${l.slot}" d="${l.d}"/>`;

// ——— the compositions ———

type Composition = {
  name: LayoutName;
  term: Box;
  agent: { x: number; y: number; r: number };
  ghostAgents: { x: number; y: number; r: number }[];
  gateway: Box;
  doors: Box[];
  ws: Box;
  /** Inside the workspace (its own coordinates). */
  screens: Box[];
  inbox: Box;
  ledger: Box;
  verifier: Box;
  ghostWs: Box[];
  slices: Box;
  lanes: Lane[];
  /** The command as this composition shows it (the tall one shortens the address). */
  command: string[];
};

/** Where the lanes of the doors meet the followed site's screen: spread down (or across) its near edge. */
const spread = (i: number, n: number) => (n < 2 ? 0.5 : 0.22 + (0.56 * i) / (n - 1));

function wide(m: StageModel, screen: number): Composition {
  const term: Box = { x: 24, y: 28, w: 384, h: 224 };
  const agent = { x: 206, y: 384, r: 38 };
  const ghostAgents = [
    { x: 84, y: 500, r: 16 },
    { x: 330, y: 500, r: 16 },
  ];
  const gateway: Box = { x: 436, y: 116, w: 132, h: 418 };
  const n = m.doors.length;
  const dh = 70;
  const gap = 18;
  const top = gateway.y + 60 + (gateway.h - 76 - (n * dh + (n - 1) * gap)) / 2;
  const doors = m.doors.map((_d, i): Box => ({ x: gateway.x + 11, y: top + i * (dh + gap), w: gateway.w - 22, h: dh }));
  const ws: Box = { x: 608, y: 28, w: 364, h: 506 };
  const pad = 14;
  const sw = (ws.w - pad * 2 - 2 * 10) / 3;
  const sh = 78;
  const screens = Array.from({ length: SITE_SLOTS }, (_v, i): Box => ({ x: pad + (i % 3) * (sw + 10), y: 52 + Math.floor(i / 3) * (sh + 10), w: sw, h: sh }));
  const inbox: Box = { x: pad, y: 52 + 2 * (sh + 10), w: ws.w - pad * 2, h: 28 };
  const ledger: Box = { x: pad, y: inbox.y + inbox.h + 10, w: ws.w - pad * 2, h: 128 };
  const verifier: Box = { x: pad, y: ledger.y + ledger.h + 8, w: ws.w - pad * 2, h: ws.h - (ledger.y + ledger.h + 8) - pad };
  const ghostWs = [2, 1].map((k): Box => ({ x: ws.x + 12 * k, y: ws.y + 10 * k, w: ws.w, h: ws.h }));
  const target = screens[screen] ?? (screens[0] as Box);
  const lanes: Lane[] = [
    { kind: "req", slot: 0, ...laneOf([term.x + term.w, term.y + 130], [hCurve([term.x + term.w, term.y + 130], [gateway.x + gateway.w / 2, gateway.y], 0.62)]) },
    { kind: "mint", slot: 0, ...laneOf([gateway.x + gateway.w / 2 + 30, gateway.y], [vCurve([gateway.x + gateway.w / 2 + 30, gateway.y], [ws.x, ws.y + 24], 0.9)]) },
    ...doors.map((b, i): Lane => {
      const a: Pt = [agent.x + agent.r, agent.y];
      const inL: Pt = [b.x, b.y + b.h / 2];
      const outR: Pt = [b.x + b.w, b.y + b.h / 2];
      const port: Pt = [ws.x + target.x, ws.y + target.y + target.h * spread(i, n)];
      return { kind: "door", slot: i, door: m.doors[i] as Door, ...laneOf(a, [hCurve(a, inL, 0.55), { kind: "line", to: outR }, hCurve(outR, port, 0.5)]) };
    }),
    ...ghostAgents.map((g, i): Lane => {
      const a: Pt = [g.x + g.r, g.y];
      const to: Pt = [gateway.x, gateway.y + gateway.h - 40 + i * 14];
      return { kind: "ghost", slot: i, ...laneOf(a, [hCurve(a, to, 0.5)]) };
    }),
  ];
  const slices: Box = { x: 40, y: 22, w: 920, h: 516 };
  return { name: "wide", term, agent, ghostAgents, gateway, doors, ws, screens, inbox, ledger, verifier, ghostWs, slices, lanes, command: [...m.command] };
}

function tall(m: StageModel, screen: number): Composition {
  const W = STAGE_WORLDS.tall.w;
  const term: Box = { x: 40, y: 40, w: W - 80, h: 590 };
  const agent = { x: W / 2, y: 742, r: 62 };
  const ghostAgents = [
    { x: 118, y: 760, r: 28 },
    { x: W - 118, y: 760, r: 28 },
  ];
  const gateway: Box = { x: 40, y: 880, w: W - 80, h: 330 };
  const n = m.doors.length;
  const cols = n > 2 ? 2 : n;
  const dw = (gateway.w - 48 - (cols - 1) * 24) / cols;
  const dh = 104;
  const doors = m.doors.map((_d, i): Box => ({ x: gateway.x + 24 + (i % cols) * (dw + 24), y: gateway.y + 84 + Math.floor(i / cols) * (dh + 22), w: dw, h: dh }));
  const ws: Box = { x: 40, y: 1300, w: W - 80 - 28, h: 1130 };
  const pad = 26;
  const sw = (ws.w - pad * 2 - 2 * 18) / 3;
  const sh = 170;
  const screens = Array.from({ length: SITE_SLOTS }, (_v, i): Box => ({ x: pad + (i % 3) * (sw + 18), y: 100 + Math.floor(i / 3) * (sh + 18), w: sw, h: sh }));
  const inbox: Box = { x: pad, y: 100 + 2 * (sh + 18), w: ws.w - pad * 2, h: 64 };
  const ledger: Box = { x: pad, y: inbox.y + inbox.h + 20, w: ws.w - pad * 2, h: 304 };
  const verifier: Box = { x: pad, y: ledger.y + ledger.h + 18, w: ws.w - pad * 2, h: ws.h - (ledger.y + ledger.h + 18) - pad };
  const ghostWs = [2, 1].map((k): Box => ({ x: ws.x + 14 * k, y: ws.y + 12 * k, w: ws.w, h: ws.h }));
  const target = screens[screen] ?? (screens[0] as Box);
  const lanes: Lane[] = [
    { kind: "req", slot: 0, ...laneOf([300, term.y + term.h], [vCurve([300, term.y + term.h], [300, gateway.y], 0.5)]) },
    { kind: "mint", slot: 0, ...laneOf([gateway.x + gateway.w - 80, gateway.y + gateway.h], [vCurve([gateway.x + gateway.w - 80, gateway.y + gateway.h], [ws.x + ws.w - 80, ws.y], 0.5)]) },
    ...doors.map((b, i): Lane => {
      const a: Pt = [agent.x, agent.y + agent.r];
      const inT: Pt = [b.x + b.w / 2, b.y];
      const outB: Pt = [b.x + b.w / 2, b.y + b.h];
      const port: Pt = [ws.x + target.x + target.w * spread(i, n), ws.y + target.y];
      return { kind: "door", slot: i, door: m.doors[i] as Door, ...laneOf(a, [vCurve(a, inT, 0.5), { kind: "line", to: outB }, vCurve(outB, port, 0.5)]) };
    }),
    ...ghostAgents.map((g, i): Lane => {
      const a: Pt = [g.x, g.y + g.r];
      const to: Pt = [gateway.x + (i === 0 ? 60 : gateway.w - 60), gateway.y];
      return { kind: "ghost", slot: i, ...laneOf(a, [vCurve(a, to, 0.5)]) };
    }),
  ];
  // A phone's terminal shortens the address: the command's first line names the host, which may be long.
  const command = m.command.map((line, i) => (i === 0 ? line.replace(/https?:\/\/[^/\s]+/, "…") : line));
  const slices: Box = { x: 40, y: 520, w: W - 80, h: 1180 };
  return { name: "tall", term, agent, ghostAgents, gateway, doors, ws, screens, inbox, ledger, verifier, ghostWs, slices, lanes, command };
}

// ——— rendering ———

function terminalPanel(m: StageModel, c: Composition): string {
  const { sites } = stageApps(m.apps);
  const cmd = c.command
    .map((line, i) => `<div class="sc-line sc-cmd" data-part="cmd" data-i="${i}" data-len="${line.trim().length}"><span class="sc-type">${i === 0 ? `<span class="sc-ps">$</span> ` : "  "}${esc(line.trim())}</span></div>`)
    .join("");
  const out = answerLines(m, sites[0])
    .map((line, i) => `<div class="sc-line sc-out" data-part="out" data-i="${i}">${colourLine(line)}</div>`)
    .join("");
  return at(c.term, "sc-term", ' data-part="term"', `<div class="sc-term-bar"><i></i><i></i><i></i><span>your agent's shell</span></div><div class="sc-term-body">${cmd}${out}<i class="sc-caret" data-part="caret"></i></div>`);
}

function agentNode(c: Composition): string {
  const a = c.agent;
  const ghosts = c.ghostAgents
    .map((g, i) => at({ x: g.x - g.r, y: g.y - g.r, w: g.r * 2, h: g.r * 2 }, "sc-ghost-agent", ` data-part="ghost-agent" data-i="${i}"`, `<span class="sc-ghost-label">another run</span>`))
    .join("");
  return `${ghosts}${at({ x: a.x - a.r, y: a.y - a.r, w: a.r * 2, h: a.r * 2 }, "sc-agent", ' data-part="agent"', `<span class="sc-agent-mark">&gt;_</span><span class="sc-agent-label">Your agent</span>`)}`;
}

function gatewayPanel(m: StageModel, c: Composition): string {
  const doors = m.doors
    .map((door, i) => {
      const art = DOOR_ART[door];
      return at(c.doors[i] as Box, `sc-door sc-door-${door}`, ` data-part="door" data-door="${door}" data-slot="${i}"`, `<svg class="sc-door-glyph" viewBox="0 0 24 24" aria-hidden="true">${glyph(art.glyph, 0, 0, 24)}</svg><span class="sc-door-name">${art.name}</span><span class="sc-door-sub">${c.name === "wide" ? art.short : art.sub}</span>`);
    })
    .join("");
  return `${at(c.gateway, "sc-gateway", ' data-part="gateway"', `<span class="sc-gw-name">gateway</span><span class="sc-gw-path">/w/&lt;id&gt;/…</span>`)}${doors}`;
}

function workspacePanel(m: StageModel, c: Composition, j: Journey): string {
  const { sites, more, inbox } = stageApps(m.apps);
  const screenCells = c.screens
    .map((b, i) => {
      const app = sites[i];
      if (!app) return i === sites.length && more ? at(b, "sc-screen sc-more", ` data-part="screen" data-i="${i}"`, `<span>+ ${more} more</span>`) : "";
      const followed = i === j.screen;
      return at(b, `sc-screen${followed ? " is-followed" : ""}`, ` data-part="screen" data-i="${i}" data-app="${esc(app.key)}"`, `${miniScreen(app, i, followed)}${followed ? cursorMark() : ""}`);
    })
    .join("");
  const inboxRow = inbox
    ? at(c.inbox, "sc-inbox", ' data-part="inbox"', `<svg viewBox="0 0 24 24" aria-hidden="true">${glyph("inbox", 0, 0, 24)}</svg><span class="sc-inbox-name">${esc(inbox.name)}</span><span class="sc-inbox-note">mail to the workspace lands here</span>`)
    : "";
  const rows = j.steps
    .map(
      (s, i) =>
        `<div class="sc-row" data-part="ledger-row" data-i="${i}"><i class="${s.write ? "sc-w" : "sc-r"}"></i><span class="sc-row-seq">#${i + 1}</span><span class="sc-row-door" data-door="${s.door}">${s.door}</span><span class="sc-row-what">${esc(s.row)}</span></div>`,
    )
    .join("");
  const checks = CHECKS.map((text, i) => `<div class="sc-check" data-part="check" data-i="${i}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg><span>${text}</span></div>`).join("");
  const seed = m.seed === null ? "" : `<span class="sc-dim"> · seed ${m.seed}</span>`;
  const body = `<div class="sc-ws-head" data-part="ws-head"><span class="sc-ws-id">${esc(m.id)}${seed}</span><span class="sc-alone" data-part="alone"><svg viewBox="0 0 24 24" aria-hidden="true">${glyph("lock", 0, 0, 24)}</svg>yours alone</span></div>
${screenCells}
${inboxRow}
${at(c.ledger, "sc-ledger", ' data-part="ledger"', `<div class="sc-panel-title">Change ledger <span class="sc-dim">· ${esc(j.site.name)}</span></div>${rows}`)}
${at(c.verifier, "sc-verifier", ' data-part="verifier"', `<div class="sc-panel-title">${m.verifier ? "Verifier" : "The check"}</div><div class="sc-checks">${checks}</div><div class="sc-verdict" data-part="verdict"><b>pass</b><span>${m.verifier ? "receipt signed" : "end state matches"}</span></div>`)}
<div class="sc-scan" data-part="scan"></div>`;
  return at(c.ws, "sc-ws", ' data-part="ws"', body);
}

function cursorMark(): string {
  return `<svg class="sc-cursor" data-part="cursor" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3.5 18.5 13l-6 1.2-3.2 5.6z"/></svg><span class="sc-click" data-part="click"></span>`;
}

/** What travels: the request and the minting, and for each door its call and its answer (a tool list first, for the tools' doors). */
function travellers(c: Composition, j: Journey): string {
  const chip = (cls: string, attrs: string, label: string) => `<div class="sc-chip ${cls}"${attrs}><span>${esc(label)}</span></div>`;
  const doorChips = j.steps
    .map((s, i) => {
      const a = ` data-part="act-chip" data-slot="${i}"`;
      const call = chip(`sc-call sc-call-${s.door}`, `${a} data-i="0"`, s.door === "page" ? `click: ${s.call}` : s.call);
      const answer = s.answer ? chip(`sc-answer sc-answer-${s.door}`, `${a} data-i="1"`, s.answer) : "";
      const list = s.door === "mcp" ? chip("sc-list", `${a} data-i="2"`, "tools/list") : s.door === "webmcp" ? chip("sc-list sc-list-page", `${a} data-i="2"`, "the page's tools") : "";
      return call + answer + list;
    })
    .join("");
  return `<div class="sc-travel" aria-hidden="true">${chip("sc-req", ' data-part="req-chip"', "POST /api/workspaces")}${chip("sc-mint", ' data-part="mint-chip"', "seeded")}${doorChips}</div>`;
}

/** The benchmark's table, focus areas down and verticals across, with this run's journey in its cell: the last scene's picture. */
function slicesPanel(c: Composition, j: Journey): string {
  const head = CUJ2_VERTICALS.map((v) => `<span class="sc-sl-col">${esc(v)}</span>`).join("");
  const rows = FOCUS_AREAS.map(
    (area, r) =>
      `<span class="sc-sl-row" data-part="area" data-r="${r}">${esc(area)}</span>${CUJ2_VERTICALS.map((_v, col) => `<i class="sc-sl-cell${j.slice && j.slice[0] === r && j.slice[1] === col ? " is-followed" : ""}" data-part="cell" data-r="${r}" data-c="${col}"></i>`).join("")}`,
  ).join("");
  return at(
    c.slices,
    "sc-slices",
    ' data-part="slices"',
    `<div class="sc-sl-title"><b>${FOCUS_AREAS.length} focus areas</b> down, <b>${CUJ2_VERTICALS.length} verticals</b> across: a journey is one cell</div><div class="sc-sl-grid">${[2, 1].map((i) => `<div class="sc-sl-layer" data-part="layer" data-i="${i}"></div>`).join("")}<span class="sc-sl-corner"></span>${head}${rows}</div><div class="sc-sl-foot" data-part="slices-foot">one table for each agent: the leaderboard</div>`,
  );
}

function composition(m: StageModel, c: Composition, j: Journey): string {
  const world = STAGE_WORLDS[c.name];
  const ghostWs = c.ghostWs.map((b, i) => at(b, "sc-ghost-ws", ` data-part="ghost-ws" data-i="${i}"`, i === 0 ? `<span>other runs' workspaces</span>` : "")).join("");
  return `<div class="sc-view sc-${c.name}" data-layout="${c.name}" data-world="${world.w} ${world.h}" aria-hidden="true">
<div class="sc-world" data-part="world">
${ghostWs}
<svg class="sc-lanes" viewBox="0 0 ${world.w} ${world.h}" preserveAspectRatio="none" focusable="false">${c.lanes.map(laneSvg).join("")}</svg>
${terminalPanel(m, c)}
${agentNode(c)}
${gatewayPanel(m, c)}
${workspacePanel(m, c, j)}
${travellers(c, j)}
${slicesPanel(c, j)}
</div>
</div>`;
}

/** The stage, finished, in both compositions: the style shows the one that fits. */
export function stage(m: StageModel, describedBy: string): string {
  const j = journeyOf(m);
  return `<figure class="sc-stage" data-stage="story" role="img" aria-label="One run, from the request that mints its workspace to the verdict" aria-describedby="${describedBy}">
<div class="sc-field" aria-hidden="true"></div>
${composition(m, wide(m, j.screen), j)}
${composition(m, tall(m, j.screen), j)}
</figure>`;
}

/** The compositions, for a test to hold the SVG and the client's points to one another. */
export const compositionsOf = (m: StageModel) => {
  const j = journeyOf(m);
  return [wide(m, j.screen), tall(m, j.screen)];
};

/** The run the story follows: the front page's example (what the page's own command mints). */
export type StoryExample = {
  readonly id: string;
  readonly seed: number | null;
  readonly scenario: string;
  /** The mint command, as the page gives it: one option a line. */
  readonly command: string;
  readonly apps: readonly StageApp[];
  readonly doors: readonly Door[];
};

/** The doors as the story's sentences name them. */
const DOOR_WORDS: Readonly<Record<Door, string>> = { page: "its pages", rest: "its REST API", mcp: "its MCP server", webmcp: "WebMCP" };

/** The story's steps, a sentence each, in the order the stage plays them. The doors are named only as this deployment serves them. */
export function storySteps(m: StageModel): { title: string; text: string }[] {
  const j = journeyOf(m);
  const said = spoken(m.doors.map((d) => DOOR_WORDS[d]));
  const errand = j.site.key === "stays" ? `It books a stay on ${j.site.name}` : `It does an errand on ${j.site.name}`;
  const how = m.doors.length > 1 ? `, a step through each door: ${said}.` : ` through ${said}.`;
  return [
    { title: "Mint a workspace", text: m.seed === null ? "One request names a scenario, and a seed if you want the same rows again. The answer is the workspace's own addresses." : "One request names a scenario and a seed. The answer is the workspace's own addresses." },
    { title: "Its sites come up", text: "Every site of the scenario and an inbox, built from the seed: the same seed gives the same rows. No other run sees them." },
    { title: "One errand, every door", text: `${errand}${how} Each asks for the same sign-in and keeps the same rules.` },
    { title: "Every step on the record", text: "The site's change ledger keeps every read of one thing and every write, made or refused, with the door it came through." },
    { title: "The end state is checked", text: `${j.site.key === "stays" ? "The booking" : "The errand"} is checked by what the sites hold afterwards, not by what the agent says. ${m.verifier ? "The verifier ticks its checks and signs its verdict." : "Each check is ticked, then the verdict."}` },
    { title: "One cell of the table", text: "Every journey has a focus area and a vertical, so results read as a table: focus areas down, verticals across, and agents as the third axis, the leaderboard." },
  ];
}

/**
 * The scroll-told story of one run, a section of its own (its style inside it) that the page places with one call.
 * Without scripts, and with reduced motion, it is the finished stage over its six steps; with the client, the stage
 * stays in view while the reader scrolls, and the scroll plays its scenes. `null`: no section (a deployment that
 * mints no scenario has no run to tell).
 */
export function storySection(example: StoryExample | null, verifier: boolean): string {
  if (!example) return "";
  const m: StageModel = {
    id: example.id,
    seed: example.seed,
    scenario: example.scenario,
    command: example.command
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean),
    apps: example.apps,
    doors: example.doors,
    verifier,
  };
  const steps = storySteps(m)
    .map(
      (s, i) =>
        `<li class="story-step" data-step="${i}"><a class="story-step-link" href="#story-${i + 1}" data-goto="${i}"><span class="story-n" aria-hidden="true">${String(i + 1).padStart(2, "0")}</span><span class="story-t">${esc(s.title)}</span></a><p>${esc(s.text)}</p></li>`,
    )
    .join("");
  const marks = Array.from({ length: 6 }, (_v, i) => `<i class="story-mark" id="story-${i + 1}" data-mark="${i}"></i>`).join("");
  return `<section class="story" id="how-a-run-works" aria-labelledby="story-h" data-story>
<style>${STORY_CSS}${STAGE_CSS}</style>
<div class="wrap story-head"><p class="eyebrow">How a run works</p><h2 id="story-h">One request, a world of its own.<span class="mute"> Every action on the record.</span></h2></div>
<div class="story-track" data-story-track>${marks}<div class="story-sticky"><div class="wrap story-frame">
<ol class="story-steps" id="story-steps" aria-label="The six steps of a run">${steps}</ol>
${stage(m, "story-steps")}
<div class="story-cap" aria-hidden="true"><span class="story-cap-n"></span><span class="story-cap-t"></span><span class="story-cap-p"></span></div>
</div></div></div>
</section>`;
}
