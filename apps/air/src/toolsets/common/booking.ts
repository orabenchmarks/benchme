import type { air } from "@benchme/scenarios";
import { DomainError, SIGN_IN_REQUIRED_CODE, writerOf, type Account, type CommonKitToolsDeps, type ToolHints } from "@benchme/site-kit";
import type { TripQuote } from "../../domain/ports.js";
import type { ToolContext } from "../../mcp/tools.js";
import { availableSeatsOf, type AvailableSeats } from "./map.js";
import { plainOffer, type FlightOffer } from "./offer-id.js";
import { assertParty, assertSameFare, passengerIdOf, travellersNamed, tripRequestOf } from "./travellers.js";

/** What the `common` tools run on beside a request's own context (the airline's rules, ledgered): the kit's account and payments, and the scenario's today. */
export type AirCommonDeps = { kit: CommonKitToolsDeps; today: string };

export const READS: ToolHints = { readOnly: true, destructive: false, idempotent: true };
export const QUOTES: ToolHints = { readOnly: true, destructive: false, idempotent: false };
export const WRITES: ToolHints = { readOnly: false, destructive: false, idempotent: false };
export const UNDOES: ToolHints = { readOnly: false, destructive: true, idempotent: false };

/** The reason codes of each part of the airline's rules (../../mcp/tools.ts names the same), and the ones an offer and its travellers are refused with here. */
export const PARTY_ERRORS = ["NO_PASSENGERS", "TOO_MANY_PASSENGERS", "TOO_MANY_INFANTS"] as const;
const ITINERARY_ERRORS = ["UNKNOWN_ITINERARY", "CONNECTION_TOO_SHORT", "CONNECTION_TOO_LONG"] as const;
const SELLABLE_ERRORS = ["OUTSIDE_SCHEDULE", "BOOKING_CLOSED", "FLIGHT_CANCELLED", "SOLD_OUT", "NOT_ENOUGH_SEATS"] as const;
const SEAT_ERRORS = ["FLIGHT_NOT_IN_TRIP", "UNKNOWN_SEAT", "INFANT_HAS_NO_SEAT", "WRONG_CABIN", "SEAT_NOT_AVAILABLE", "SEAT_TAKEN", "EXIT_ROW_NOT_ALLOWED", "BASSINET_ROW_RESERVED"] as const;
export const STILL_GOOD_ERRORS = ["PRICE_CHANGED", "SOLD_OUT", "NOT_ENOUGH_SEATS", "SEAT_TAKEN"] as const;
export const NOT_OPEN_ERRORS = ["ALREADY_DEPARTED", "TOO_CLOSE_TO_DEPARTURE"] as const;
export const OFFER_ERRORS = ["UNKNOWN_OFFER", "OFFER_ALREADY_QUOTED"] as const;
const unique = (codes: readonly string[]): string[] => [...new Set(codes)];

/** Every reason an offer cannot be priced for the travellers named. */
export const OFFER_QUOTE_ERRORS = unique([
  SIGN_IN_REQUIRED_CODE, ...OFFER_ERRORS, "RETURN_OFFER_MISMATCH", "UNKNOWN_TRAVELLER", "PASSENGERS_MISMATCH", "NOT_FOUND", ...ITINERARY_ERRORS, "RETURN_MISMATCH", "RETURN_BEFORE_OUTBOUND",
  ...SELLABLE_ERRORS, ...PARTY_ERRORS, "BAD_PASSENGER", "BAD_BIRTH_DATE", "UNACCOMPANIED_MINOR",
]);
/** And every reason what they chose with it (seats, bags, extras) cannot be had. */
export const CHOICE_ERRORS = ["UNKNOWN_PASSENGER", "TOO_MANY_BAGS", "INFANT_HAS_NO_BAGS", "DUPLICATE_SEAT", ...SEAT_ERRORS, "EXTRA_NOT_AVAILABLE"] as const;

/** Every reason a change to a trip cannot be priced as asked. */
export const CHANGE_QUOTE_ERRORS = unique([
  SIGN_IN_REQUIRED_CODE, "NOT_FOUND", ...OFFER_ERRORS, "TRIP_CANCELLED", "NO_CHANGE", ...NOT_OPEN_ERRORS, "FARE_NOT_CHANGEABLE", "NO_SUCH_DIRECTION", "SAME_ITINERARY", "ROUTE_CHANGE_NOT_ALLOWED", ...ITINERARY_ERRORS,
  "RETURN_MISMATCH", "RETURN_BEFORE_OUTBOUND", ...SELLABLE_ERRORS, "UNKNOWN_PASSENGER", "INFANT_HAS_NO_BAGS", "TOO_MANY_BAGS", "EXTRA_ALREADY_ADDED", "EXTRA_NOT_AVAILABLE", "EXTRA_AT_BOOKING_ONLY", ...SEAT_ERRORS,
]);
export const also = (codes: readonly string[], ...more: readonly string[]): string[] => unique([...codes, ...more]);

const ALREADY_QUOTED = "That offer is already a quote, with its travellers, seats, bags and extras fixed. Reserve it as it is, or quote the offer it was made from again.";

type TripArgs = Parameters<typeof tripRequestOf>[3] & { flightOfferId: string; returnFlightOfferId?: string | undefined; passengerNames?: readonly string[] | undefined };

/** Whether a call asks for anything a quoted offer already fixed. */
export const fixesMore = (a: TripArgs): boolean => a.returnFlightOfferId !== undefined || a.passengerNames !== undefined || Boolean(a.seats?.length || a.checkedBags?.length || a.extraIds?.length) || a.useTravelCredit !== undefined;

async function accountOf(d: AirCommonDeps, ws: string, email: string): Promise<Account> {
  const account = await d.kit.account.getAccount(ws, email);
  if (!account) throw new DomainError("NOT_FOUND", "this account has no profile on this site", 404);
  return account;
}

/**
 * Prices an offer as the airline quotes a trip: the travellers found on the account by name, the trip its rules
 * take, and the quote they answer with, held to the party the offer was searched for. The quote is the airline's own
 * (`quoteTrip`), kept and recorded as the one its own tools and its review page make.
 *
 * Nobody signed in has no travellers to name: the request goes to the rules as it is, which is where a quote by
 * nobody is refused and recorded.
 */
export async function quoteOffer(c: ToolContext, d: AirCommonDeps, a: TripArgs): Promise<TripQuote> {
  const offer = plainOffer(a.flightOfferId, ALREADY_QUOTED);
  const back: FlightOffer | null = a.returnFlightOfferId !== undefined ? plainOffer(a.returnFlightOfferId, "The flights back are an offer from search_flights, not a quote.") : null;
  if (back) assertSameFare(offer, back);
  const email = await writerOf(c.callers);
  const travellers = email === "" ? [] : travellersNamed(await accountOf(d, c.workspaceId, email), a.passengerNames);
  const quote = await c.trips.quoteTrip(c.workspaceId, email, tripRequestOf(offer, back, travellers, a));
  assertParty(offer, quote.passengers);
  return quote;
}

/** The free seats of every flight of a trip, in its cabin, with what each kind costs on its fare: the airline's seat maps, read as its seat pages read them. */
export async function freeSeats(c: ToolContext, trip: Pick<air.Trip, "itineraries" | "cabin" | "fareFamily">): Promise<AvailableSeats[]> {
  const found: AvailableSeats[] = [];
  for (const segment of trip.itineraries.flatMap((it) => it.segments)) {
    const map = await c.catalog.getSeatMap(c.workspaceId, segment.flightNumber, segment.date);
    if (map) found.push(availableSeatsOf(map, trip.cabin, trip.fareFamily));
  }
  return found;
}

type ChangeArgs = {
  reservationId: string;
  flightOfferId?: string | undefined;
  direction: air.Direction;
  seats?: readonly { passengerName: string; flightNumber: string; seatNumber: string }[] | undefined;
  addCheckedBags?: readonly { passengerName: string; numBags: number }[] | undefined;
  extraIds?: readonly air.ExtraId[] | undefined;
};

/**
 * A change in the words the airline's rules take it in. Passengers are named here and numbered there ("p1"), so a
 * change that names one reads the trip first, as its owner; a change of flights names an offer, of which only the
 * flights are used.
 */
export async function changeOf(c: ToolContext, a: ChangeArgs): Promise<air.TripChangeRequest> {
  const email = await writerOf(c.callers);
  const names = a.seats?.length || a.addCheckedBags?.length;
  const trip = names && email !== "" ? await c.trips.getTrip(c.workspaceId, email, a.reservationId) : null;
  const id = (name: string) => passengerIdOf(trip, name);
  return {
    ...(a.flightOfferId !== undefined ? { rebook: { direction: a.direction, itineraryId: plainOffer(a.flightOfferId, "The flights to move to are an offer from search_flights, not a quote.").itineraryId } } : {}),
    ...(a.seats?.length ? { seats: a.seats.map((s) => ({ passengerId: id(s.passengerName), flightNumber: s.flightNumber, seat: s.seatNumber })) } : {}),
    ...(a.addCheckedBags?.length ? { addBags: a.addCheckedBags.map((b) => ({ passengerId: id(b.passengerName), count: b.numBags })) } : {}),
    ...(a.extraIds?.length ? { addExtras: a.extraIds } : {}),
  };
}
