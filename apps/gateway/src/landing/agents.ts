/**
 * The front page's strip of who can be tested on benchme: the agent harnesses and the model families people run on
 * it, each by its drawn mark and its name. It says who CAN be tested and nothing of how anyone did: no numbers, no
 * order of merit, no links, no badges. It is the one place a page of benchme names an agent or a model; the sites,
 * the scenarios, the tasks and their rubrics name none (a test holds both).
 *
 * The lists follow ora's catalog of harnesses and models: a harness is here when a reader would know it by name and
 * the mark registry has a monochrome drawing for it under a confirmed licence (agent-marks.ts). A harness wears its
 * own mark, else its maker's, as it does in ora's own pages.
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
  { name: "opencode", mark: "opencode" },
  { name: "Cursor Agent", mark: "cursor" },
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

/** How tall a mark is drawn, in px: one optical size for all of them. */
const MARK_HEIGHT = 20;

/** A mark, inline: its paths in the colour of the text around it, for the eye alone (its name is beside it). */
export function agentMark(key: AgentMarkKey): string {
  const mark: AgentMark = AGENT_MARKS[key];
  const [, , w = 1, h = 1] = mark.viewBox.split(" ").map(Number);
  const width = Math.round(((MARK_HEIGHT * w) / h) * 100) / 100;
  const paths = mark.paths.map((p) => `<path${p.evenodd ? ' fill-rule="evenodd" clip-rule="evenodd"' : ""} d="${p.d}"/>`).join("");
  return `<svg class="agent-mark" viewBox="${mark.viewBox}" width="${width}" height="${MARK_HEIGHT}" fill="currentColor" aria-hidden="true" focusable="false">${paths}</svg>`;
}

const item = (a: AgentItem): string => `<li>${agentMark(a.mark)}${esc(a.name)}</li>`;

/** "a", "a and b", "a, b and c". */
const spoken = (names: readonly string[]): string => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/** The strip, for the front page alone. */
export function agentsStrip(): string {
  return `<section class="agents" aria-labelledby="agents-h"><div class="wrap">
<h2 id="agents-h">Run it with any agent</h2>
<p class="section-lede">A workspace is a set of ordinary web addresses, so anything that can use a website can be tested on it: any agent harness, on any model.</p>
<div class="agents-rows">
<div class="agents-row"><h3 id="agents-harnesses">Harnesses</h3><ul aria-labelledby="agents-harnesses">${AGENT_HARNESSES.map(item).join("")}</ul></div>
<div class="agents-row"><h3 id="agents-models">Model families</h3><ul aria-labelledby="agents-models">${AGENT_MODEL_FAMILIES.map(item).join("")}</ul><p class="agents-also">and open-weight families such as ${esc(spoken(AGENT_OPEN_FAMILIES))}</p></div>
</div>
<p class="agents-note">These names and marks belong to their owners. benchme is not affiliated with, or endorsed by, any of them.</p>
</div></section>`;
}

/** The strip's style, on the page's own tokens: no hue of its own, the marks in the quieter ink. */
export const AGENTS_CSS = `
/* who can be tested */
.agents{padding-block:28px 20px}
.agents h2{font-size:24px}
.agents .section-lede{margin-bottom:22px}
.agents-rows{border-top:1px solid var(--line)}
.agents-row{display:grid;grid-template-columns:168px minmax(0,1fr);gap:10px 24px;align-items:start;padding-block:20px;border-bottom:1px solid var(--line)}
.agents-row h3{font:600 12px/20px var(--mono);letter-spacing:.12em;text-transform:uppercase;color:var(--ink-3);margin:0}
.agents-row ul{display:flex;flex-wrap:wrap;gap:16px 34px;list-style:none;margin:0;padding:0}
.agents-row li{display:inline-flex;align-items:center;gap:10px;font:500 15px/20px var(--font);color:var(--ink);white-space:nowrap}
.agent-mark{flex:none;color:var(--ink-2)}
.agents-also{grid-column:2;margin:0;font-size:14px;color:var(--ink-3)}
.agents-note{margin:14px 0 0;font-size:13px;color:var(--ink-3)}
@media (max-width:700px){.agents-row{grid-template-columns:minmax(0,1fr);gap:12px}.agents-also{grid-column:1}.agents-row ul{gap:14px 24px}}
`;
