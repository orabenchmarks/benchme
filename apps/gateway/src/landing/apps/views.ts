/**
 * A scenario's apps as its page shows them: each by its name, one line on what it is, and its tools where there are
 * tools to show. An app's tools are shown when this deployment serves the app, a door that carries tools is open to
 * it here, and the repository holds its catalog file; otherwise the tools part is left out, and the card says why
 * where there is something true to say that names no closed door.
 */
import type { Door, DoorSet } from "@benchme/core";
import { CUJ2_SITE_VERTICAL, appInfo, isCuj2Site, sitesOf, type Scenario } from "@benchme/scenarios";
import type { AppRegistry } from "../../app-registry.js";
import { SITE_LINES } from "../sites.js";
import { blob } from "../source.js";
import type { IToolCatalogs, ToolsetOption } from "../tool-catalogs.js";
import { appTools, countsOf, type AppTools } from "./model.js";

/** The doors that carry tools: a site's own server of them, and the tools its pages register in a browser. */
export const TOOL_DOORS = ["mcp", "webmcp"] as const satisfies readonly Door[];
export type ToolDoor = (typeof TOOL_DOORS)[number];

/** An app's catalog file, as the repository names it: its own tools', or with a toolset that is not its own, that toolset's. */
export const catalogPath = (app: string, toolset?: Pick<ToolsetOption, "id" | "isDefault">): string => (toolset && !toolset.isDefault ? `compose/specs/toolsets/${toolset.id}/${app}.json` : `compose/specs/tools/${app}.json`);

export type AppView = {
  scenario: { key: string; title: string };
  key: string;
  name: string;
  /** The kind of business it is ("travel"), where the repository says. */
  kind: string | null;
  /** What it is, in a line. */
  line: string | null;
  /** Whether this deployment serves it. */
  served: boolean;
  /** The doors that carry its tools here: open on this deployment, and the app has them. */
  toolDoors: ToolDoor[];
  /** Its tools, where they are shown (see above), else null. */
  tools: AppTools | null;
  /** The toolset those tools are: the app's own unless another was asked for (`withToolset`). Null where no tools are shown. */
  toolset: ToolsetOption | null;
  /** Every toolset there is a catalog of for the app, its own first (docs/toolsets.md). Empty where no tools are shown. */
  toolsets: ToolsetOption[];
  /** Its catalog file in the repository, where its tools are shown. */
  catalogHref: string | null;
  /** Why its tools are not shown, where there is something to say; null where they are shown or nothing is to be said. */
  note: string | null;
  /** Its own view on this deployment. */
  page: string;
};

export type AppDeps = { apps: AppRegistry; doors: DoorSet; catalogs: IToolCatalogs };

export const NOTES = {
  missing: "Not on this deployment.",
  noTools: "It has no tools: an agent uses it through its pages.",
  noCatalog: "Its tools are not listed here.",
} as const;

/** What the Apps section says once where tools are not listed for want of a catalog: of some of its apps, or of all of them. */
export const NO_CATALOG_WHY = {
  some: "A site's tools are listed from its catalog file in the repository; where there is none, the site is shown without them.",
  all: "Their tools are not listed here: the repository holds no catalog file for them.",
} as const;

/** The apps a scenario is about, in its own order. */
export function scenarioApps(s: Scenario, d: AppDeps): AppView[] {
  return sitesOf(s).map((key) => {
    const info = appInfo(key);
    const served = d.apps.get(key) !== undefined;
    const has = TOOL_DOORS.filter((door) => (info.doors as readonly string[]).includes(door));
    const toolDoors = served ? has.filter((door) => d.doors.has(door)) : [];
    const catalog = toolDoors.length > 0 ? d.catalogs.catalogOf(key) : null;
    const toolsets = catalog ? d.catalogs.toolsetsOf(key) : [];
    const note = !served ? NOTES.missing : has.length === 0 ? NOTES.noTools : toolDoors.length > 0 && !catalog ? NOTES.noCatalog : null;
    return {
      scenario: { key: s.key, title: s.title },
      key,
      name: info.name,
      kind: catalog?.vertical ?? (isCuj2Site(key) ? CUJ2_SITE_VERTICAL[key] : null),
      line: SITE_LINES[key] ?? null,
      served,
      toolDoors,
      tools: catalog ? appTools(catalog) : null,
      toolset: toolsets.find((t) => t.isDefault) ?? null,
      toolsets,
      catalogHref: catalog ? blob(catalogPath(key)) : null,
      note,
      page: `/scenarios/${encodeURIComponent(s.key)}/apps/${encodeURIComponent(key)}`,
    };
  });
}

/**
 * The same app with another of its toolsets shown: that toolset's tools and its catalog file. Null when the app's
 * tools are not shown here at all, or there is no catalog of such a toolset for it: an address that names a toolset
 * the site does not have shows no other in its place.
 */
export function withToolset(a: AppView, catalogs: IToolCatalogs, id: string): AppView | null {
  const toolset = a.toolsets.find((t) => t.id === id);
  if (!a.tools || !toolset) return null;
  if (toolset.id === a.toolset?.id) return a;
  const catalog = catalogs.catalogOf(a.key, toolset.id);
  return catalog ? { ...a, tools: appTools(catalog), toolset, catalogHref: blob(catalogPath(a.key, toolset)) } : null;
}

/** How many tools a scenario's apps have between them, where any are shown; null where none is. */
export function toolTotal(apps: readonly AppView[]): number | null {
  const shown = apps.filter((a) => a.tools !== null);
  return shown.length === 0 ? null : shown.reduce((n, a) => n + countsOf(a.tools as AppTools).tools, 0);
}
