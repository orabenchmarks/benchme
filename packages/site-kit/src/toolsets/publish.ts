import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { ToolRegistry } from "../tool-registry.js";
import { addOverlayToolsets } from "./overlay-files.js";
import { registerToolsetRoutes } from "./routes.js";
import type { Toolset } from "./toolset.js";
import { Toolsets } from "./toolsets.js";

/**
 * What a site's configuration takes for its toolsets: the directory of the toolsets a deployment keeps as files
 * (`<dir>/<name>@<version>/<site>.json`, see ./overlay.ts). Unset: the site publishes the toolsets its code has.
 */
export const toolsetsConfigShape = () => ({ BENCHME_TOOLSETS_DIR: z.string().min(1).optional() });

export type PublishToolsetsInput<C> = {
  /** The site's app name. */
  site: string;
  /** The site's own tools, as it has always served them: its default toolset, `native@1`. */
  native: ToolRegistry<C>;
  /** The toolsets the site's code adds to its own. */
  more?: readonly Toolset<C>[];
  /** The deployment's directory of toolsets kept as files, when it has one. */
  dir?: string | undefined;
};

/**
 * A site's toolsets, as it serves them: its own tools (`native@1`, the default), the sets its code adds, then the
 * ones its deployment keeps as files; and the site's answer to which it publishes. One call in a site's composition
 * root: what it returns is what the site hands its MCP server and its pages.
 */
export function publishToolsets<C>(app: FastifyInstance, input: PublishToolsetsInput<C>): Toolsets<C> {
  const toolsets = Toolsets.native(input.site, input.native);
  for (const set of input.more ?? []) toolsets.add(set);
  if (input.dir) addOverlayToolsets(toolsets, input.dir);
  registerToolsetRoutes(app, toolsets);
  return toolsets;
}
