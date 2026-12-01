/**
 * The doors: the ways an agent reaches a workspace's sites, one cell each, each with a small real example on the
 * current benchmark's hotel site: its pages, its JSON API, its MCP server, and the tools its pages register for
 * the browser (WebMCP), the largest cell. Only the doors this deployment serves are shown; a closed one is never
 * named.
 */
import type { Door } from "@benchme/core";
import { effectLook } from "../apps/effects.js";
import type { AppTools } from "../apps/model.js";
import { inputFields } from "../apps/schema.js";
import type { AppView } from "../apps/views.js";
import { DOOR_LABELS } from "../cards.js";
import { browserFrame } from "../frame.js";
import { esc } from "../html.js";
import type { SitePicture } from "../page-files.js";
import type { LandingView } from "../page.js";
import { pictureKey } from "../page-files.js";
import { EXAMPLE_ID } from "../visual.js";

/**
 * The site the examples are written on and what they say of it (from its own rows at the example's seed): the kind
 * of page the browser example shows, and the city the examples look in, with the name a search takes it by.
 */
export const EXAMPLE_SITE = { key: "stays", page: "stay", city: "Ostrand", cityField: "city", stay: { id: "foxglove-lofts", name: "Foxglove Lofts" } } as const;

const ws = `/w/${EXAMPLE_ID.slice(0, 9)}…`;

/** The example site's tools, where this deployment shows them (apps/views.ts): what the cells' examples are read from. No tool is written down here. */
const exampleApp = (v: LandingView): (AppView & { tools: AppTools }) | null => {
  const app = v.cards.find((c) => c.current)?.apps.find((a) => a.key === EXAMPLE_SITE.key);
  return app?.tools ? { ...app, tools: app.tools } : null;
};

/**
 * The browser door's cell. Its example is the example page's own tools, read from the site's catalog: the ones that
 * page adds, how many every page has besides, and the way to all of them. Where the catalog is not shown here, the
 * cell keeps its words and its picture and names no tool.
 */
function webmcpCell(site: string, picture: SitePicture | null, app: (AppView & { tools: AppTools }) | null): string {
  const page = app?.tools.pages.find((p) => p.key === EXAMPLE_SITE.page);
  const every = app?.tools.pages.find((p) => p.every);
  const rows = (page?.tools ?? []).map((t) => `<li><code>${esc(t.name)}</code><span class="fx fx-${esc(t.effect)}">${esc(effectLook(t.effect).label)}</span></li>`).join("");
  const panel =
    app && page
      ? `\n<div class="tools-panel"><p class="label">Registered on this page</p><ul>${rows}</ul>${every ? `<p class="more">+ ${every.tools.length} on every page</p>` : ""}<p class="more"><a href="${esc(app.page)}">See them all<span class="sr">: the tools of ${esc(app.name)}, page by page</span> <span aria-hidden="true">→</span></a></p></div>`
      : "";
  // The registration it shows is one of that page's own: the last the page adds.
  const sample = page?.tools.at(-1)?.name;
  return `<div class="door-copy"><p class="door-tag"><i></i>${DOOR_LABELS.webmcp}</p><h3>The pages register their own tools.</h3><p>A page hands the agent the tools that fit it, in the browser, and each call is checked like a click.</p>
<pre class="code"><span class="k">navigator</span>.modelContext.<span class="f">registerTool</span>({
  name: ${sample ? `<span class="s">"${esc(sample)}"</span>` : `<span class="d">…</span>`},
  inputSchema: { <span class="d">…</span> },
  execute: (args) =&gt; <span class="d">…</span>
})</pre></div>
<div class="door-art"><div class="webmcp-stage">${browserFrame({ url: `${ws}/${site}/stays/${EXAMPLE_SITE.stay.id}`, picture, alt: `A stay's page on the hotel site, as the agent's browser shows it`, colour: 2, name: EXAMPLE_SITE.stay.name })}${panel}</div></div>`;
}

function pageCell(site: string, picture: SitePicture | null): string {
  return `<div class="door-copy"><p class="door-tag"><i></i>${DOOR_LABELS.page}</p><h3>The site, as a person sees it.</h3><p>Search, forms, sign-in with a code from the inbox.</p></div>
<div class="door-art">${browserFrame({ url: `${ws}/${site}/search?city=${EXAMPLE_SITE.city}`, picture, alt: `The hotel site's results for ${EXAMPLE_SITE.city}, as a person sees them`, colour: 2, name: "Search results" })}</div>`;
}

function restCell(site: string): string {
  return `<div class="door-copy"><p class="door-tag"><i></i>${DOOR_LABELS.rest}</p><h3>A JSON API on every site.</h3><p>The same rows, under each site's address in the workspace.</p></div>
<pre class="code"><span class="prompt">$ </span><span class="c">curl</span> ${ws}/${site}/api/v1/stays?city=<span class="s">${EXAMPLE_SITE.city}</span>
<span class="d">{</span> <span class="k">"items"</span>: [ { <span class="k">"stayId"</span>: <span class="s">"${EXAMPLE_SITE.stay.id}"</span>,
    <span class="k">"name"</span>: <span class="s">"${EXAMPLE_SITE.stay.name}"</span>, <span class="d">…</span> }, <span class="d">… 6 more</span> ] <span class="d">}</span></pre>`;
}

/**
 * The server door's cell. Its example call is the catalog's own search by city: the first tool that only reads and
 * takes the city. Where the catalog is not shown here, or has no such tool, it is the call every such server answers.
 */
function mcpCell(app: (AppView & { tools: AppTools }) | null): string {
  const field = EXAMPLE_SITE.cityField;
  const tool = app?.tools.tools.find((t) => t.effect === "read" && inputFields(t.inputSchema).some((f) => f.name === field));
  const example = tool
    ? `<span class="d">→</span> <span class="f">tools/call</span> <span class="k">${esc(tool.name)}</span> { <span class="k">"${field}"</span>: <span class="s">"${EXAMPLE_SITE.city}"</span> }
<span class="d">←</span> 7 stays in ${EXAMPLE_SITE.city}: <span class="s">"${EXAMPLE_SITE.stay.name}"</span>, <span class="d">…</span>`
    : `<span class="d">→</span> <span class="f">tools/list</span>
<span class="d">←</span> every tool of the site, each with its schema`;
  return `<div class="door-copy"><p class="door-tag"><i></i>${DOOR_LABELS.mcp}</p><h3>An MCP server per site.</h3><p>Over Streamable HTTP: an app's MCP server is at <code>/w/&lt;id&gt;/&lt;app&gt;/mcp</code>.</p></div>
<pre class="code">${example}</pre>`;
}

/** The order the cells come in: the browser's own door first, the largest. */
const ORDER: readonly Door[] = ["webmcp", "page", "rest", "mcp"];

export function doorsSection(v: LandingView): string {
  const open = ORDER.filter((d) => v.doors.includes(d));
  const site = EXAMPLE_SITE.key;
  const app = exampleApp(v);
  const cells: Record<Door, () => string> = {
    webmcp: () => webmcpCell(site, v.pictures.get(pictureKey(site, "stay")) ?? v.pictures.get(pictureKey(site, "home")) ?? null, app),
    page: () => pageCell(site, v.pagePicture),
    rest: () => restCell(site),
    mcp: () => mcpCell(app),
  };
  const count = ["One way in.", "Two ways in.", "Three ways in.", "Four ways in."][open.length - 1] ?? `${open.length} ways in.`;
  const body = open.map((d) => `<article class="door door-${d}" data-door="${d}">${cells[d]()}</article>`).join("\n");
  return `<section class="block band-dark" id="doors" aria-labelledby="doors-h"><div class="wrap">
<div class="section-head"><p class="eyebrow">The doors</p><h2 id="doors-h">${count}<span class="mute"> The same sites behind each.</span></h2>
<p class="section-lede">An agent reaches a workspace the way it works best, and a run can be held to one door.</p></div>
<div class="bento" data-n="${open.length}">
${body}
</div>
</div></section>`;
}

export const DOORS_CSS = `
/* the doors: a band in ink, the page's one change of light, its tokens redrawn so everything in it follows */
.band-dark{--bg:#161512;--surface:#1e1c19;--panel:#1b1916;--bg-2:#2a2723;--ink:#f6f1e4;--ink-2:#d1cbbc;--ink-3:#a9a395;--ink-4:#7f7a6e;--line:#2e2b26;--line-2:#423e37;--accent:#f6f1e4;--accent-2:#d1cbbc;--accent-soft:#2f2c28;--focus:#f6f1e4;--shadow:0 1px 2px rgb(0 0 0/.3),0 8px 24px rgb(0 0 0/.3);--shadow-lg:0 1px 2px rgb(0 0 0/.4),0 24px 48px -16px rgb(0 0 0/.6);background:var(--bg);color:var(--ink);color-scheme:dark;border-top-color:transparent!important}
@media (prefers-color-scheme:dark){.band-dark{--bg:#110f0d;--surface:#1a1815;--panel:#171512;--line:#2a2722}}
.band-dark + section{border-top-color:transparent!important}
.band-dark .door .code{background:#0c0b09;border:1px solid var(--line)}
.bento{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:16px}
.door{position:relative;display:flex;flex-direction:column;gap:22px;min-width:0;background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);padding:26px;overflow:hidden}
.bento[data-n="1"] .door{grid-column:span 6}.bento[data-n="2"] .door{grid-column:span 3}.bento[data-n="3"] .door{grid-column:span 2}
.bento[data-n="4"] .door-webmcp{grid-column:span 4}.bento[data-n="4"] .door-page{grid-column:span 2}.bento[data-n="4"] .door-rest,.bento[data-n="4"] .door-mcp{grid-column:span 3}
.door-tag{display:inline-flex;align-items:center;gap:8px;margin:0 0 14px;font:500 11.5px/1 var(--mono);letter-spacing:.14em;text-transform:uppercase;color:var(--ink-2)}
.door-tag i{width:8px;height:8px;border-radius:2px;background:var(--door-page)}
.door-rest .door-tag i{background:var(--door-rest)}.door-mcp .door-tag i{background:var(--door-mcp)}.door-webmcp .door-tag i{background:var(--door-webmcp)}
.door h3{font:500 22px/1.2 var(--font);letter-spacing:-.025em;margin:0 0 8px}
.door-copy p:not(.door-tag){margin:0;font-size:15px;line-height:1.55;color:var(--ink-3);max-width:34em}
.door-copy code{font-size:.86em;background:var(--bg-2);color:var(--ink);border-radius:5px;padding:.12em .38em;overflow-wrap:anywhere}
.door .code{margin:auto 0 0;background:var(--term);color:var(--term-ink);border-radius:10px;padding:14px 16px;font:12.5px/1.7 var(--mono);white-space:pre;overflow-x:auto}
.door .code .k{color:var(--term-key)}.door .code .s{color:var(--term-str)}.door .code .n{color:var(--term-num)}.door .code .d,.door .code .prompt{color:var(--term-dim)}.door .code .f{color:var(--term-fn)}.door .code .c{font-weight:600}
.door-art{margin-top:auto;min-width:0}
/* the browser's own door: the largest cell, in its colour */
.door-webmcp{border-color:color-mix(in srgb,var(--door-webmcp) 45%,var(--line));background:radial-gradient(90% 80% at 85% 10%,color-mix(in srgb,var(--door-webmcp) 20%,var(--surface)),var(--surface) 70%)}
.door-webmcp h3{font-size:28px;letter-spacing:-.03em}
.bento[data-n="4"] .door-webmcp{display:grid;grid-template-columns:minmax(0,.9fr) minmax(0,1.1fr);gap:28px;align-items:stretch}
.door-webmcp .door-copy{display:flex;flex-direction:column}
.door-webmcp .code{margin-top:22px}
.webmcp-stage{position:relative;padding-bottom:28px}
.tools-panel{position:absolute;right:-6px;bottom:0;width:min(250px,72%);background:color-mix(in srgb,var(--surface) 92%,transparent);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);border:1px solid color-mix(in srgb,var(--door-webmcp) 40%,var(--line));border-radius:12px;box-shadow:var(--shadow-lg),0 0 0 4px color-mix(in srgb,var(--door-webmcp) 12%,transparent);padding:12px 12px 10px}
.tools-panel .label{font-size:10px;margin-bottom:8px;color:var(--ink-3)}
.tools-panel ul{list-style:none;margin:0;padding:0;display:grid;gap:4px}
.tools-panel li{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:5px 7px;border-radius:7px;background:var(--bg)}
.tools-panel code{font-size:11.5px;color:var(--ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fx{font:500 10px/1 var(--mono);letter-spacing:.06em;text-transform:uppercase;color:var(--ink-3);border:1px solid var(--line-2);border-radius:999px;padding:3px 6px;flex:none}
.fx-quote{color:var(--door-webmcp);border-color:color-mix(in srgb,var(--door-webmcp) 45%,transparent)}
.tools-panel .more{margin:8px 2px 0;font-size:11.5px;color:var(--ink-3)}
.tools-panel .more a{color:var(--ink);text-decoration:none;border-bottom:1px solid var(--line-2)}.tools-panel .more a:hover{border-color:var(--ink)}
@media (max-width:1100px){.bento[data-n="4"] .door-webmcp{grid-column:span 6;}.bento[data-n="4"] .door-page{grid-column:span 6}.bento[data-n="4"] .door-page{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.2fr);align-items:center}}
@media (max-width:860px){.bento{grid-template-columns:minmax(0,1fr)}.bento .door,.bento[data-n] .door{grid-column:auto}.bento[data-n="4"] .door-webmcp,.bento[data-n="4"] .door-page{display:flex;align-items:stretch}.door{padding:22px}}
@media (max-width:480px){.tools-panel{position:relative;right:auto;width:auto;margin:-28px 10px 0}.webmcp-stage{padding-bottom:0}.door .code{white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px}}
`;
