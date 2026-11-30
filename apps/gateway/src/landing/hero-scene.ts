/**
 * What the hero's live scene draws, and its poster. The scene (apps/gateway/client/ambient) is decoration under the
 * doctrine kalanu's globe keeps: it prints no number and claims nothing, its canvases are aria-hidden, and every fact
 * on the page is HTML. Built here from the data the page prints beside it: the agents of the roster (their marks, in
 * their makers' colours, agents.ts MARK_COLOURS), the example workspace's sites (in their own brand colours) and the doors this deployment
 * serves (each with the colour and the motion the scene gives it). Shipped as JSON in the page: no names, no numbers.
 *
 * The poster is the same picture, still, drawn as SVG: what the hero shows with scripts off, where the browser hands
 * out no canvas, and until the scene's first frame is on its canvas.
 */
import type { Door } from "@benchme/core";
import { AGENT_MARKS, type AgentMark } from "./agent-marks.js";
import { AGENT_HARNESSES, MARK_COLOURS } from "./agents.js";
import { esc } from "./html.js";
import { lookOf } from "./screens.js";

type Rgb = readonly [number, number, number];

const rgbOf = (hex: string): Rgb => {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** Each door's colour in the scene: the browser amber, REST teal, MCP indigo, WebMCP violet. */
export const DOOR_COLOURS: Readonly<Record<Door, string>> = { page: "#E8930C", rest: "#13A396", mcp: "#5B5BE6", webmcp: "#A04BE8" };
/** What the scene calls each door (the page's own names for them). */
const DOOR_NAMES: Readonly<Record<Door, string>> = { page: "Pages", rest: "REST", mcp: "MCP", webmcp: "WebMCP" };

/** Each site's small drawing on its tile, in a 24-unit box: filled, or stroked where `stroke`. */
export const SITE_GLYPHS: Readonly<Record<string, { d: string; stroke: boolean }>> = {
  hotels: { d: "M3.5 19.5V6.5M3.5 13h17v6.5M20.5 13v-1.5a3 3 0 0 0-3-3h-6v4.5M7.5 10.6a1.6 1.6 0 1 0 0-.01", stroke: true },
  flights: { d: "M21 16.2v-2.1l-8-4.9V3.8a1.5 1.5 0 0 0-3 0v5.4l-8 4.9v2.1l8-2.4v5.3l-2.1 1.5v1.6l3.6-1 3.6 1v-1.6L13 19.1v-5.3Z", stroke: false },
  dining: { d: "M7 3v7.2a2 2 0 0 0 2 2V21M5 3v5.2M9 3v5.2M17 21V3c-2.3 1.2-3.1 3.7-3.1 6.6 0 2.1.9 3.3 3.1 3.6", stroke: true },
  pizza: { d: "M12 21 3.6 6.5a14.5 14.5 0 0 1 16.8 0ZM9.5 9.5h.01M13.5 13.5h.01M14 8.5h.01", stroke: true },
  cinema: { d: "M3.5 6.5h17v11h-17ZM7.5 6.5v11M16.5 6.5v11M3.5 12h4M16.5 12h4", stroke: true },
  sports: { d: "M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17ZM12 3.5v17M3.5 12h17M6 6c3 2.5 3 9.5 0 12M18 6c-3 2.5-3 9.5 0 12", stroke: true },
  homes: { d: "M12 3.4 3.2 10.5V20a1 1 0 0 0 1 1h5.3v-6.2h5V21h5.3a1 1 0 0 0 1-1v-9.5Z", stroke: false },
  clinic: { d: "M9.6 3.2h4.8v6.4h6.4v4.8h-6.4v6.4H9.6v-6.4H3.2V9.6h6.4Z", stroke: false },
  events: { d: "M4 6h16v14H4ZM4 10h16M8 3.5v4M16 3.5v4", stroke: true },
  stays: { d: "M12 3.4 3.2 10.5V20a1 1 0 0 0 1 1h5.3v-6.2h5V21h5.3a1 1 0 0 0 1-1v-9.5Z", stroke: false },
  air: { d: "M21 16.2v-2.1l-8-4.9V3.8a1.5 1.5 0 0 0-3 0v5.4l-8 4.9v2.1l8-2.4v5.3l-2.1 1.5v1.6l3.6-1 3.6 1v-1.6L13 19.1v-5.3Z", stroke: false },
  tables: { d: "M7 3v7.2a2 2 0 0 0 2 2V21M5 3v5.2M9 3v5.2M17 21V3c-2.3 1.2-3.1 3.7-3.1 6.6 0 2.1.9 3.3 3.1 3.6", stroke: true },
  tickets: { d: "M4.2 5.8h15.6a1.2 1.2 0 0 1 1.2 1.2v2.8a2.2 2.2 0 0 0 0 4.4V17a1.2 1.2 0 0 1-1.2 1.2H4.2A1.2 1.2 0 0 1 3 17v-2.8a2.2 2.2 0 0 0 0-4.4V7a1.2 1.2 0 0 1 1.2-1.2Z", stroke: false },
  market: { d: "M4 15.5V12a8 8 0 0 1 16 0v3.5M4 15.5A2 2 0 0 1 6 13.5h1.2V20H6a2 2 0 0 1-2-2Zm16 0a2 2 0 0 0-2-2h-1.2V20H18a2 2 0 0 0 2-2Z", stroke: true },
  care: { d: "M9.6 3.2h4.8v6.4h6.4v4.8h-6.4v6.4H9.6v-6.4H3.2V9.6h6.4Z", stroke: false },
  mail: { d: "M3.6 6.4h16.8v11.2H3.6ZM4.2 7l7.8 6 7.8-6", stroke: true },
};
const GENERIC_GLYPH = { d: "M12 4.5a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15Z", stroke: true };

export type HeroScene = {
  seed: number;
  travelers: { color: { light: Rgb; dark: Rgb }; viewBox: [number, number, number, number]; paths: { d: string; evenodd: boolean }[] }[];
  sites: { key: string; name: string; color: string; glyph: { d: string; stroke: boolean } }[];
  doors: { key: Door; name: string; color: string }[];
};

/** A fixed seed for the scene: the same page always draws the same scene, never a clock or a random draw. */
const SCENE_SEED = 20261130;

/** The scene's data, from the example's apps (at most six sites and the inbox) and the doors open to it. */
export function heroScene(apps: readonly { key: string; name: string }[], doors: readonly Door[]): HeroScene {
  const travelers = AGENT_HARNESSES.map((h) => {
    const hue = { light: rgbOf(MARK_COLOURS[h.mark].light), dark: rgbOf(MARK_COLOURS[h.mark].dark) };
    const mark: AgentMark = AGENT_MARKS[h.mark];
    const [x = 0, y = 0, w = 24, hh = 24] = mark.viewBox.split(" ").map(Number);
    return { color: hue, viewBox: [x, y, w, hh] as [number, number, number, number], paths: mark.paths.map((p) => ({ d: p.d, evenodd: p.evenodd === true })) };
  });
  const inbox = apps.find((a) => a.key === "mail");
  const sites = [...apps.filter((a) => a.key !== "mail").slice(0, 6), ...(inbox ? [inbox] : [])].map((a, i) => ({
    key: a.key,
    name: a.name,
    color: lookOf(a.key, i).accent,
    glyph: SITE_GLYPHS[a.key] ?? GENERIC_GLYPH,
  }));
  return { seed: SCENE_SEED, travelers, sites, doors: doors.map((d) => ({ key: d, name: DOOR_NAMES[d], color: DOOR_COLOURS[d] })) };
}

/** The scene's data as the page carries it: JSON a script can read, never run, with `<` escaped. */
export const sceneJson = (s: HeroScene): string => JSON.stringify(s).replace(/</g, "\\u003c");

// ——— the poster: the scene, still, as SVG ———

/** The design space (client/ambient/layout.ts `DESIGN`): the poster is laid out as the live scene is. */
const W = 640;
const H = 680;
/** The workspace in front, as a share of the figure's width, and where it stands across it (layout.ts `FRONT_SHARE`, `FRONT_AT.named`). */
const FRONT_SHARE = 0.76;
const FRONT_X = 0.55;
const WS = { w: 300, h: 196 };

function workspaceSvg(s: HeroScene, cx: number, cy: number, scale: number, depth: number, label: string): string {
  const tiles = s.sites.slice(0, 7).map((site, i) => {
    const row = i < 4 ? 0 : 1;
    const inRow = row === 0 ? 4 : 3;
    const col = row === 0 ? i : i - 4;
    const left = -8 - (inRow * 52 + (inRow - 1) * 10) / 2;
    const x = left + col * 62;
    const y = -WS.h / 2 + 40 + row * 66;
    const inbox = site.key === "mail";
    const fill = inbox ? "var(--hs-inbox)" : site.color;
    const ink = inbox ? "var(--ink-2)" : "#fff";
    const g = site.glyph.stroke ? `fill="none" stroke="${ink}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"` : `fill="${ink}"`;
    return `<rect x="${x}" y="${y}" width="52" height="52" rx="13" fill="${fill}"/><path transform="translate(${x + 14} ${y + 14})" d="${site.glyph.d}" ${g}/>`;
  });
  const n = s.doors.length;
  const span = Math.min(118, 38 * (n - 1));
  const ports = s.doors.map((d, i) => {
    const y = -10 + (n > 1 ? -span / 2 + (span * i) / (n - 1) : 0);
    return `<rect x="${-WS.w / 2 - 4.5}" y="${y - 11}" width="9" height="22" rx="4.5" fill="${d.color}" fill-opacity=".55" stroke="${d.color}"/>`;
  });
  const ledger = [0, 1, 2].map((i) => `<rect x="${WS.w / 2 - 28}" y="${-WS.h / 2 + 40 + i * 13}" width="20" height="6" rx="3" fill="${s.doors[i % Math.max(n, 1)]?.color ?? "currentColor"}"/>`);
  return `<g transform="translate(${cx} ${cy}) scale(${scale})" opacity="${(0.42 + 0.58 * depth).toFixed(2)}">
<rect x="${-WS.w / 2}" y="${-WS.h / 2}" width="${WS.w}" height="${WS.h}" rx="20" class="hs-ws"/>
<text x="${-WS.w / 2 + 34}" y="${-WS.h / 2 + 22}" class="hs-label">${esc(label)}…  ·  yours alone</text>
${tiles.join("")}${ports.join("")}${ledger.join("")}
<circle cx="${WS.w / 2 - 4}" cy="${-WS.h / 2 + 4}" r="12" class="hs-ok"/><path d="M${WS.w / 2 - 9} ${-WS.h / 2 + 4.5}l3.5 3.5 7-7.5" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
</g>`;
}

/** The scene, still, as the poster: the live scene's five workspaces where it puts them, the one in front with its doors, its ledger and its verdict. */
export function scenePoster(s: HeroScene): string {
  const f = (W * FRONT_SHARE) / WS.w;
  const at = (x: number, y: number, k: number, depth: number, id: string) => workspaceSvg(s, W * x, H * y, f * k, depth, id);
  return `<svg class="hero-poster" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
${at(0.36, 0.05, 0.44, 0.34, "ws_7d02")}
${at(1.03, 0.52, 0.5, 0.42, "ws_e518")}
${at(0.86, 0.14, 0.56, 0.5, "ws_c40e")}
${at(0.88, 0.9, 0.64, 0.62, "ws_2b91")}
${at(FRONT_X, 0.56, 1, 1, "ws_3f9c")}
</svg>`;
}
