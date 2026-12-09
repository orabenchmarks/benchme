import { ToolRegistry } from "@benchme/site-kit";
import type { ToolContext } from "../../mcp/tools.js";
import type { AirCommonDeps } from "./booking.js";
import { registerFlightTools } from "./flights.js";
import { registerReservationTools } from "./reservations.js";

/**
 * Tallowmere Air's `common` tools: the flight tools of the WebMCP common-tools catalog's transportation domain and
 * its shared reservation tools, in the catalog's names, over the same two objects the airline's own tools, its REST
 * API and its pages run on (`catalog`, `trips`, each with the ledger kept), so what they leave in the airline's rows
 * and ledger is what those leave.
 *
 * How they differ from the airline's own tools is the catalog's design:
 * - one small set on every page, not a tool per control of each page;
 * - a search answers with bookable offers, one for each fare of each itinerary, and `reserve_flight` takes an offer:
 *   finding and booking a flight is two calls. The airline still prices in two steps underneath (a quote, then the
 *   booking made of it);
 * - travellers are named, never described: a reservation is for the account holder and the people the account
 *   already holds, whose dates of birth the airline has;
 * - a trip is paid with a saved payment method, the default unless one is named. No tool takes a card;
 * - no tool signs anybody in: a person does that on the site's sign-in page.
 *
 * Three tools are not the transportation domain's, and are named and shaped by the catalog's rules.
 * `get_flight_quote` and `get_reservation_quote` price a trip with its seats, bags and extras, and a change, before
 * anything is committed: the catalog has no tool that answers "what would it cost" exactly, and this airline's
 * journeys ask it. `update_reservation` is the catalog's own name for changing a reservation, which it has for
 * lodging and not for a flight.
 *
 * A seat map has no tool of its own: the free seats of a trip's flights are part of what a quote and a reservation
 * answer with when asked (`include`), on the pages a traveller chooses a seat on.
 */
export function airCommonTools(d: AirCommonDeps): ToolRegistry<ToolContext> {
  return registerReservationTools(registerFlightTools(new ToolRegistry<ToolContext>({ vertical: "travel" }), d), d);
}
