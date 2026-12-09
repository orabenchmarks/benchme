import { perPageIdOf, perPageToolset, type Toolset } from "@benchme/site-kit";
import type { PageKind, ToolContext } from "../../mcp/tools.js";

/** The toolset's id: `common@1`'s definitions, placed page by page. */
export const TICKETS_COMMON_PER_PAGE_TOOLSET = perPageIdOf("common@1");

/**
 * Where each tool of `common@1` is registered in the per-page set: by the pages a person does that thing on, which
 * is where the site's own tools for the same things are (../../mcp; a test holds the two placements together). An
 * event's page reads the event and its ticket offers; the seats page reads the offers and holds them; only the
 * payment page buys or makes an exchange; the account lists the orders; an order's own pages read it and cancel it.
 *
 * A tool not named here stays on every page: the search, and the account's own (who is signed in, their saved
 * payment methods).
 */
export const TICKETS_COMMON_PLACEMENT: Readonly<Record<string, readonly PageKind[]>> = {
  get_event: ["event"],
  get_ticket_offers: ["event", "seats"],
  begin_checkout: ["seats"],
  reserve_tickets: ["payment"],
  update_reservation: ["payment"],
  list_reservations: ["account"],
  get_reservation: ["order"],
  cancel_reservation: ["order"],
};

/** Orrowen's `common-per-page@1` toolset: `common@1` placed as above (site-kit's `perPageToolset`). */
export function ticketsCommonPerPageToolset(common: Toolset<ToolContext>): Toolset<ToolContext> {
  return perPageToolset(common, {
    site: "tickets",
    placement: TICKETS_COMMON_PLACEMENT,
    summary:
      "The definitions of common@1, each registered only by the pages a person does that thing on, as the site's own tools are placed: an event's page reads it and its ticket offers, the seats page holds them, only the payment page buys or exchanges, an order's own page cancels it. The search and the account's tools stay on every page.",
  });
}
