import { perPageIdOf, perPageToolset, type Toolset } from "@benchme/site-kit";
import { on, type ToolContext } from "../../mcp/context.js";

/** The toolset's id: `common@1`'s definitions, placed page by page. */
export const TABLES_COMMON_PER_PAGE_TOOLSET = perPageIdOf("common@1");

/**
 * Where each tool of `common@1` is registered in the per-page set: by the pages a person does that thing on, which
 * is where the site's own tools for the same things are (../../mcp/tools.ts and ../../mcp/booking-tools.ts; a test
 * holds the two placements together). A restaurant's page reads the restaurant and its day and holds a table; the
 * held table's review step and the payment step reserve it; a reservation's own pages read it, price a change, change
 * and cancel it; the account's pages, where a diner's places in line are, give one up.
 *
 * A tool not named here stays on every page: the search, the diner's reservations, and the account's own (who is
 * signed in, their saved payment methods).
 */
export const TABLES_COMMON_PLACEMENT: Readonly<Record<string, readonly string[]>> = {
  get_restaurant: on("restaurant"),
  get_reservation: on("reservation", "review"),
  begin_table_reservation: on("restaurant", "review", "reservation"),
  reserve_table: on("review", "payment"),
  update_reservation: on("reservation", "review"),
  cancel_reservation: on("reservation"),
  remove_waitlist_entry: on("account"),
};

/** Thistlecombe Tables' `common-per-page@1` toolset: `common@1` placed as above (site-kit's `perPageToolset`). */
export function tablesCommonPerPageToolset(common: Toolset<ToolContext>): Toolset<ToolContext> {
  return perPageToolset(common, {
    site: "tables",
    placement: TABLES_COMMON_PLACEMENT,
    summary:
      "The definitions of common@1, each registered only by the pages a person does that thing on, as the site's own tools are placed: a restaurant's page reads it and holds a table, the held table's review and payment steps reserve it, a reservation's own page changes and cancels it. The search, the list of reservations and the account's tools stay on every page.",
  });
}
