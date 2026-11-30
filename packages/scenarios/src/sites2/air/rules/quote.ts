import type { AirRows, Cabin, Direction, ExtraId, FareFamilyId, LoyaltyMember, PriceLine, Trip, TripItinerary, TripLoyalty, TripPassenger } from "../types.js";
import { AirRefusal, cents, dollars, momentOf } from "./clock.js";
import { extraLine } from "./extras.js";
import { bagFee, fareFamilyOf, includedBags } from "./families.js";
import type { Sales } from "./inventory.js";
import { assertSellable, itineraryById, tripItinerary, type Itinerary } from "./itineraries.js";
import { buildParty, countsOf, seatedOf, type PassengerInput } from "./passengers.js";
import { priceItinerary, sumLines, type SegmentPrice } from "./pricing.js";
import { assertSeatsFree, chooseSeat } from "./seats.js";

/** A trip as it is asked for. */
export interface TripRequest {
  outboundItineraryId: string;
  returnItineraryId?: string | undefined;
  fareFamily: FareFamilyId;
  passengers: readonly PassengerInput[];
  extras?: readonly ExtraId[] | undefined;
  /** Spend the account's travel credit on it, as far as it goes. */
  applyCredit?: boolean | undefined;
}

/** What pricing reads besides the rows: what the workspace has sold, who is asking, and the credit they hold. */
export interface QuoteContext {
  sales: Sales;
  member: Pick<LoyaltyMember, "memberNumber" | "tier"> | null;
  creditBalance: number;
}

/** A trip priced and not yet booked: everything a booking keeps, and what is left to pay on the card. */
export interface TripDraft {
  cabin: Cabin;
  fareFamily: FareFamilyId;
  itineraries: TripItinerary[];
  passengers: TripPassenger[];
  extras: ExtraId[];
  loyalty: TripLoyalty | null;
  priceLines: PriceLine[];
  total: number;
  creditApplied: number;
  /** The total less the credit applied: what the card is charged. */
  due: number;
  /** The fare each flight was priced at: what a commit holds the quote to. */
  fares: SegmentPrice[];
}

/**
 * Prices a trip: fares, taxes and fees of each direction for the party; the seats chosen; checked bags beyond the
 * ones included; the extras asked for. The membership's tier waives what it waives. Nothing is chosen for the
 * traveller: no seat, bag or extra that was not asked for is in the price.
 */
export function priceTrip(rows: AirRows, request: TripRequest, ctx: QuoteContext, opts: { history?: boolean } = {}): TripDraft {
  const { policy } = rows;
  const family = fareFamilyOf(request.fareFamily);
  const tier = ctx.member?.tier ?? null;
  const directions = resolveDirections(rows, request);
  // The generator prices the personas' history with this too: a trip booked long ago is not held to what can be sold today.
  if (!opts.history) for (const d of directions) assertSellable(rows, d.itinerary);
  const passengers = buildParty(rows, request.passengers, directions[0]!.itinerary.date);
  const counts = countsOf(passengers);
  const seated = seatedOf(counts);

  const lines: PriceLine[] = [];
  const fares: SegmentPrice[] = [];
  const itineraries = directions.map(({ direction, itinerary }) => {
    const price = priceItinerary(rows, itinerary, family.id, counts, ctx.sales, direction);
    lines.push(...price.lines);
    fares.push(...price.segments);
    return tripItinerary(itinerary, direction, price.fare, price.taxes);
  });

  // Seats: each on a flight of the trip, no seat twice on one flight, each held to its kind's rule.
  const flights = new Map(itineraries.flatMap((it) => it.segments.map((s) => [s.flightNumber, { segment: s, direction: it.direction }] as const)));
  const chosen = new Map<string, Set<string>>();
  for (const [i, input] of request.passengers.entries()) {
    const passenger = passengers[i]!;
    for (const want of input.seats ?? []) {
      const on = flights.get(want.flightNumber.trim().toUpperCase());
      if (!on) throw new AirRefusal("FLIGHT_NOT_IN_TRIP", `${want.flightNumber} is not a flight of this trip`);
      if (passenger.seats.some((a) => a.flightNumber === on.segment.flightNumber)) throw new AirRefusal("DUPLICATE_SEAT", `${passenger.name} has two seats on ${on.segment.flightNumber}`);
      const alsoTaken = chosen.get(on.segment.flightNumber) ?? new Set<string>();
      const assignment = chooseSeat(rows, { passenger, flightNumber: on.segment.flightNumber, date: on.segment.date, seat: want.seat }, { cabin: family.cabin, family: family.id, tier, sales: ctx.sales, party: passengers, alsoTaken });
      chosen.set(on.segment.flightNumber, alsoTaken.add(assignment.seat));
      passenger.seats.push(assignment);
      lines.push({ code: "seat", item: assignment.seat, label: `Seat ${assignment.seat}, ${on.segment.flightNumber} (${passenger.name})`, amount: assignment.fee, direction: on.direction, flightNumber: on.segment.flightNumber, passengerId: passenger.id });
    }
  }

  for (const passenger of passengers) {
    if (passenger.checkedBags === 0) continue;
    const free = Math.min(passenger.checkedBags, includedBags(policy, family.id, tier));
    for (const it of itineraries) {
      const fee = bagFee(policy, family.id, tier, passenger.checkedBags, "atBooking");
      lines.push({ code: "bag", label: `Checked bags × ${passenger.checkedBags}${free > 0 ? ` (${free} included)` : ""}, ${it.origin}–${it.destination} (${passenger.name})`, amount: dollars(fee), quantity: passenger.checkedBags, direction: it.direction, passengerId: passenger.id });
    }
  }

  const extras = [...new Set(request.extras ?? [])];
  for (const extra of extras) lines.push(extraLine(rows, extra, family.id, { origins: itineraries.map((it) => it.origin), seated, atBooking: true }));

  const total = sumLines(lines);
  const credit = request.applyCredit ? Math.min(cents(ctx.creditBalance), total) : 0;
  return {
    cabin: family.cabin,
    fareFamily: family.id,
    itineraries,
    passengers,
    extras,
    loyalty: ctx.member ? { memberNumber: ctx.member.memberNumber, tier: ctx.member.tier } : null,
    priceLines: lines,
    total: dollars(total),
    creditApplied: dollars(credit),
    due: dollars(total - credit),
    fares,
  };
}

/** The directions a request names: the outbound, and a return that goes back the way the outbound came, after it has landed. */
function resolveDirections(rows: AirRows, request: TripRequest): { direction: Direction; itinerary: Itinerary }[] {
  const outbound = itineraryById(rows, request.outboundItineraryId);
  if (!request.returnItineraryId) return [{ direction: "outbound", itinerary: outbound }];
  const back = itineraryById(rows, request.returnItineraryId);
  assertReturnFits(outbound, back);
  return [
    { direction: "outbound", itinerary: outbound },
    { direction: "return", itinerary: back },
  ];
}

/** A return is the outbound's route the other way, and leaves after the outbound has arrived. */
export function assertReturnFits(outbound: Pick<Itinerary, "origin" | "destination" | "date" | "arrives">, back: Pick<Itinerary, "origin" | "destination" | "date" | "departs">): void {
  if (back.origin !== outbound.destination || back.destination !== outbound.origin) throw new AirRefusal("RETURN_MISMATCH", `the return flies ${back.origin}–${back.destination}, which is not the way back from ${outbound.origin}–${outbound.destination}`);
  if (momentOf(back.date, back.departs) <= momentOf(outbound.date, outbound.arrives)) throw new AirRefusal("RETURN_BEFORE_OUTBOUND", "the return leaves before the outbound has arrived");
}

/**
 * Holds a priced trip to what is left now: the fare of every flight is still the one it was priced at, and the seats
 * chosen are still free. A commit runs this on its quote, so a quote whose last seat at that fare has gone is refused
 * (PRICE_CHANGED), as is one whose flight has filled (SOLD_OUT) or whose seat was taken (SEAT_TAKEN).
 */
export function assertStillGood(rows: AirRows, priced: Pick<TripDraft, "fareFamily" | "passengers" | "fares">, itineraries: readonly Itinerary[], sales: Sales): void {
  const counts = countsOf(priced.passengers);
  for (const itinerary of itineraries) {
    const now = priceItinerary(rows, itinerary, priced.fareFamily, counts, sales);
    for (const segment of now.segments) {
      const quoted = priced.fares.find((f) => f.flightNumber === segment.flightNumber && f.date === segment.date);
      if (quoted && quoted.adultFare !== segment.adultFare) throw new AirRefusal("PRICE_CHANGED", `the fare on ${segment.flightNumber} on ${segment.date} is now $${segment.adultFare} per adult, not the $${quoted.adultFare} quoted: ask for a new quote`, 409);
    }
  }
  assertSeatsFree(rows, priced.passengers, sales);
}

/** A priced trip as the booking it becomes. */
export function tripOf(draft: TripDraft, booking: { id: string; email: string; bookedAt: string; chargeId: string | null }): Trip {
  return {
    id: booking.id,
    email: booking.email,
    status: "confirmed",
    bookedAt: booking.bookedAt,
    cancelledAt: null,
    cabin: draft.cabin,
    fareFamily: draft.fareFamily,
    itineraries: draft.itineraries,
    passengers: draft.passengers,
    extras: draft.extras,
    loyalty: draft.loyalty,
    priceLines: draft.priceLines,
    total: draft.total,
    creditApplied: draft.creditApplied,
    payments: booking.chargeId ? [{ chargeId: booking.chargeId, amount: draft.due, for: "booking" }] : [],
    changes: [],
    refund: null,
    version: 1,
  };
}
