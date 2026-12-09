import { ToolRegistry } from "@benchme/site-kit";
import type { ToolContext } from "../../mcp/tools.js";
import { registerBrowseTools } from "./browse-tools.js";
import { registerOrderTools, type OrderToolsDeps } from "./order-tools.js";

export type TicketsCommonDeps = OrderToolsDeps;

/**
 * Orrowen's `common` tools: the events-and-ticketing domain of the WebMCP common-tools catalog and its shared
 * reservation tools, in the catalog's names, over the same catalogue and box office the site's own tools and its
 * REST API run (a handler's context carries them, ledgered), so what they leave in the site's rows and ledger is
 * what those leave.
 *
 * How they differ from the site's own tools is the catalog's design:
 * - an event is one showing, so one search finds a film's showtimes, and with a quantity answers with offers;
 * - `reserve_tickets` takes an offer: finding and buying tickets is two calls. The site still sells in two steps
 *   underneath (a hold, then the order made of it);
 * - a purchase is paid with a saved payment method, the default unless one is named. No tool takes a card;
 * - no tool signs anybody in: a person does that on the site's sign-in page.
 *
 * Two tools are not this domain's, and are the catalog's own names for the same thing elsewhere: `begin_checkout`
 * holds an offer's places and fixes the party's exact price before anything is bought (the site prices a party only
 * by holding its places, and its journeys ask what something would cost), and `update_reservation` exchanges an
 * order. The site's help pages, its venues and the Reel Club are read on its pages: a page registers twelve tools at
 * most.
 */
export function ticketsCommonTools(d: TicketsCommonDeps): ToolRegistry<ToolContext> {
  return registerOrderTools(registerBrowseTools(new ToolRegistry<ToolContext>({ vertical: "entertainment" })), d);
}
