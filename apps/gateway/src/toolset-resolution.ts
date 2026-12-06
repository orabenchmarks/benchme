import { EVERY_SITE, ToolsetSelection, compareToolsetVersions, parseToolsetRef, toolsetId } from "@benchme/core";
import type { SiteToolsets } from "./toolset-directory.js";

/** Why a selection cannot be minted, in words for whoever asked. */
export class ToolsetUnavailable extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ToolsetUnavailable";
  }
}

const says = (published: ReadonlyMap<string, SiteToolsets>, sites: readonly string[]): string => sites.map((site) => `${site} publishes ${(published.get(site) as SiteToolsets).ids.join(", ")}`).join("; ");

/**
 * A selection as asked, made whole against what the sites of a workspace publish: every entry a toolset id that
 * every site it is for publishes now. An entry for every site is for the sites that publish toolsets and are not
 * named on their own; a name without a version becomes the highest version all of them publish.
 *
 * Throws ToolsetUnavailable when no site of the scenario publishes toolsets at all, when the selection names a site
 * that is not one of them, or when a site an entry is for does not publish the toolset. Nothing is ever resolved to
 * a site's default on the quiet: a workspace minted with `common@1` serves `common@1` everywhere it has tools to
 * choose between, or is not minted.
 */
export function resolveSelection(asked: ToolsetSelection, published: ReadonlyMap<string, SiteToolsets>, scenario: string): ToolsetSelection {
  if (published.size === 0) throw new ToolsetUnavailable(`scenario "${scenario}" has no site that publishes toolsets: its workspaces are served each site's own tools, and none can be chosen`);
  const named = asked.sites();
  const strangers = named.filter((site) => !published.has(site));
  if (strangers.length > 0) throw new ToolsetUnavailable(`${strangers.join(", ")}: not a site of scenario "${scenario}" that publishes toolsets (those are ${[...published.keys()].join(", ")})`);
  return asked.map((site, ref) => {
    const sites = site === EVERY_SITE ? [...published.keys()].filter((name) => !named.includes(name)) : [site];
    const { name, version } = parseToolsetRef(ref);
    if (version !== null) {
      const id = toolsetId(name, version);
      const without = sites.filter((s) => !(published.get(s) as SiteToolsets).ids.includes(id));
      if (without.length > 0) throw new ToolsetUnavailable(`toolset ${id} is not published by ${without.join(", ")} (${says(published, without)})`);
      return id;
    }
    // A name alone: the highest version every one of the sites publishes.
    const versions = sites.map((s) => new Set((published.get(s) as SiteToolsets).ids.filter((id) => id.startsWith(`${name}@`)).map((id) => id.slice(name.length + 1))));
    const shared = [...(versions[0] ?? [])].filter((v) => versions.every((set) => set.has(v))).sort(compareToolsetVersions);
    const highest = shared.at(-1);
    if (highest === undefined) throw new ToolsetUnavailable(`no version of toolset ${name} is published by ${sites.length === 1 ? sites[0] : `every one of ${sites.join(", ")}`} (${says(published, sites)})`);
    return toolsetId(name, highest);
  });
}

/** What each site that publishes toolsets serves a workspace minted with `selection` (null: none): its entry, else its default. */
export function servedToolsets(selection: ToolsetSelection | null, published: ReadonlyMap<string, SiteToolsets>): Record<string, string> {
  return Object.fromEntries([...published].map(([site, toolsets]) => [site, selection?.forSite(site) ?? toolsets.default]));
}
