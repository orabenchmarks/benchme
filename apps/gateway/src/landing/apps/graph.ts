/**
 * The graph: an app, its pages and its tools, with a line from each page to each tool registered on it. Drawn here,
 * as inline SVG, from the model the lists are drawn from (model.ts), so it shows the same pairs and no other.
 *
 * Three columns: the app, the pages under it, the tools beside them. A tool sits with the first page that registers
 * it, and a page beside the middle of its tools, so most lines are short. Across, every position is a share of the
 * figure's width; down, it is in pixels: the picture is drawn at the width it is given, a phone's included, and its
 * words are never scaled smaller than they are set.
 *
 * Every page and every tool is a link to its place in the lists, named with what it is joined to, so the graph reads
 * the same without the lines; the lists are its text in full.
 */
import { esc, spoken } from "../html.js";
import type { CatalogTool } from "../tool-catalogs.js";
import { effectLook, effectMark } from "./effects.js";
import { pagesOf, type AppTools, type ToolPage } from "./model.js";

/** Down the picture, in px: a tool's row and its box, the gap between two pages' tools, a page's box and the least room between two. */
const ROW = 30;
const TOOL_H = 24;
const GROUP_GAP = 12;
const PAGE_H = 28;
const PAGE_GAP = 8;
/** The app's box, and where the first page may start under it. */
const APP_H = 34;
const PAGES_TOP = APP_H + 14;

/** Across the picture, in shares of its width: the trunk under the app, the pages' column, the tools' column, and the app's own box (which may reach over the gap between them: nothing else is on its row but the first tool). */
const X = { trunk: 2, page: 4, pageW: 28, tool: 42, toolW: 58, appW: 40 } as const;
const pct = (n: number): string => `${n}%`;
/** A name longer than this is set a little tighter, so the longest still fits its box on a small phone. */
const LONG_NAME = 24;
/** Where a tool's title starts in its box, in px: past the longest name, and shown only where the box is wide enough to hold both (style.ts). */
const TITLE_X = 240;

export type GraphLayout = {
  height: number;
  /** Each tool's top. */
  tools: { tool: CatalogTool; y: number }[];
  /** Each page's middle. */
  pages: { page: ToolPage; cy: number }[];
};

/** Where everything sits, down the picture. */
export function layoutOf(m: AppTools): GraphLayout {
  const firstPage = (t: CatalogTool): number => m.pages.findIndex((p) => p.tools.includes(t));
  const ordered = m.tools.map((tool, at) => ({ tool, at, group: firstPage(tool) })).sort((a, b) => a.group - b.group || a.at - b.at);
  const tools: GraphLayout["tools"] = [];
  let y = 0;
  ordered.forEach((o, i) => {
    if (i > 0 && o.group !== ordered[i - 1]?.group) y += GROUP_GAP;
    tools.push({ tool: o.tool, y });
    y += ROW;
  });
  const toolsBottom = Math.max(0, y - (ROW - TOOL_H));
  const middleOf = (t: CatalogTool): number => (tools.find((p) => p.tool === t)?.y ?? 0) + TOOL_H / 2;
  // A page beside the middle of its tools, then moved down where two would overlap.
  const wanted = m.pages.map((page) => ({ page, cy: page.tools.reduce((sum, t) => sum + middleOf(t), 0) / Math.max(page.tools.length, 1) })).sort((a, b) => a.cy - b.cy);
  let floor = PAGES_TOP + PAGE_H / 2;
  const pages = wanted.map(({ page, cy }) => {
    const at = Math.round(Math.max(cy, floor));
    floor = at + PAGE_H + PAGE_GAP;
    return { page, cy: at };
  });
  const pagesBottom = (pages.at(-1)?.cy ?? 0) + PAGE_H / 2;
  return { height: Math.ceil(Math.max(toolsBottom, pagesBottom, APP_H)) + 2, tools, pages };
}

export type GraphLinks = { page(key: string): string; tool(name: string): string };

/** The graph of `m`, for the app called `appName`. `links` gives each page's and each tool's place in the lists. */
export function toolGraph(appName: string, m: AppTools, links: GraphLinks): string {
  const layout = layoutOf(m);
  const topOf = new Map(layout.tools.map((t) => [t.tool, t.y]));
  const middleOf = new Map(layout.pages.map((p) => [p.page, p.cy]));
  const edge = (page: ToolPage, tool: CatalogTool, cls: string): string =>
    `<line class="${cls}" data-page="${esc(page.key)}" data-tool="${esc(tool.name)}" x1="${pct(X.page + X.pageW)}" y1="${middleOf.get(page) ?? 0}" x2="${pct(X.tool)}" y2="${(topOf.get(tool) ?? 0) + TOOL_H / 2}"/>`;

  const pages = layout.pages.map(({ page, cy }) => {
    const label = `${page.label}: ${spoken(page.tools.map((t) => t.name))}`;
    return `<g class="g-page${page.every ? " g-every" : ""}">
<line class="g-tick" x1="${pct(X.trunk)}" y1="${cy}" x2="${pct(X.page)}" y2="${cy}"/>
${page.tools.map((t) => edge(page, t, "g-edge")).join("")}
<a href="${esc(links.page(page.key))}" aria-label="${esc(label)}"><svg x="${pct(X.page)}" y="${cy - PAGE_H / 2}" width="${pct(X.pageW)}" height="${PAGE_H}" overflow="visible" data-node="page" data-key="${esc(page.key)}"><rect class="g-box" x="0" y=".5" width="100%" height="${PAGE_H - 1}" rx="7"/><text class="g-page-name" x="10" y="${PAGE_H / 2}" dy=".35em">${esc(page.label)}</text><text class="g-count" x="100%" dx="-9" y="${PAGE_H / 2}" dy=".35em" text-anchor="end">${page.tools.length}</text></svg></a>
</g>`;
  });

  const tools = layout.tools.map(({ tool, y }) => {
    const on = pagesOf(m, tool);
    const label = `${tool.name}: ${tool.title}. ${effectLook(tool.effect).label}. On ${spoken(on.map((p) => (p.every ? "every page" : p.label)))}.`;
    return `<g class="g-tool">
${on.map((p) => edge(p, tool, "g-edge-on")).join("")}
<a href="${esc(links.tool(tool.name))}" aria-label="${esc(label)}"><svg x="${pct(X.tool)}" y="${y}" width="${pct(X.toolW)}" height="${TOOL_H}" overflow="visible" data-node="tool" data-key="${esc(tool.name)}"><rect class="g-box" x="0" y=".5" width="100%" height="${TOOL_H - 1}" rx="6"/>${effectMark(tool.effect, 11, TOOL_H / 2)}<text class="g-tool-name${tool.name.length > LONG_NAME ? " g-long" : ""}" x="20" y="${TOOL_H / 2}" dy=".35em">${esc(tool.name)}</text><text class="g-title" x="${TITLE_X}" y="${TOOL_H / 2}" dy=".35em">${esc(tool.title)}</text><text class="g-fx" x="100%" dx="-9" y="${TOOL_H / 2}" dy=".35em" text-anchor="end">${esc(effectLook(tool.effect).label)}</text></svg></a>
</g>`;
  });

  const lastPage = layout.pages.at(-1)?.cy ?? APP_H;
  return `<svg class="tgraph" width="100%" height="${layout.height}" role="group" aria-label="${esc(appName)}: its pages and its tools" aria-describedby="graph-says">
<line class="g-tick" x1="${pct(X.trunk)}" y1="${APP_H}" x2="${pct(X.trunk)}" y2="${lastPage}"/>
<svg x="0" y="0" width="${pct(X.appW)}" height="${APP_H}" data-node="app"><rect class="g-app" x="0" y="0" width="100%" height="${APP_H}" rx="8"/><text class="g-app-name" x="10" y="${APP_H / 2}" dy=".35em">${esc(appName)}</text></svg>
${pages.join("\n")}
${tools.join("\n")}
</svg>`;
}
