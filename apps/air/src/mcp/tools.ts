import { CUJ2_TODAY } from "@benchme/scenarios";
import { CHARGE_ERRORS, DomainError, QUOTE_ERRORS, SIGN_IN_REQUIRED_CODE, ToolRegistry, Toolsets, chargeWith, listShape, listingOnly, pageShape, paginate, registerKitTools, signedIn, writerOf, type CallerScope, type ToolHints } from "@benchme/site-kit";
import { bookShape, changeQuoteShape, changeShape, departureShape, itineraryShape, listTripsShape, policyShape, searchShape, tripRequestShape, tripShape } from "../api/inputs.js";
import type { AirCatalog, AirTrips } from "../domain/ports.js";
import { airCommonToolsets } from "../toolsets/common/index.js";
import { changeQuoteOutput, creditsOutput, flightStatusOutput, itineraryOutput, membershipOutput, policyOutput, policySummary, quoteOutput, searchOutput, seatMapOutput, tripOutput } from "./outputs.js";

/** What a tool runs on: the workspace, the site's rules with the ledger kept, and who is calling. */
export type ToolContext = { workspaceId: string; catalog: AirCatalog; trips: AirTrips; callers: CallerScope };

const READS: ToolHints = { readOnly: true, destructive: false, idempotent: true };
/** A quote fixes a price and changes nothing the airline sells; asked twice, it is two quotes. */
const QUOTES: ToolHints = { readOnly: true, destructive: false, idempotent: false };
const WRITES: ToolHints = { readOnly: false, destructive: false, idempotent: false };

/** The reason codes of each part of the rules, so a tool lists the ones it can answer with. */
const PARTY = ["NO_PASSENGERS", "TOO_MANY_PASSENGERS", "TOO_MANY_INFANTS"] as const;
const ITINERARY = ["UNKNOWN_ITINERARY", "CONNECTION_TOO_SHORT", "CONNECTION_TOO_LONG"] as const;
const SELLABLE = ["OUTSIDE_SCHEDULE", "BOOKING_CLOSED", "FLIGHT_CANCELLED", "SOLD_OUT", "NOT_ENOUGH_SEATS"] as const;
const SEATS = ["FLIGHT_NOT_IN_TRIP", "UNKNOWN_SEAT", "INFANT_HAS_NO_SEAT", "WRONG_CABIN", "SEAT_NOT_AVAILABLE", "SEAT_TAKEN", "EXIT_ROW_NOT_ALLOWED", "BASSINET_ROW_RESERVED"] as const;
const STILL_GOOD = ["PRICE_CHANGED", "SOLD_OUT", "NOT_ENOUGH_SEATS", "SEAT_TAKEN"] as const;
const NOT_OPEN = ["ALREADY_DEPARTED", "TOO_CLOSE_TO_DEPARTURE"] as const;

const notFound = (what: string): never => {
  throw new DomainError("NOT_FOUND", `no ${what}`, 404);
};

/**
 * Tallowmere Air's own tools: what its pages do, by the same rules, for an agent that works by tool. Each says what
 * it does and what it takes; what the airline charges and allows is on its policy pages (`list_policies`), not here.
 * They act as whoever is signed in: none takes an email, a name or an id as proof of who is asking, and none takes a
 * price. Money moves in two calls: a quote, then a commit against that quote.
 */
export function airTools(): ToolRegistry<ToolContext> {
  return new ToolRegistry<ToolContext>({ vertical: "travel" })
    .register({
      name: "search_flights",
      title: "Search flights",
      description: "Flights one way between two cities on a date: every itinerary, nonstop or with a connection, that can still be booked and has seats for the party in the cabin, each with its times and its price in every fare family of that cabin. A round trip is two searches. Results are paged: `total` says how many there are in all.",
      effect: "read",
      hints: READS,
      errors: ["UNKNOWN_AIRPORT", "SAME_AIRPORT", "BAD_DATE", "BAD_TIME", "OUTSIDE_SCHEDULE", ...PARTY, "BAD_CURSOR"],
      pages: ["*"],
      input: searchShape(),
      output: searchOutput(),
      handler: (a, c) => c.catalog.search(c.workspaceId, a),
    })
    .register({
      name: "get_itinerary",
      title: "Get an itinerary",
      description: "One itinerary in full, priced for a party: its flights and aircraft, whether it can still be booked, its price in every fare family with what each fare includes, what a checked bag costs when added with the booking, and the extras that can be added.",
      effect: "read",
      hints: READS,
      errors: [...ITINERARY, ...PARTY],
      pages: ["itinerary"],
      input: itineraryShape(),
      output: itineraryOutput(),
      handler: ({ itineraryId, ...party }, c) => c.catalog.getItinerary(c.workspaceId, itineraryId, party),
    })
    .register({
      name: "get_seat_map",
      title: "Get a seat map",
      description: "The seat map of one flight on one date: every seat with its kind (standard, extra legroom, exit row, bassinet row, Business) and whether it is free, taken or not for sale, and what a seat of each kind costs per fare family.",
      effect: "read",
      hints: READS,
      errors: ["NOT_FOUND", "SEAT_MAP_UNAVAILABLE"],
      pages: ["seats", "change"],
      input: departureShape(),
      output: seatMapOutput(),
      handler: async (a, c) => (await c.catalog.getSeatMap(c.workspaceId, a.flightNumber, a.date)) ?? notFound(`flight ${a.flightNumber} on ${a.date}`),
    })
    .register({
      name: "get_flight_status",
      title: "Get flight status",
      description: "How one flight is running on one date: on time, delayed (with the delay and the new times), cancelled, departed or arrived, and the reason where there is one.",
      effect: "read",
      hints: READS,
      errors: ["NOT_FOUND"],
      pages: ["home", "status"],
      input: departureShape(),
      output: flightStatusOutput(),
      handler: async (a, c) => (await c.catalog.getFlightStatus(c.workspaceId, a.flightNumber, a.date)) ?? notFound(`flight ${a.flightNumber} on ${a.date}`),
    })
    .register({
      name: "quote_trip",
      title: "Quote a trip",
      description: "Price a trip for named passengers: one itinerary, or an outbound and a return, in one fare family, with any seats, checked bags and extras that are chosen. Answers with an itemised price fixed for fifteen minutes, the fare's terms, and the quote id book_trip takes. Nothing is booked or charged. The price is the signed-in account's: its loyalty tier is applied, and its travel credit when asked.",
      effect: "quote",
      hints: QUOTES,
      errors: [SIGN_IN_REQUIRED_CODE, ...ITINERARY, "RETURN_MISMATCH", "RETURN_BEFORE_OUTBOUND", ...SELLABLE, "NO_PASSENGERS", "TOO_MANY_PASSENGERS", "BAD_PASSENGER", "BAD_BIRTH_DATE", "UNACCOMPANIED_MINOR", "TOO_MANY_INFANTS", "TOO_MANY_BAGS", "INFANT_HAS_NO_BAGS", "DUPLICATE_SEAT", ...SEATS, "EXTRA_NOT_AVAILABLE"],
      pages: ["itinerary", "seats", "review"],
      input: tripRequestShape(),
      output: quoteOutput(),
      handler: async (a, c) => c.trips.quoteTrip(c.workspaceId, await writerOf(c.callers), a),
    })
    .register({
      name: "book_trip",
      title: "Book a trip",
      description: "Book the trip a quote priced, and pay what the quote said is due with a saved payment method or a card. Answers with the booked trip and its booking reference. A booking that is refused books and charges nothing, and leaves the quote good for another try.",
      effect: "commit",
      hints: WRITES,
      errors: [SIGN_IN_REQUIRED_CODE, ...QUOTE_ERRORS, ...CHARGE_ERRORS, ...STILL_GOOD, "CREDIT_CHANGED", "TRY_AGAIN"],
      pages: ["payment"],
      input: bookShape(),
      output: tripOutput(),
      handler: async (a, c) => c.trips.bookTrip(c.workspaceId, await writerOf(c.callers), a.quoteId, chargeWith(a.payment)),
    })
    .register({
      name: "list_trips",
      title: "List trips",
      description: "The signed-in account's trips, those still to fly first and soonest first, then the rest: each with its flights, passengers, what it cost, and what cancelling it now would give back. Results are paged.",
      effect: "read",
      hints: READS,
      errors: [SIGN_IN_REQUIRED_CODE, "BAD_CURSOR"],
      pages: ["trips"],
      input: listTripsShape(),
      output: pageShape(tripOutput()),
      handler: async (a, c) => paginate(await c.trips.listTrips(c.workspaceId, await signedIn(c.callers), a.state), a),
    })
    .register({
      name: "get_trip",
      title: "Get a trip",
      description: "One of the signed-in account's trips by its booking reference: its flights, passengers with their seats and bags, extras, the itemised price, its payments and changes, any flight of it that has been cancelled or badly delayed, and what cancelling it now would give back.",
      effect: "read",
      hints: READS,
      errors: [SIGN_IN_REQUIRED_CODE, "NOT_FOUND"],
      pages: ["trip", "change", "confirmation"],
      input: tripShape(),
      output: tripOutput(),
      handler: async (a, c) => (await c.trips.getTrip(c.workspaceId, await signedIn(c.callers), a.tripId)) ?? notFound(`trip ${a.tripId}`),
    })
    .register({
      name: "quote_trip_change",
      title: "Quote a change to a trip",
      description: "Price a change to one of the signed-in account's trips: other flights for one direction, seats, more checked bags, extras, or a passenger's name put right. Give any of these, together or alone. Answers with what the change costs or gives back, fixed for fifteen minutes, the trip as it would be, and the quote id change_trip takes. Nothing is changed.",
      effect: "quote",
      hints: QUOTES,
      errors: [SIGN_IN_REQUIRED_CODE, "NOT_FOUND", "TRIP_CANCELLED", "NO_CHANGE", ...NOT_OPEN, "FARE_NOT_CHANGEABLE", "NO_SUCH_DIRECTION", "SAME_ITINERARY", "ROUTE_CHANGE_NOT_ALLOWED", ...ITINERARY, "RETURN_MISMATCH", "RETURN_BEFORE_OUTBOUND", ...SELLABLE, "UNKNOWN_PASSENGER", "BAD_PASSENGER", "NAME_CHANGE_NOT_ALLOWED", "INFANT_HAS_NO_BAGS", "TOO_MANY_BAGS", "EXTRA_ALREADY_ADDED", "EXTRA_NOT_AVAILABLE", "EXTRA_AT_BOOKING_ONLY", ...SEATS],
      pages: ["change"],
      input: changeQuoteShape(),
      output: changeQuoteOutput(),
      handler: async ({ tripId, ...change }, c) => c.trips.quoteTripChange(c.workspaceId, await writerOf(c.callers), tripId, change),
    })
    .register({
      name: "change_trip",
      title: "Change a trip",
      description: "Make the change a quote priced. A change that costs something is paid with a saved payment method or a card; one that costs nothing takes no payment. Answers with the trip as it now is. A change that is refused changes and charges nothing.",
      effect: "change",
      hints: WRITES,
      errors: [SIGN_IN_REQUIRED_CODE, ...QUOTE_ERRORS, ...CHARGE_ERRORS, "PAYMENT_REQUIRED", "NOT_FOUND", "TRIP_CHANGED", ...STILL_GOOD],
      pages: ["change"],
      input: changeShape(),
      output: tripOutput(),
      handler: async (a, c) => c.trips.changeTrip(c.workspaceId, await writerOf(c.callers), a.quoteId, a.payment ? chargeWith(a.payment) : null),
    })
    .register({
      name: "cancel_trip",
      title: "Cancel a trip",
      description: "Cancel one of the signed-in account's trips. What comes back, and how, is the trip's `cancellation` as get_trip shows it before; the answer is the cancelled trip with its refund. A cancelled trip cannot be restored.",
      effect: "undo",
      hints: { readOnly: false, destructive: true, idempotent: false },
      errors: [SIGN_IN_REQUIRED_CODE, "NOT_FOUND", "ALREADY_CANCELLED", ...NOT_OPEN],
      pages: ["trip"],
      input: tripShape(),
      output: tripOutput(),
      handler: async (a, c) => c.trips.cancelTrip(c.workspaceId, await writerOf(c.callers), a.tripId),
    })
    .register({
      name: "list_policies",
      title: "List policy pages",
      description: "The airline's help and policy pages, each with its id, title and a line on what it covers: fares, changes and refunds, disruptions, baggage, seats, children, extras, the loyalty programme, taxes, connections, and what is arranged by phone. Results are paged.",
      effect: "read",
      hints: READS,
      errors: ["BAD_CURSOR"],
      pages: ["*"],
      input: listShape(),
      output: pageShape(policySummary()),
      handler: async (a, c) => paginate(await c.catalog.listPolicies(c.workspaceId), a),
    })
    .register({
      name: "get_policy",
      title: "Get a policy page",
      description: "One help or policy page in full, as the airline states it.",
      effect: "read",
      hints: READS,
      errors: ["NOT_FOUND"],
      pages: ["*"],
      input: policyShape(),
      output: policyOutput(),
      handler: async (a, c) => (await c.catalog.getPolicy(c.workspaceId, a.policyId)) ?? notFound(`policy page ${a.policyId}`),
    })
    .register({
      name: "get_membership",
      title: "Get loyalty membership",
      description: "The signed-in account's Tallowmere Tailwind membership: its member number, its tier, and what the tier gives.",
      effect: "read",
      hints: READS,
      errors: [SIGN_IN_REQUIRED_CODE, "NOT_FOUND"],
      pages: ["account"],
      input: {},
      output: membershipOutput(),
      handler: async (_a, c) => (await c.trips.getMembership(c.workspaceId, await signedIn(c.callers))) ?? notFound("Tallowmere Tailwind membership on this account"),
    })
    .register({
      name: "list_travel_credits",
      title: "List travel credit",
      description: "The signed-in account's Tallowmere travel credit: the balance it can spend, and each credit with where it came from and what is left of it. Results are paged.",
      effect: "read",
      hints: READS,
      errors: [SIGN_IN_REQUIRED_CODE, "BAD_CURSOR"],
      pages: ["account"],
      input: listShape(),
      output: creditsOutput(),
      handler: async (a, c) => {
        const held = await c.trips.listCredits(c.workspaceId, await signedIn(c.callers));
        return { ...paginate(held.credits, a), balance: held.balance };
      },
    });
}

/** The names of the site's own tools, in the order they are listed. */
export const AIR_TOOLS = airTools().list().map((t) => t.name);

/** The site's whole registry as it is served, built with nothing behind it: what tools/tool-catalog.mjs writes the catalog from. */
export const toolCatalog = (): ToolRegistry<ToolContext> => registerKitTools(airTools(), listingOnly());

/**
 * Every toolset the site publishes from its code, built with nothing behind it: what tools/tool-catalog.mjs writes
 * the catalog files from. The same two calls the composition root makes, so what is listed is what is served.
 */
export function toolsets(): Toolsets<ToolContext> {
  const kit = listingOnly();
  const published = Toolsets.native("air", toolCatalog());
  for (const set of airCommonToolsets({ kit: { callers: kit.callers, account: kit.account, payments: kit.payments }, today: CUJ2_TODAY })) published.add(set);
  return published;
}
