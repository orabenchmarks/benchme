import type { FastifyInstance } from "fastify";
import { TOOLSETS_PATH } from "../workspace-scope.js";
import type { Toolsets } from "./toolsets.js";

/**
 * The site's answer to "which toolsets do you publish?" (`GET /internal/toolsets`): each one's id, title, summary,
 * profile and number of tools, and which is the default. The gateway asks it on the site's own address before it
 * mints a workspace with a toolset, so a workspace is only ever minted with definitions the running site serves;
 * it is outside any workspace, and the gateway never proxies it.
 */
export function registerToolsetRoutes<C>(app: FastifyInstance, toolsets: Toolsets<C>): void {
  app.get(TOOLSETS_PATH, async () => toolsets.published());
}
