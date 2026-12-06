import { isToolsetId } from "@benchme/core";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { OverlayError, overlaidToolset, toolsetOverlaySchema, type ToolsetOverlay } from "./overlay.js";
import type { Toolsets } from "./toolsets.js";

/**
 * The overlay files a deployment keeps for one site: `<dir>/<name>@<version>/<site>.json`, one folder per toolset
 * and in it one file per site that has the set. A directory that was named and is not there is a mistake, said so.
 */
function overlaysFor(dir: string, site: string): ToolsetOverlay[] {
  if (!existsSync(dir)) throw new OverlayError(`the toolsets directory ${dir} is not there`);
  const overlays: ToolsetOverlay[] = [];
  for (const folder of readdirSync(dir).sort()) {
    const path = join(dir, folder);
    if (!statSync(path).isDirectory()) continue;
    if (!isToolsetId(folder)) throw new OverlayError(`${path}: a folder of the toolsets directory is named as a toolset, <name>@<version>`);
    const file = join(path, `${site}.json`);
    if (!existsSync(file)) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(readFileSync(file, "utf8"));
    } catch (err) {
      throw new OverlayError(`${file}: not JSON (${(err as Error).message})`);
    }
    const read = toolsetOverlaySchema.safeParse(parsed);
    if (!read.success) throw new OverlayError(`${file}: ${read.error.issues.map((issue) => `${issue.path.join(".") || "the file"}: ${issue.message}`).join("; ")}`);
    if (read.data.toolset !== folder) throw new OverlayError(`${file}: it says it is ${read.data.toolset}, in the folder of ${folder}`);
    if (read.data.site !== site) throw new OverlayError(`${file}: it says it is for ${read.data.site}`);
    overlays.push(read.data);
  }
  return overlays;
}

/**
 * Adds to a site's toolsets the ones its deployment keeps as files (`overlaysFor`), each made from the toolset it
 * names, which may itself be a file's. Throws OverlayError, at start-up, for a file that cannot be read as one, an id
 * the site already publishes, or a file made from a toolset that is not there: a deployment never starts serving
 * half of what its files say.
 */
export function addOverlayToolsets<C>(toolsets: Toolsets<C>, dir: string): string[] {
  let waiting = overlaysFor(dir, toolsets.site);
  const added: string[] = [];
  while (waiting.length > 0) {
    const ready = waiting.filter((overlay) => toolsets.has(overlay.from));
    if (ready.length === 0) {
      throw new OverlayError(`${toolsets.site}: ${waiting.map((overlay) => `${overlay.toolset} is made from ${overlay.from}`).join("; ")}, which this site does not publish (it publishes ${toolsets.list().map((set) => set.id).join(", ")})`);
    }
    for (const overlay of ready) {
      if (toolsets.has(overlay.toolset)) throw new OverlayError(`${toolsets.site}: ${dir} holds a toolset ${overlay.toolset}, which the site already publishes: a definition that changes is a new version`);
      const from = toolsets.get(overlay.from);
      if (!from) continue;
      toolsets.add(overlaidToolset(from, overlay));
      added.push(overlay.toolset);
    }
    waiting = waiting.filter((overlay) => !ready.includes(overlay));
  }
  return added;
}
