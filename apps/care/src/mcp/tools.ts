import { ToolRegistry, listingOnly, registerKitTools } from "@benchme/site-kit";
import type { ToolContext } from "./context.js";
import { registerPatientTools } from "./tools-patients.js";
import { registerFindTools } from "./tools-find.js";
import { registerVisitTools } from "./tools-visits.js";

export type { ToolContext } from "./context.js";

/**
 * Calvenor Health's own tools (the `native` toolset): finding a clinician and a slot, estimating and booking a
 * visit, moving and cancelling it, prescriptions and refills, the children on an account. Administrative only: no
 * tool judges a symptom, a result or a medication.
 *
 * Built with nothing behind it: a handler reaches the site's services through its context (./context.ts), so this
 * one registry is what the MCP server serves, what the pages' WebMCP bridge registers by page kind, and what the
 * tool catalog lists.
 */
export function careTools(): ToolRegistry<ToolContext> {
  return registerPatientTools(registerVisitTools(registerFindTools(new ToolRegistry<ToolContext>({ vertical: "health" }))));
}

/** The site's whole registry as it is served, for `tools/tool-catalog.mjs`: its own tools and the kit's, with nothing behind them. */
export const toolCatalog = (): ToolRegistry<ToolContext> => registerKitTools(careTools(), listingOnly());
