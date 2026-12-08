import { perPageIdOf, perPageToolset, type Toolset } from "@benchme/site-kit";
import { PAGES } from "../../mcp/pages.js";
import type { ToolContext } from "../../mcp/tools.js";

/** The toolset's id: `common@1`'s definitions, placed page by page. */
export const AIR_COMMON_PER_PAGE_TOOLSET = perPageIdOf("common@1");

/**
 * Where each tool of `common@1` is registered in the per-page set: by the pages a traveller does that thing on,
 * which is where the airline's own tools for the same things are (../../mcp/tools.ts; a test holds the two
 * placements together). The fare, seat and review steps of a booking price the trip; only the payment page books; the
 * home page and the status page say how a flight is running; the list of trips lists; a trip's own page reads and
 * cancels it; the pages that change a trip read it, price the change and make it.
 *
 * A tool not named here stays on every page: the search, and the account's own (who is signed in, their saved
 * payment methods).
 */
export const AIR_COMMON_PLACEMENT: Readonly<Record<string, readonly string[]>> = {
  get_flight_quote: [PAGES.itinerary, PAGES.seats, PAGES.review],
  reserve_flight: [PAGES.payment],
  get_flight_status: [PAGES.home, PAGES.status],
  list_reservations: [PAGES.trips],
  get_reservation: [PAGES.trip, PAGES.change, PAGES.confirmation],
  get_reservation_quote: [PAGES.change],
  update_reservation: [PAGES.change],
  cancel_reservation: [PAGES.trip],
};

/** Tallowmere Air's `common-per-page@1` toolset: `common@1` placed as above (site-kit's `perPageToolset`). */
export function airCommonPerPageToolset(common: Toolset<ToolContext>): Toolset<ToolContext> {
  return perPageToolset(common, {
    site: "air",
    placement: AIR_COMMON_PLACEMENT,
    summary:
      "The definitions of common@1, each registered only by the pages a traveller does that thing on, as the airline's own tools are placed: the fare, seat and review steps price a trip, only the payment page books it, a trip's own page cancels it, and the pages that change a trip price the change and make it. The search and the account's tools stay on every page.",
  });
}
