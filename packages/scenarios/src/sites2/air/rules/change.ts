import type { AirRows, Direction, ExtraId, PriceLine, Trip, TripItinerary, TripPassenger } from "../types.js";
import { AirRefusal, cents, daysBetween, dollars } from "./clock.js";
import { extraLine } from "./extras.js";
import { bagFee, fareFamilyOf, type ChangeCost } from "./families.js";
import { departureKey } from "./index-of.js";
import { seatedCount, type Sales } from "./inventory.js";
import { assertSellable, itineraryById, tripItinerary } from "./itineraries.js";
import { countsOf, nameEdits } from "./passengers.js";
import { TRANSPORT_CODES, priceItinerary, sumLines, type SegmentPrice } from "./pricing.js";
import { assertReturnFits } from "./quote.js";
import { chooseSeat } from "./seats.js";
import { disruptedSegments, minutesUntil } from "./status.js";

/** What may be changed about a trip. Any of these, together or alone; at least one. */
export interface TripChangeRequest {
  /** Move one direction to other flights on the same route. */
  rebook?: { direction: Direction; itineraryId: string } | undefined;
  /** Choose or change seats. */
  seats?: readonly { passengerId: string; flightNumber: string; seat: string }[] | undefined;
  /** More checked bags for a passenger, on each direction still to fly. */
  addBags?: readonly { passengerId: string; count: number }[] | undefined;
  addExtras?: readonly ExtraId[] | undefined;
  /** Correct the spelling of a passenger's name. */
  correctName?: { passengerId: string; name: string } | undefined;
}

/** A change priced and not yet made. */
export interface ChangeDraft {
  tripId: string;
  /** The version of the trip the change was priced against: a commit refuses any other. */
  version: number;
  kinds: string[];
  /** The trip as the change leaves it. */
  next: Trip;
  /** What the change costs, line by line; a fare difference that comes back is a negative line. */
  lines: PriceLine[];
  /** What the card is charged. */
  due: number;
  /** Travel credit the change gives back. */
  credit: number;
  /** The fares of the flights a rebooking moves to: what a commit holds the quote to. */
  fares: SegmentPrice[];
}

interface ChangeState {
  trip: Trip;
  lines: PriceLine[];
  fares: SegmentPrice[];
}

interface ChangeTools {
  rows: AirRows;
  /** The workspace's sales without this trip: its own seats are not in its way. */
  sales: Sales;
}

/**
 * One kind of change to a trip. Strategy, not a switch: a request names the kinds it wants by the fields it fills,
 * each kind prices and applies its own part to the trip in turn, and a kind added here is one every door can ask for.
 */
export interface ChangeKind {
  readonly id: string;
  wanted(request: TripChangeRequest): boolean;
  apply(state: ChangeState, request: TripChangeRequest, tools: ChangeTools): void;
}

/** Refuses a change to a direction that has left, or leaves too soon. A disrupted direction is not held to the cutoff. */
function assertOpen(rows: AirRows, trip: Trip, itinerary: TripItinerary, disruptedOk = false): void {
  const until = minutesUntil(rows, itinerary);
  if (until <= 0) throw new AirRefusal("ALREADY_DEPARTED", `the ${itinerary.direction} of trip ${trip.id} has already departed`);
  if (until < rows.policy.changeCutoffMinutes && !disruptedOk) throw new AirRefusal("TOO_CLOSE_TO_DEPARTURE", `the ${itinerary.direction} of trip ${trip.id} leaves in under ${rows.policy.changeCutoffMinutes / 60} hours: it can no longer be changed online`);
}

/** The directions of a trip that have not left, each held to the cutoff: what a change to the whole trip applies to. */
function openDirections(rows: AirRows, trip: Trip): TripItinerary[] {
  const ahead = trip.itineraries.filter((it) => minutesUntil(rows, it) > 0);
  if (ahead.length === 0) throw new AirRefusal("ALREADY_DEPARTED", `trip ${trip.id} has already departed`);
  for (const it of ahead) assertOpen(rows, trip, it);
  return ahead;
}

function passengerOf(trip: Trip, id: string): TripPassenger {
  const passenger = trip.passengers.find((p) => p.id === id.trim().toLowerCase());
  if (!passenger) throw new AirRefusal("UNKNOWN_PASSENGER", `trip ${trip.id} has no passenger ${id}: its passengers are ${trip.passengers.map((p) => p.id).join(", ")}`, 404);
  return passenger;
}

const rebook: ChangeKind = {
  id: "rebook",
  wanted: (r) => r.rebook !== undefined,
  apply({ trip, lines, fares }, request, { rows, sales }) {
    const { direction, itineraryId } = request.rebook!;
    const current = trip.itineraries.find((it) => it.direction === direction);
    if (!current) throw new AirRefusal("NO_SUCH_DIRECTION", `trip ${trip.id} has no ${direction} flight`);
    const disrupted = disruptedSegments(rows, current).length > 0;
    assertOpen(rows, trip, current, disrupted);
    // A fare that cannot be changed says so before anything else is looked at, unless the airline disrupted it.
    if (!disrupted) fareFamilyOf(trip.fareFamily).change(rows.policy, 0, 0, 0);
    const next = itineraryById(rows, itineraryId);
    if (next.id === current.itineraryId) throw new AirRefusal("SAME_ITINERARY", "those are the flights the trip already has");
    if (next.origin !== current.origin || next.destination !== current.destination) throw new AirRefusal("ROUTE_CHANGE_NOT_ALLOWED", `a change keeps the route: ${current.origin}–${current.destination}`);
    assertSellable(rows, next);
    const other = trip.itineraries.find((it) => it.direction !== direction);
    if (other) direction === "outbound" ? assertReturnFits(next, other) : assertReturnFits(other, next);

    const seated = seatedCount(trip);
    const price = priceItinerary(rows, next, trip.fareFamily, countsOf(trip.passengers), sales, direction);
    const value = sumLines(trip.priceLines.filter((l) => l.direction === direction && TRANSPORT_CODES.includes(l.code)));
    const later = daysBetween(current.date, next.date);
    // A cancelled or badly delayed flight is rebooked free, whatever the fare, onto flights leaving within the days the policy gives.
    const free = disrupted && later >= 0 && later <= rows.policy.disruptionRebookDays;
    const cost: ChangeCost = free ? { fee: 0, pay: 0, credit: 0, forfeit: 0 } : fareFamilyOf(trip.fareFamily).change(rows.policy, seated, value, cents(price.total));

    trip.priceLines = trip.priceLines.filter((l) => !(l.direction === direction && TRANSPORT_CODES.includes(l.code)));
    trip.priceLines.push(...price.lines);
    if (free && value !== cents(price.total)) trip.priceLines.push({ code: "waiver", label: "Rebooked at no charge after a schedule change", amount: dollars(value - cents(price.total)), direction });
    if (cost.fee > 0) {
      const fee: PriceLine = { code: "change-fee", label: `Change fee, ${current.origin}–${current.destination}`, amount: dollars(cost.fee), quantity: seated, direction };
      trip.priceLines.push(fee);
      lines.push(fee);
    }
    if (cost.forfeit > 0) trip.priceLines.push({ code: "forfeit", label: "Fare difference, not refunded", amount: dollars(cost.forfeit), direction });
    if (cost.pay > 0) lines.push({ code: "fare-difference", label: "Fare difference", amount: dollars(cost.pay), direction });
    if (cost.credit > 0) lines.push({ code: "fare-difference", label: "Fare difference, returned as travel credit", amount: -dollars(cost.credit), direction });

    trip.itineraries = trip.itineraries.map((it) => (it.direction === direction ? tripItinerary(next, direction, price.fare, price.taxes) : it));
    // Seats on the flights left behind are let go; what was paid for them is not refunded.
    const flown = new Set(trip.itineraries.flatMap((it) => it.segments.map((s) => departureKey(s.flightNumber, s.date))));
    for (const p of trip.passengers) p.seats = p.seats.filter((a) => flown.has(departureKey(a.flightNumber, a.date)));
    fares.push(...price.segments);
  },
};

const correctName: ChangeKind = {
  id: "name",
  wanted: (r) => r.correctName !== undefined,
  apply({ trip }, request, { rows }) {
    openDirections(rows, trip);
    const passenger = passengerOf(trip, request.correctName!.passengerId);
    const name = request.correctName!.name.trim().replace(/\s+/g, " ");
    if (!name) throw new AirRefusal("BAD_PASSENGER", "a passenger needs a name");
    if (name === passenger.name) throw new AirRefusal("NO_CHANGE", `${passenger.id} is already named ${name}`);
    // A few letters put right is a correction; more than that is another person, and a ticket is not transferable.
    if (nameEdits(passenger.name, name) > rows.policy.nameCorrectionMaxEdits) throw new AirRefusal("NAME_CHANGE_NOT_ALLOWED", `a name can be corrected by up to ${rows.policy.nameCorrectionMaxEdits} characters: a trip cannot be passed to another person`);
    passenger.name = name;
  },
};

const addBags: ChangeKind = {
  id: "bags",
  wanted: (r) => (r.addBags?.length ?? 0) > 0,
  apply({ trip, lines }, request, { rows }) {
    const ahead = openDirections(rows, trip);
    for (const add of request.addBags!) {
      const passenger = passengerOf(trip, add.passengerId);
      if (passenger.type === "infant") throw new AirRefusal("INFANT_HAS_NO_BAGS", `${passenger.name} travels on a lap and has no checked bag allowance`);
      const bags = passenger.checkedBags + add.count;
      if (!Number.isInteger(add.count) || add.count < 1 || bags > rows.policy.maxCheckedBags) throw new AirRefusal("TOO_MANY_BAGS", `a passenger checks up to ${rows.policy.maxCheckedBags} bags: ${passenger.name} has ${passenger.checkedBags}`);
      // Added after booking, a bag is priced from the later list, on each direction still to fly.
      const fee = bagFee(rows.policy, trip.fareFamily, trip.loyalty?.tier, bags, "later", passenger.checkedBags);
      for (const it of ahead) {
        const line: PriceLine = { code: "bag", label: `Checked bags added × ${add.count}, ${it.origin}–${it.destination} (${passenger.name})`, amount: dollars(fee), quantity: add.count, direction: it.direction, passengerId: passenger.id };
        trip.priceLines.push(line);
        lines.push(line);
      }
      passenger.checkedBags = bags;
    }
  },
};

const addExtras: ChangeKind = {
  id: "extras",
  wanted: (r) => (r.addExtras?.length ?? 0) > 0,
  apply({ trip, lines }, request, { rows }) {
    const ahead = openDirections(rows, trip);
    for (const extra of new Set(request.addExtras!)) {
      if (trip.extras.includes(extra)) throw new AirRefusal("EXTRA_ALREADY_ADDED", `trip ${trip.id} already has ${rows.policy.extras[extra].name.toLowerCase()}`, 409);
      const line = extraLine(rows, extra, trip.fareFamily, { origins: ahead.map((it) => it.origin), seated: seatedCount(trip), atBooking: false });
      trip.priceLines.push(line);
      lines.push(line);
      trip.extras.push(extra);
    }
  },
};

const seats: ChangeKind = {
  id: "seats",
  wanted: (r) => (r.seats?.length ?? 0) > 0,
  apply({ trip, lines }, request, { rows, sales }) {
    const wants = request.seats!.map((want) => {
      const passenger = passengerOf(trip, want.passengerId);
      const flightNumber = want.flightNumber.trim().toUpperCase();
      const itinerary = trip.itineraries.find((it) => it.segments.some((s) => s.flightNumber === flightNumber));
      if (!itinerary) throw new AirRefusal("FLIGHT_NOT_IN_TRIP", `${want.flightNumber} is not a flight of trip ${trip.id}`);
      assertOpen(rows, trip, itinerary);
      const segment = itinerary.segments.find((s) => s.flightNumber === flightNumber)!;
      const paid = passenger.seats.find((a) => a.flightNumber === flightNumber)?.fee ?? 0;
      return { passenger, segment, itinerary, seat: want.seat, paid };
    });
    // Everyone who is moving gives their seat up first, so two passengers can swap in one change.
    for (const w of wants) w.passenger.seats = w.passenger.seats.filter((a) => a.flightNumber !== w.segment.flightNumber);
    for (const w of wants) {
      const alsoTaken = new Set(trip.passengers.flatMap((p) => p.seats.filter((a) => a.flightNumber === w.segment.flightNumber).map((a) => a.seat)));
      const assignment = chooseSeat(rows, { passenger: w.passenger, flightNumber: w.segment.flightNumber, date: w.segment.date, seat: w.seat }, { cabin: trip.cabin, family: trip.fareFamily, tier: trip.loyalty?.tier ?? null, sales, party: trip.passengers, alsoTaken });
      // A dearer seat costs the difference; a cheaper one gives nothing back.
      const more = Math.max(0, cents(assignment.fee) - cents(w.paid));
      w.passenger.seats.push({ ...assignment, fee: dollars(cents(w.paid) + more) });
      const line: PriceLine = { code: "seat", item: assignment.seat, label: `Seat ${assignment.seat}, ${w.segment.flightNumber} (${w.passenger.name})`, amount: dollars(more), direction: w.itinerary.direction, flightNumber: w.segment.flightNumber, passengerId: w.passenger.id };
      trip.priceLines.push(line);
      lines.push(line);
    }
  },
};

/** The kinds of change, in the order one request's parts are applied: the flights first, so seats are chosen on the flights the trip ends up with. */
export const CHANGE_KINDS: readonly ChangeKind[] = [rebook, correctName, addBags, addExtras, seats];

/**
 * Prices a change to a trip and works out the trip it leaves. Refuses a trip that is cancelled or flown, a request
 * that changes nothing, and whatever each kind of change refuses. The trip handed in is not touched.
 */
export function priceChange(rows: AirRows, trip: Trip, request: TripChangeRequest, sales: Sales): ChangeDraft {
  if (trip.status === "cancelled") throw new AirRefusal("TRIP_CANCELLED", `trip ${trip.id} is cancelled`, 409);
  const kinds = CHANGE_KINDS.filter((k) => k.wanted(request));
  if (kinds.length === 0) throw new AirRefusal("NO_CHANGE", "say what to change: the flights, seats, bags, extras or a name");
  const state: ChangeState = { trip: structuredClone(trip), lines: [], fares: [] };
  for (const kind of kinds) kind.apply(state, request, { rows, sales });
  const net = sumLines(state.lines);
  state.trip.total = dollars(sumLines(state.trip.priceLines));
  return { tripId: trip.id, version: trip.version, kinds: kinds.map((k) => k.id), next: state.trip, lines: state.lines, due: dollars(Math.max(0, net)), credit: dollars(Math.max(0, -net)), fares: state.fares };
}

/** The trip after a priced change is made: what the change left, its charge, and its place in the trip's history. */
export function changed(trip: Trip, draft: ChangeDraft, made: { at: string; chargeId: string | null }): Trip {
  return {
    ...draft.next,
    payments: made.chargeId ? [...trip.payments, { chargeId: made.chargeId, amount: draft.due, for: "change" }] : trip.payments,
    changes: [...trip.changes, { at: made.at, kinds: draft.kinds, charged: draft.due, credited: draft.credit, lines: draft.lines }],
    version: trip.version + 1,
  };
}
