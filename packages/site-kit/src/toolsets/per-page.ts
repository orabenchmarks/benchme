import { parseToolsetRef, toolsetId } from "@benchme/core";
import type { ToolRegistry } from "../tool-registry.js";
import { overlaidToolset, toolsetOverlaySchema } from "./overlay.js";
import type { Toolset } from "./toolset.js";

/**
 * A toolset placed page by page: every definition of another toolset as it is (the same names, words, arguments,
 * answers and refusals, over the same handlers), each registered only by the pages it is given here. Nothing but the
 * placement differs, so a run on one beside a run on the other compares placement and nothing else. Through a site's
 * MCP server, which has no pages, the two list the same tools.
 *
 * A site that publishes a set every page registers whole (`common@1`) publishes its per-page placement with this,
 * as `<name>-per-page@<version>`: one list of tools and pages, and no second copy of any definition.
 */
export interface PerPagePlacement {
  site: string;
  /** Where each tool is registered: the page kinds that have it. A tool not named stays on every page. */
  placement: Readonly<Record<string, readonly string[]>>;
  /** One or two sentences: which pages have what, in the site's own words. */
  summary: string;
  /** A few words; left out, the base's title with ", per page". */
  title?: string;
}

/** The id of a toolset's per-page placement: `common@1` gives `common-per-page@1`. */
export function perPageIdOf(id: string): string {
  const { name, version } = parseToolsetRef(id);
  if (version === null) throw new Error(`${id}: a toolset's per-page placement is of one version of it`);
  return toolsetId(`${name}-per-page`, version);
}

export function perPageToolset<C>(base: Toolset<C>, o: PerPagePlacement): Toolset<C> {
  return overlaidToolset(
    base,
    toolsetOverlaySchema.parse({
      toolset: perPageIdOf(base.id),
      site: o.site,
      from: base.id,
      title: o.title ?? `${base.title}, per page`,
      summary: o.summary,
      tools: Object.fromEntries(Object.entries(o.placement).map(([name, pages]) => [name, { pages: [...pages] }])),
    }),
  );
}

/**
 * Where a per-page set's placement is NOT the site's own: each tool of `placed` whose pages differ from the pages of
 * the site's own tool for the same thing (`ownName`: the placed tool's name to the site's own). Empty when the two
 * agree, which is what "placed as the site's own tools are" means. A site's tests hold its per-page set to it.
 */
export function placementDifferences<C>(placed: ToolRegistry<C>, own: ToolRegistry<C>, ownName: Readonly<Record<string, string>>): string[] {
  return placed.list().flatMap((tool) => {
    const twin = own.get(ownName[tool.name] ?? "");
    if (!twin) return [`${tool.name}: the site's own set has no ${ownName[tool.name] ?? "tool named for it"}`];
    const [mine, theirs] = [[...(tool.pages ?? ["*"])].sort().join(" "), [...(twin.pages ?? ["*"])].sort().join(" ")];
    return mine === theirs ? [] : [`${tool.name} is on ${mine}, ${twin.name} is on ${theirs}`];
  });
}
