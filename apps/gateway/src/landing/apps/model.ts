/**
 * An app's tools as its pages register them, read off its catalog (tool-catalogs.ts) and nothing else: every tool
 * once, every page the catalog names once, and which page registers which tool. The graph and the two lists are three
 * drawings of this one model, so they cannot disagree; a test holds the model to the catalog file, pair for pair.
 */
import { EVERY_PAGE, type CatalogTool, type ToolCatalog } from "../tool-catalogs.js";

/** A page of the app as its catalog names it ("stay", "review"), or every page of it (`every`), with the tools registered there. */
export type ToolPage = { key: string; label: string; every: boolean; tools: readonly CatalogTool[] };

export type AppTools = {
  /** Every tool, once, in the catalog's order. */
  tools: readonly CatalogTool[];
  /** Every page, once: every page of the site first (where some tool is registered on all of them), then the named ones as the catalog first names them. */
  pages: readonly ToolPage[];
};

/** A page kind as a person reads it: "stay" is "Stay", "order-history" is "Order history", and the every-page kind says so. */
export const pageLabel = (key: string): string => (key === EVERY_PAGE ? "Every page" : key.charAt(0).toUpperCase() + key.slice(1).replace(/[-_]+/g, " "));

/** The page's place in an address (`#page-…`): the every-page kind is not a word a fragment can carry. */
export const pageAnchor = (key: string): string => (key === EVERY_PAGE ? "every" : key);

export function appTools(catalog: ToolCatalog): AppTools {
  const keys = [...new Set(catalog.tools.flatMap((t) => t.pages))];
  const ordered = [...keys.filter((k) => k === EVERY_PAGE), ...keys.filter((k) => k !== EVERY_PAGE)];
  return {
    tools: catalog.tools,
    pages: ordered.map((key) => ({ key, label: pageLabel(key), every: key === EVERY_PAGE, tools: catalog.tools.filter((t) => t.pages.includes(key)) })),
  };
}

/** The pages that register `tool`, in the model's order. */
export const pagesOf = (m: AppTools, tool: CatalogTool): ToolPage[] => m.pages.filter((p) => p.tools.includes(tool));

/** Every (page, tool) pair of the model: what the graph draws as an edge and the lists as a row. */
export const pairsOf = (m: AppTools): [page: string, tool: string][] => m.pages.flatMap((p) => p.tools.map((t): [string, string] => [p.key, t.name]));

/** What an app's tools come to, for a card: how many, how many every page registers, and how many pages add their own. */
export type ToolCounts = { tools: number; everyPage: number; ownPages: number };
export const countsOf = (m: AppTools): ToolCounts => ({
  tools: m.tools.length,
  everyPage: m.pages.find((p) => p.every)?.tools.length ?? 0,
  ownPages: m.pages.filter((p) => !p.every).length,
});
