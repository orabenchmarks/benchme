/**
 * An app's own view, under its scenario: what it is, and its tools as a graph or as a list (by page, or by tool).
 * The three are drawings of one model (model.ts) and each has an address of its own, so the choice is a link: it
 * works with scripts off, and a view can be shared. Like every page of the site, it names no door this deployment
 * keeps closed.
 */
import { DOOR_LABELS } from "../cards.js";
import { browserFrame } from "../frame.js";
import { esc } from "../html.js";
import { bar, shell, type NavView } from "../layout.js";
import type { SitePicture } from "../page-files.js";
import { EXAMPLE_ID } from "../visual.js";
import { effectCounts, effectIcon, effectLook, effectClass } from "./effects.js";
import { toolGraph } from "./graph.js";
import { listByPage, listByTool, type ListLinks } from "./lists.js";
import { countsOf, pageAnchor, type AppTools } from "./model.js";
import type { AppView, ToolDoor } from "./views.js";

/** An app with tools to show. */
type ShownApp = AppView & { tools: AppTools };

/** One way of showing an app's tools: its word in the address, its name on the switch, and its drawing. */
type ToolsView = { key: string; label: string; render(a: ShownApp, links: ListLinks): string };

const graphSays = "A line joins a page to each tool on it. Open a page or a tool to read it in the lists.";

/** The graph's key, beside it: each effect its tools have, as the mark the graph draws it with and its word. */
const graphKey = (m: AppTools): string =>
  `<ul class="graph-key" aria-label="The marks">${effectCounts(m.tools).map(({ effect }) => `<li>${effectIcon(effect)}${esc(effectLook(effect).label)}</li>`).join("")}</ul>`;

/** The views, in the order the switch offers them; the first is what an address without a view shows. Another view is another entry. */
export const TOOLS_VIEWS: readonly ToolsView[] = [
  {
    key: "graph",
    label: "Graph",
    render: (a, links) => `<div class="graph-head"><p class="graph-says" id="graph-says">${graphSays}<span class="sr"> The lists say the same in words.</span></p>${graphKey(a.tools)}</div>
<div class="graph">${toolGraph(a.name, a.tools, links)}</div>`,
  },
  { key: "pages", label: "List by page", render: (a, links) => listByPage(a.tools, links) },
  { key: "tools", label: "List by tool", render: (a, links) => listByTool(a.tools, links) },
];
export const DEFAULT_VIEW = (TOOLS_VIEWS[0] as ToolsView).key;

/** The view an address asks for: the one it names, else the first. */
export const viewOf = (asked: string | undefined): ToolsView => TOOLS_VIEWS.find((v) => v.key === asked) ?? (TOOLS_VIEWS[0] as ToolsView);

/** A view's address: the app's own for the first view, `?view=` for another, and a place in it. */
export const viewHref = (a: Pick<AppView, "page">, view: string, anchor = ""): string => `${a.page}${view === DEFAULT_VIEW ? "" : `?view=${encodeURIComponent(view)}`}${anchor ? `#${anchor}` : ""}`;

/** Where the tools are reached on this deployment, in a sentence that names only its open doors. */
export function reachedSays(doors: readonly ToolDoor[]): string {
  const pages = doors.includes("webmcp");
  const server = doors.includes("mcp");
  if (pages && server) return `A page registers the tools for what a person can do on it, in the agent's browser (${DOOR_LABELS.webmcp}). The site's ${DOOR_LABELS.mcp} server has them all, whatever the page.`;
  if (pages) return `A page registers the tools for what a person can do on it, in the agent's browser (${DOOR_LABELS.webmcp}).`;
  return `The site's ${DOOR_LABELS.mcp} server has every tool. Each is shown with the page that has its control.`;
}

const plural = (n: number, one: string, many = `${one}s`): string => (n === 1 ? one : many);

function legend(m: AppTools): string {
  const rows = effectCounts(m.tools).map(({ effect, count }) => {
    const look = effectLook(effect);
    return `<li><span class="eff ${effectClass(effect)}">${effectIcon(effect)}${esc(look.label)}</span><b>${count}</b>${look.says ? `<span class="says">${esc(look.says)}</span>` : ""}</li>`;
  });
  return `<div class="eff-legend"><p class="label" id="legend-h">What its tools do</p><ul aria-labelledby="legend-h">${rows.join("")}</ul></div>`;
}

function head(a: AppView, picture: SitePicture | null): string {
  const counts = a.tools ? countsOf(a.tools) : null;
  const stats = counts
    ? `<ul class="stats" aria-label="${esc(a.name)} in numbers"><li><b>${counts.tools}</b>${plural(counts.tools, "tool")}</li><li><b>${counts.everyPage}</b>on every page</li><li><b>${counts.ownPages}</b>${plural(counts.ownPages, "page")} with their own</li></ul>`
    : "";
  const frame = picture ? browserFrame({ url: `/w/${EXAMPLE_ID.slice(0, 9)}…/${a.key}/`, picture, alt: `${a.name}'s front page`, colour: 0, name: a.name, eager: true }) : "";
  const side = a.tools ? `${frame}${legend(a.tools)}${a.catalogHref ? `<p class="sources"><a href="${esc(a.catalogHref)}">Its catalog file in the repository</a></p>` : ""}` : frame;
  return `<section class="page-head app-head" aria-labelledby="page-h"><div class="wrap">
<div>
<p class="crumbs"><a href="/scenarios/${encodeURIComponent(a.scenario.key)}#apps"><span aria-hidden="true">←</span> ${esc(a.scenario.title)}</a></p>
<p class="eyebrow">App <code>${esc(a.key)}</code>${a.kind ? `<span class="site-tag">${esc(a.kind.charAt(0).toUpperCase() + a.kind.slice(1))}</span>` : ""}</p>
<h1 id="page-h">${esc(a.name)}</h1>
${a.line ? `<p class="lede">${esc(a.line)}</p>` : ""}
${stats}
</div>
${side ? `<div class="page-side">${side}</div>` : ""}
</div></section>`;
}

/**
 * The app's view. With tools to show: the switch and the asked view. Without: what the app is, and why its tools are
 * not here where there is something to say.
 */
export function appPage(a: AppView, o: { view?: string; nav: NavView; picture?: SitePicture | null }): string {
  const tools = a.tools;
  if (!tools) {
    return shell(
      `${a.name} · ${a.scenario.key} · benchme`,
      `${bar(o.nav, false)}
<main>
${head(a, o.picture ?? null)}
<section class="block" aria-labelledby="tools-h"><div class="wrap">
<h2 id="tools-h">Its tools</h2>
<p class="empty">${esc(a.note ?? "This deployment shows no tools for it.")}</p>
</div></section>
</main>`,
    );
  }
  const shown: ShownApp = { ...a, tools };
  const view = viewOf(o.view);
  const links: ListLinks = { page: (key) => viewHref(a, "pages", `page-${pageAnchor(key)}`), tool: (name) => viewHref(a, "tools", `tool-${name}`) };
  const switcher = TOOLS_VIEWS.map((v) => `<li><a href="${esc(viewHref(a, v.key))}#tools"${v === view ? ' aria-current="page"' : ""}>${v.label}</a></li>`).join("");
  return shell(
    `${a.name} · ${a.scenario.key} · benchme`,
    `<a class="skip" href="#tools">Skip to its tools</a>
${bar(o.nav, false)}
<main>
${head(a, o.picture ?? null)}
<section class="block" id="tools" aria-labelledby="tools-h" data-view="${view.key}"><div class="wrap">
<div class="view-head"><div><h2 id="tools-h">Its tools, page by page</h2>
<p class="section-lede">${esc(reachedSays(a.toolDoors))}</p></div>
<nav class="views" aria-label="Show its tools as"><ul>${switcher}</ul></nav></div>
${view.render(shown, links)}
</div></section>
</main>`,
  );
}

/** The page for an app its scenario does not have. */
export function unknownAppPage(scenario: { key: string; title: string }, app: string, nav: NavView): string {
  return shell(
    "No such app · benchme",
    `${bar(nav, false)}
<main><section class="page-head"><div class="wrap"><div>
<p class="crumbs"><a href="/scenarios/${encodeURIComponent(scenario.key)}#apps"><span aria-hidden="true">←</span> ${esc(scenario.title)}</a></p>
<h1>No such app</h1>
<p class="lede">This scenario has no app <code>${esc(app)}</code>.</p>
</div></div></section></main>`,
  );
}
