import { QUOTE_ACTION, about, read, unrecorded, write, type LedgerRule, type LedgerRules, type Subject } from "@benchme/site-kit";
import type { AirCatalog, AirTrips } from "./ports.js";

const upper = (s: string) => s.trim().toUpperCase();
/** A departure as the ledger names it: "TM204@2027-03-05". */
const departure = (flightNumber: string, date: string) => `${upper(flightNumber)}@${date}`;

/** A quote that also says what it is about: the itinerary priced, the trip a change is for. */
function quoteAbout<A extends unknown[], T>(entity: string, id: (args: A, result: T | undefined) => string | null | undefined, subject: Subject<A>): LedgerRule<A, T> {
  // The kit's `quote` (a read whose action is `quote`), with the subject a write would carry.
  return { kind: "read", entity, action: QUOTE_ACTION, id, subject };
}

/** What the ledger keeps of what the airline offers: a read of one itinerary, one seat map, one flight's status, one policy page. Searches and lists are not kept. */
export const CATALOG_LEDGER: LedgerRules<AirCatalog> = {
  listAirports: unrecorded,
  listAircraft: unrecorded,
  listRoutes: unrecorded,
  search: unrecorded,
  listPolicies: unrecorded,
  getItinerary: read("itinerary", ([id]) => upper(id)),
  getSeatMap: read("seat_map", ([flightNumber, date]) => departure(flightNumber, date)),
  getFlightStatus: read("flight", ([flightNumber, date]) => departure(flightNumber, date)),
  getPolicy: read("policy", ([id]) => id.trim().toLowerCase()),
  lowestFares: unrecorded,
  flightBoard: unrecorded,
};

/**
 * What the ledger keeps of trips. A quote is a read (`quote`), named by its own id and saying what it priced; a
 * booking is a `create` that says which quote it was for, so a refused one (a declined card, a fare that moved) is
 * still tied to its quote; a change and a cancellation are writes on the trip.
 */
export const TRIPS_LEDGER: LedgerRules<AirTrips> = {
  quoteTrip: quoteAbout("trip", (_args, q) => q?.quoteId, about("itinerary", ([, request]) => upper(request.outboundItineraryId))),
  bookTrip: write("trip", "create", (_args, trip) => trip?.id, about("quote", ([, quoteId]) => quoteId)),
  listTrips: unrecorded,
  getTrip: read("trip", ([, id]) => upper(id)),
  quoteTripChange: quoteAbout("trip_change", (_args, q) => q?.quoteId, about("trip", ([, tripId]) => upper(tripId))),
  changeTrip: write("trip", "change", (_args, trip) => trip?.id, about("quote", ([, quoteId]) => quoteId)),
  cancelTrip: write("trip", "cancel", ([, id]) => upper(id)),
  getMembership: read("membership", ([email]) => email),
  listCredits: unrecorded,
  // What a page shows on the way to a quote or a commit: nothing is held or changed, and the quote that follows is what is kept.
  previewTrip: unrecorded,
  peekQuote: unrecorded,
  previewChanges: unrecorded,
  peekChange: unrecorded,
};
