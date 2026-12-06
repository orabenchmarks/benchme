import { overlaidToolset, toolsetOverlaySchema, type Toolset } from "@benchme/site-kit";
import { PAGES } from "../../mcp/pages.js";
import type { ToolContext } from "../../mcp/tools.js";

/** The toolset's id: `common@1`'s definitions, placed page by page. */
export const STAYS_COMMON_PER_PAGE_TOOLSET = "common-per-page@1";

/**
 * Where each tool of `common@1` is registered in the per-page set: by the pages a person does that thing on, which
 * is where the site's own tools for the same things are (../../mcp/tools.ts; a test holds the two placements
 * together). A stay's page reads the place and prices an offer; the review step prices; only the payment page
 * reserves; the list of trips lists; a booking's own pages read it, price a change, change and cancel it.
 *
 * A tool not named here stays on every page: the search, and the account's own (who is signed in, their saved
 * payment methods).
 */
export const STAYS_COMMON_PLACEMENT: Readonly<Record<string, readonly string[]>> = {
  get_lodging: [PAGES.stay],
  get_lodging_quote: [PAGES.stay, PAGES.review],
  reserve_lodging: [PAGES.payment],
  list_reservations: [PAGES.bookings],
  get_reservation: [PAGES.confirmation, PAGES.booking],
  get_reservation_quote: [PAGES.booking],
  update_reservation: [PAGES.booking],
  cancel_reservation: [PAGES.booking],
};

/**
 * Larchmere Stays' `common-per-page@1` toolset: every definition of `common@1` as it is (the same names, words,
 * arguments, answers and refusals, over the same handlers), each registered only by the pages above. Nothing but the
 * placement differs, so a run on one beside a run on the other compares placement and nothing else. Through the
 * site's MCP server, which has no pages, the two list the same tools.
 */
export function stayCommonPerPageToolset(common: Toolset<ToolContext>): Toolset<ToolContext> {
  return overlaidToolset(
    common,
    toolsetOverlaySchema.parse({
      toolset: STAYS_COMMON_PER_PAGE_TOOLSET,
      site: "stays",
      from: common.id,
      title: "Common tools, per page",
      summary:
        "The definitions of common@1, each registered only by the pages a person does that thing on, as the site's own tools are placed: a stay's page reads the place and prices an offer, only the payment page reserves, a booking's own page changes and cancels it. The search and the account's tools stay on every page.",
      tools: Object.fromEntries(Object.entries(STAYS_COMMON_PLACEMENT).map(([name, pages]) => [name, { pages: [...pages] }])),
    }),
  );
}
