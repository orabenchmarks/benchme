import { ToolRegistry, Toolsets, listingOnly, registerKitTools, type CallerScope } from "@benchme/site-kit";
import type { BoxOffice } from "../services/box-office.js";
import type { Catalog } from "../services/catalog.js";
import { ticketsCommonToolsets } from "../toolsets/common/index.js";
import { registerBrowseTools } from "./browse-tools.js";
import { registerOrderTools } from "./order-tools.js";

/** What a tool's handler works with: the workspace, the site's rules (ledgered), and who is asking. */
export type ToolContext = { workspaceId: string; catalog: Catalog; boxOffice: BoxOffice; callers: CallerScope };

/**
 * The kinds of page Orrowen has, as its tools' `pages` name them: what a page of each kind registers through WebMCP.
 * The pages themselves are phase B's; the kinds are fixed here so the catalog does not move when they land.
 */
export const PAGE_KINDS = ["home", "listing", "event", "venue", "seats", "review", "payment", "order", "account", "help"] as const;
export type PageKind = (typeof PAGE_KINDS)[number];

/** Orrowen's own tools (the `native` toolset): browsing first, then the box office. The kit's account and payment tools are added to these. */
export const ticketsTools = (): ToolRegistry<ToolContext> => registerOrderTools(registerBrowseTools(new ToolRegistry<ToolContext>({ vertical: "entertainment" })));

/** The site's whole registry as it is served, built with nothing behind it: what tools/tool-catalog.mjs writes compose/specs/tools/tickets.json from. */
export const toolCatalog = (): ToolRegistry<ToolContext> => registerKitTools(ticketsTools(), listingOnly());

/**
 * Every toolset the site publishes from its code, built with nothing behind it: what tools/tool-catalog.mjs writes
 * the catalog files from. The same call the composition root makes, so what is listed is what is served.
 */
export function toolsets(): Toolsets<ToolContext> {
  const kit = listingOnly();
  const published = Toolsets.native("tickets", toolCatalog());
  for (const set of ticketsCommonToolsets({ kit: { callers: kit.callers, account: kit.account, payments: kit.payments } })) published.add(set);
  return published;
}
