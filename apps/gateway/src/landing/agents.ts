/**
 * The front page's strip of who can be tested on benchme: the agent harnesses and the model families people run on
 * it, each by its drawn mark and its name. It says who CAN be tested and nothing of how anyone did: no numbers, no
 * order of merit, no links, no badges. It is the one place a page of benchme names an agent or a model; the sites,
 * the scenarios, the tasks and their rubrics name none (a test holds both).
 *
 * The lists follow ora's catalog of harnesses and models: a harness is here when a reader would know it by name and
 * the mark registry has a monochrome drawing for it under a confirmed licence (agent-marks.ts). A harness wears its
 * own mark, else its maker's, as ora's own pages draw it (Codex the OpenAI knot, DeepAgents LangChain's mark, the
 * Claude Agent SDK the Claude burst). Gemini CLI, which ora's catalog does not carry, wears Google's Gemini spark, the
 * mark the registry gives a harness Google makes.
 */
import { AGENT_MARKS, type AgentMark, type AgentMarkKey } from "./agent-marks.js";
import { esc } from "./html.js";

/** One thing that can be tested: its name as its maker writes it, and the drawing it wears. */
export type AgentItem = { readonly name: string; readonly mark: AgentMarkKey };

/** The harnesses, the best known first. Taking a mark down is removing its line. */
export const AGENT_HARNESSES: readonly AgentItem[] = [
  { name: "Claude Code", mark: "claude-code" },
  { name: "Codex", mark: "openai" },
  { name: "Gemini CLI", mark: "google-gemini" },
  { name: "OpenClaw", mark: "openclaw" },
  { name: "Hermes", mark: "hermes-agent" },
  { name: "Claude Agent SDK", mark: "claude" },
  { name: "Cursor Agent", mark: "cursor" },
  { name: "opencode", mark: "opencode" },
  { name: "Aider", mark: "aider" },
  { name: "Continue", mark: "continue" },
  { name: "DeepAgents", mark: "langchain" },
];

/** The model families that have a drawn mark: by family, never by version. */
export const AGENT_MODEL_FAMILIES: readonly AgentItem[] = [
  { name: "Claude", mark: "claude" },
  { name: "GPT", mark: "openai" },
  { name: "Gemini", mark: "google-gemini" },
  { name: "DeepSeek", mark: "deepseek" },
  { name: "Perplexity Sonar", mark: "perplexity" },
];

/** The open-weight families the catalog carries too, which have no drawn mark: named in words. */
export const AGENT_OPEN_FAMILIES: readonly string[] = ["Qwen", "Kimi", "GLM", "MiniMax", "Nemotron"];

/** Every name the strip shows: what a neutrality test looks for everywhere else. */
export const AGENT_STRIP_NAMES: readonly string[] = [...AGENT_HARNESSES.map((a) => a.name), ...AGENT_MODEL_FAMILIES.map((a) => a.name), ...AGENT_OPEN_FAMILIES];

/**
 * The colour each mark is drawn in: its maker's own. Where ora's mark registry has the maker's full-colour artwork
 * (`from` names it), its colour; otherwise the maker's hue in ora's catalog (@ora/harness-catalog `brand-hues.ts`,
 * the base shade), light and dark. The drawing stays one shape, painted in that colour; in forced-colours mode it
 * takes the text colour like any other text.
 */
export type MarkColour = {
  readonly light: string;
  readonly dark: string;
  /** Where the colour is ora's: the registry file of the maker's full-colour artwork, or the maker's hue in the catalog. */
  readonly art?: string;
  readonly hue?: string;
};
export const MARK_COLOURS: Readonly<Record<AgentMarkKey, MarkColour>> = {
  "claude-code": { light: "#D97757", dark: "#D97757", art: "brand/claude.ts" },
  claude: { light: "#D97757", dark: "#D97757", art: "brand/claude.ts" },
  openai: { light: "#10A37F", dark: "#10A37F", hue: "jade" },
  "google-gemini": { light: "#3689FF", dark: "#3689FF", art: "brand/gemini-color.ts" },
  openclaw: { light: "#FF4D4D", dark: "#FF4D4D", art: "harness/openclaw.ts" },
  "hermes-agent": { light: "#DB2777", dark: "#DB2777", hue: "rose" },
  opencode: { light: "#84CC16", dark: "#84CC16", hue: "lime" },
  cursor: { light: "#B808C7", dark: "#B808C7", hue: "orchid" },
  aider: { light: "#617209", dark: "#617209", hue: "moss" },
  continue: { light: "#47389F", dark: "#948EFD", hue: "iris" },
  langchain: { light: "#90266D", dark: "#EF7EC3", hue: "berry" },
  deepseek: { light: "#4D6BFE", dark: "#4D6BFE", art: "brand/deepseek.ts" },
  perplexity: { light: "#20808D", dark: "#20808D", art: "brand/perplexity.ts" },
};

/** A mark's colours as the custom properties its drawing reads (`--mk` in light, `--mk-d` in dark). */
export const markColourStyle = (key: AgentMarkKey): string => `--mk:${MARK_COLOURS[key].light};--mk-d:${MARK_COLOURS[key].dark}`;

/** How tall a mark is drawn, in px: one size for all of them. */
const MARK_HEIGHT = 20;

/**
 * The marks that fill their whole box with ink and so look bigger than the rest at the same size, and how much of the
 * box each is drawn in for all of them to look one size. The drawing is never changed: its box is widened around it.
 */
export const OPTICAL_SCALE: Readonly<Partial<Record<AgentMarkKey, number>>> = { opencode: 0.84, aider: 0.84, "hermes-agent": 0.94, cursor: 0.94 };

/** Round to two decimals, as an attribute is written. */
const r2 = (n: number): number => Math.round(n * 100) / 100;

/** A mark's box as it is drawn: its own, widened about its centre by its optical scale. */
export function drawnBox(key: AgentMarkKey): [number, number, number, number] {
  const [x = 0, y = 0, w = 1, h = 1] = AGENT_MARKS[key].viewBox.split(" ").map(Number);
  const scale = OPTICAL_SCALE[key] ?? 1;
  const [bw, bh] = [w / scale, h / scale];
  return [r2(x - (bw - w) / 2), r2(y - (bh - h) / 2), r2(bw), r2(bh)];
}

/** A mark, inline, in its maker's colour (`--mk`, `--mk-d`), for the eye alone (its name is beside it). */
export function agentMark(key: AgentMarkKey): string {
  const mark: AgentMark = AGENT_MARKS[key];
  const [x, y, w, h] = drawnBox(key);
  const paths = mark.paths.map((p) => `<path${p.evenodd ? ' fill-rule="evenodd" clip-rule="evenodd"' : ""} d="${p.d}"/>`).join("");
  return `<svg class="agent-mark" viewBox="${x} ${y} ${w} ${h}" width="${r2((MARK_HEIGHT * w) / h)}" height="${MARK_HEIGHT}" fill="currentColor" style="${markColourStyle(key)}" aria-hidden="true" focusable="false">${paths}</svg>`;
}

const item = (a: AgentItem): string => `<li>${agentMark(a.mark)}<span>${esc(a.name)}</span></li>`;

/** "a", "a and b", "a, b and c". */
const spoken = (names: readonly string[]): string => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/**
 * The roster under the hero (after kalanu's harness roster): who can be tested, each by its mark in its maker's
 * colour and its name, on a grid whose columns stand on the same lines at every width; then the model families the
 * same way, the open-weight families in words, and whose the names and marks are.
 */
export function agentsRoster(): string {
  return `<section class="agents" aria-labelledby="agents-h"><div class="wrap">
<div class="agents-head"><h2 id="agents-h"><span class="agents-dot" aria-hidden="true"></span>Run it with any agent</h2>
<p class="section-lede">A workspace is a set of ordinary web addresses, so anything that can use a website can be tested on it: any agent harness, on any model.</p></div>
<div class="agents-rows">
<div class="agents-row"><h3 id="agents-harnesses">Harnesses</h3><ul aria-labelledby="agents-harnesses">${AGENT_HARNESSES.map(item).join("")}</ul></div>
<div class="agents-row"><h3 id="agents-models">Model families</h3><ul aria-labelledby="agents-models">${AGENT_MODEL_FAMILIES.map(item).join("")}</ul><p class="agents-also">and open-weight families such as ${esc(spoken(AGENT_OPEN_FAMILIES))}</p></div>
</div>
<p class="agents-note">These names and marks belong to their owners. benchme is not affiliated with, or endorsed by, any of them.</p>
</div></section>`;
}

/** The roster under its earlier name, for a page that still calls it so. */
export const agentsStrip = agentsRoster;

/** The strip's style, on the page's own tokens: no hue of its own, the marks in the quieter ink. */
export const AGENTS_CSS = `
/* who can be tested: the roster, kalanu's grid, every mark in its maker's colour */
.agents{padding-block:30px 22px}
.agents-head{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.25fr);gap:8px 40px;align-items:end;margin-bottom:18px}
@media (max-width:860px){.agents-head{grid-template-columns:minmax(0,1fr)}}
.agents h2{display:flex;align-items:center;gap:10px;font:600 12px/1.2 var(--mono);letter-spacing:.14em;text-transform:uppercase;color:var(--ink-3);margin:0}
.agents-dot{width:7px;height:7px;border-radius:50%;background:var(--ink)}
.agents .section-lede{margin:0;font-size:15px}
.agents-rows{border-top:1px solid var(--line)}
.agents-row{display:grid;grid-template-columns:150px minmax(0,1fr);gap:12px 24px;align-items:start;padding-block:18px;border-bottom:1px solid var(--line)}
.agents-row h3{font:600 11.5px/22px var(--mono);letter-spacing:.12em;text-transform:uppercase;color:var(--ink-3);margin:0}
.agents-row ul{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px 0;list-style:none;margin:0;padding:0}
@media (max-width:1100px){.agents-row ul{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media (max-width:700px){.agents-row{grid-template-columns:minmax(0,1fr);gap:12px}.agents-row ul{grid-template-columns:repeat(2,minmax(0,1fr))}}
.agents-row li{display:flex;align-items:center;gap:10px;min-width:0;padding-right:12px;font:500 15px/22px var(--font);color:var(--ink)}
.agents-row li span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.agent-mark{flex:none;color:var(--mk,var(--ink-2))}
@media (prefers-color-scheme:dark){.agent-mark{color:var(--mk-d,var(--mk,var(--ink-2)))}}
@media (forced-colors:active){.agent-mark{color:CanvasText}}
.agents-also{grid-column:2;margin:2px 0 0;font-size:14px;color:var(--ink-3)}
.agents-note{margin:14px 0 0;font-size:13px;color:var(--ink-3)}
@media (max-width:700px){.agents-also{grid-column:1}}
`;
