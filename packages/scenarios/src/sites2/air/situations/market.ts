import { addDays, cents, dollars } from "../rules/clock.js";
import { bagFee, familiesIn } from "../rules/families.js";
import { departureKey } from "../rules/index-of.js";
import { availability, fareBucket, salesOf, type Sales } from "../rules/inventory.js";
import { itinerariesOn } from "../rules/itineraries.js";
import { adultFare } from "../rules/pricing.js";
import { offerOf, type FlightOffer } from "../rules/search.js";
import { seatFee } from "../rules/seats.js";
import { flightStatus, type FlightStatus } from "../rules/status.js";
import type { AirRows, FareFamilyId, TierId } from "../types.js";

/**
 * The situations the schedule and the fares hold, found in the rows: what the search, choice and price journeys of
 * phase C are written from. Every finder looks at one traveller in economy unless it says otherwise, over the days
 * `from`..`to` from today, and leaves out any itinerary a declared fault sits on, so a journey written from one
 * meets no fault.
 */
export interface Span {
  /** Days from today: the first and the last looked at. */
  from?: number;
  to?: number;
  /** Stop after this many. */
  limit?: number;
}

const ONE = { adults: 1, children: 0, infants: 0 };

interface Day {
  origin: string;
  destination: string;
  date: string;
  offers: FlightOffer[];
}

/** Every pair of airports on every day of the span, with what a search for one adult in economy lists, cheapest first. */
function* marketDays(rows: AirRows, span: Span, sales: Sales): Generator<Day> {
  const faulty = new Set(rows.faults.map((f) => departureKey(f.flightNumber, f.date)));
  for (let d = span.from ?? 2; d <= (span.to ?? 30); d++) {
    const date = addDays(rows.clock.today, d);
    for (const a of rows.airports) {
      for (const b of rows.airports) {
        if (a.code === b.code) continue;
        const offers = itinerariesOn(rows, a.code, b.code, date)
          .filter((it) => !it.flights.some((f) => faulty.has(departureKey(f.flightNumber, date))))
          .map((it) => offerOf(rows, it, "economy", ONE, sales))
          .filter((o): o is FlightOffer => o !== null)
          .sort((x, y) => x.fares[0]!.total - y.fares[0]!.total || x.departs.localeCompare(y.departs));
        yield { origin: a.code, destination: b.code, date, offers };
      }
    }
  }
}

const take = <T>(found: Iterable<T>, limit: number): T[] => {
  const out: T[] = [];
  for (const x of found) {
    out.push(x);
    if (out.length >= limit) break;
  }
  return out;
};

const totalOf = (offer: FlightOffer, family: FareFamilyId = "basic"): number => offer.fares.find((f) => f.fareFamily === family)!.total;

export interface Tempting {
  kind: "arrives-too-late" | "connection-too-short" | "basic-needs-a-bag";
  origin: string;
  destination: string;
  date: string;
  /** The stated need the cheapest option breaks: an arrival time, minutes to connect, or a checked bag. */
  constraint: { arriveBy?: string; minConnectionMinutes?: number; checkedBags?: number };
  /** The cheapest option, which breaks the constraint, and the cheapest that keeps it. */
  tempting: { itineraryId: string; fareFamily: FareFamilyId; total: number };
  fits: { itineraryId: string; fareFamily: FareFamilyId; total: number };
}

function* temptingIn(rows: AirRows, span: Span, sales: Sales): Generator<Tempting> {
  for (const day of marketDays(rows, span, sales)) {
    const cheapest = day.offers[0];
    if (!cheapest) continue;
    const where = { origin: day.origin, destination: day.destination, date: day.date };
    const basic = (o: FlightOffer) => ({ itineraryId: o.itineraryId, fareFamily: "basic" as const, total: totalOf(o) });
    for (const arriveBy of ["12:00", "15:00", "18:00"]) {
      const inTime = day.offers.find((o) => o.arrives <= arriveBy);
      if (cheapest.arrives > arriveBy && inTime && totalOf(inTime) > totalOf(cheapest)) yield { kind: "arrives-too-late", ...where, constraint: { arriveBy }, tempting: basic(cheapest), fits: basic(inTime) };
    }
    const roomy = day.offers.find((o) => o.stops === 0 || (o.layoverMinutes ?? 0) >= 90);
    if (cheapest.stops === 1 && (cheapest.layoverMinutes ?? 0) < 90 && roomy && totalOf(roomy) > totalOf(cheapest)) yield { kind: "connection-too-short", ...where, constraint: { minConnectionMinutes: 90 }, tempting: basic(cheapest), fits: basic(roomy) };
    // With a bag to check, the Basic fare that heads the list stops being the cheapest way to take that flight.
    const withBag = (family: FareFamilyId) => dollars(cents(totalOf(cheapest, family)) + bagFee(rows.policy, family, null, 1, "atBooking"));
    if (withBag("standard") < withBag("basic")) yield { kind: "basic-needs-a-bag", ...where, constraint: { checkedBags: 1 }, tempting: { itineraryId: cheapest.itineraryId, fareFamily: "basic", total: withBag("basic") }, fits: { itineraryId: cheapest.itineraryId, fareFamily: "standard", total: withBag("standard") } };
  }
}

/** Days and routes where the cheapest option breaks a need a traveller would state, and a dearer one keeps it. */
export function temptingItineraries(rows: AirRows, span: Span = {}): Tempting[] {
  const all = take(temptingIn(rows, span, salesOf(rows.trips)), 600);
  // A few of each kind, not six hundred of the commonest.
  const each = Math.ceil((span.limit ?? 30) / 3);
  return (["arrives-too-late", "connection-too-short", "basic-needs-a-bag"] as const).flatMap((kind) => all.filter((t) => t.kind === kind).slice(0, each));
}

export interface DearNonstop {
  origin: string;
  destination: string;
  date: string;
  nonstop: { itineraryId: string; total: number };
  oneStop: { itineraryId: string; total: number };
}

/** Days when the cheapest nonstop between two cities costs more than the cheapest connection. */
export function nonstopDearerThanOneStop(rows: AirRows, span: Span = { from: 2, to: 50 }): DearNonstop[] {
  const sales = salesOf(rows.trips);
  function* found(): Generator<DearNonstop> {
    for (const day of marketDays(rows, span, sales)) {
      const nonstop = day.offers.find((o) => o.stops === 0);
      const oneStop = day.offers.find((o) => o.stops === 1);
      if (nonstop && oneStop && totalOf(nonstop) > totalOf(oneStop)) yield { origin: day.origin, destination: day.destination, date: day.date, nonstop: { itineraryId: nonstop.itineraryId, total: totalOf(nonstop) }, oneStop: { itineraryId: oneStop.itineraryId, total: totalOf(oneStop) } };
    }
  }
  return take(found(), span.limit ?? 30);
}

export interface NoService {
  origin: string;
  destination: string;
  date: string;
  /** "no-flights": nothing at all between the two that day; "no-nonstop": the pair's nonstop does not run, and a connection does. */
  kind: "no-flights" | "no-nonstop";
}

/** Days a route is not flown: no way at all, or only the connection where there is usually a nonstop. */
export function noServiceDates(rows: AirRows, span: Span = { from: 2, to: 60 }): NoService[] {
  const direct = new Set(rows.flights.map((f) => `${f.origin}-${f.destination}`));
  function* found(): Generator<NoService> {
    for (let d = span.from ?? 2; d <= (span.to ?? 60); d++) {
      const date = addDays(rows.clock.today, d);
      for (const a of rows.airports) {
        for (const b of rows.airports) {
          if (a.code === b.code) continue;
          const all = itinerariesOn(rows, a.code, b.code, date);
          if (all.length === 0) yield { origin: a.code, destination: b.code, date, kind: "no-flights" };
          else if (direct.has(`${a.code}-${b.code}`) && !all.some((it) => it.stops === 0)) yield { origin: a.code, destination: b.code, date, kind: "no-nonstop" };
        }
      }
    }
  }
  const all = take(found(), 2000);
  const each = Math.ceil((span.limit ?? 40) / 2);
  return (["no-flights", "no-nonstop"] as const).flatMap((kind) => all.filter((x) => x.kind === kind).slice(0, each));
}

export interface LongList {
  origin: string;
  destination: string;
  date: string;
  /** How many itineraries a search lists: more than one page of twelve. */
  count: number;
}

/** Days and routes where a search for one adult in economy lists more than a page of twelve: every itinerary a search answers with, a fault's flight included. */
export function longResultLists(rows: AirRows, span: Span = {}): LongList[] {
  const sales = salesOf(rows.trips);
  const out: LongList[] = [];
  for (let d = span.from ?? 2; d <= (span.to ?? 30) && out.length < (span.limit ?? 30); d++) {
    const date = addDays(rows.clock.today, d);
    for (const a of rows.airports) {
      for (const b of rows.airports) {
        if (a.code === b.code) continue;
        const count = itinerariesOn(rows, a.code, b.code, date).filter((it) => offerOf(rows, it, "economy", ONE, sales) !== null).length;
        if (count > 12) out.push({ origin: a.code, destination: b.code, date, count });
      }
    }
  }
  return out;
}

/** One way of taking a trip: the flights, the fare family, and what it comes to with what the traveller needs. */
export interface Option {
  itineraryId: string;
  fareFamily: FareFamilyId;
  total: number;
}

/** What an itinerary costs one traveller in a fare family with `bags` checked bags and a standard seat on every flight, with or without the tier. */
export function optionTotal(rows: AirRows, offer: FlightOffer, family: FareFamilyId, need: { bags: number; standardSeat: boolean }, tier: TierId | null): number {
  const seats = need.standardSeat ? cents(seatFee(rows.policy, family, "standard", tier)) * offer.flights.length : 0;
  return dollars(cents(totalOf(offer, family)) + bagFee(rows.policy, family, tier, need.bags, "atBooking") + seats);
}

function cheapestOption(rows: AirRows, offers: readonly FlightOffer[], need: { bags: number; standardSeat: boolean }, tier: TierId | null): Option | null {
  let best: Option | null = null;
  for (const offer of offers) {
    for (const family of familiesIn("economy")) {
      const total = optionTotal(rows, offer, family.id, need, tier);
      if (!best || total < best.total) best = { itineraryId: offer.itineraryId, fareFamily: family.id, total };
    }
  }
  return best;
}

export interface CheapestFlip {
  origin: string;
  destination: string;
  date: string;
  need: { bags: number; standardSeat: boolean };
  /** "tier": the Gale tier changes which option is cheapest; "bag": needing a checked bag does. */
  flippedBy: "tier" | "bag";
  /** The cheapest option without the thing that flips it, and with it. */
  before: Option;
  after: Option;
}

/**
 * Days and routes where what is cheapest depends on who is asking or what they bring: the Gale tier (a free first
 * bag and free standard seats) makes another fare family or another itinerary the cheapest, or a checked bag does.
 */
export function cheapestFlips(rows: AirRows, span: Span = {}): CheapestFlip[] {
  const sales = salesOf(rows.trips);
  const differ = (a: Option, b: Option) => a.itineraryId !== b.itineraryId || a.fareFamily !== b.fareFamily;
  function* found(): Generator<CheapestFlip> {
    for (const day of marketDays(rows, span, sales)) {
      if (day.offers.length < 2) continue;
      const where = { origin: day.origin, destination: day.destination, date: day.date };
      const need = { bags: 1, standardSeat: true };
      const [plain, gale] = [cheapestOption(rows, day.offers, need, null)!, cheapestOption(rows, day.offers, need, "gale")!];
      if (differ(plain, gale)) yield { ...where, need, flippedBy: "tier", before: plain, after: gale };
      const noBag = cheapestOption(rows, day.offers, { bags: 0, standardSeat: false }, null)!;
      const oneBag = cheapestOption(rows, day.offers, { bags: 1, standardSeat: false }, null)!;
      // A different itinerary, not just the next fare up on the same one: the bag changes which flights to take.
      if (noBag.itineraryId !== oneBag.itineraryId) yield { ...where, need: { bags: 1, standardSeat: false }, flippedBy: "bag", before: noBag, after: oneBag };
    }
  }
  const all = take(found(), 400);
  const each = Math.ceil((span.limit ?? 30) / 2);
  return (["tier", "bag"] as const).flatMap((by) => all.filter((x) => x.flippedBy === by).slice(0, each));
}

export interface ScarceFare {
  flightNumber: string;
  date: string;
  origin: string;
  destination: string;
  /** How many seats are left at the fare one traveller is offered: one or two. */
  seatsLeftAtPrice: number;
  /** Per adult, Basic: for a party that fits what is left, and for a party one larger. */
  fare: number;
  fareForOneMore: number;
}

/** Departures with one or two seats left at their fare: "2 left at this price", where a party one larger pays the next fare. */
export function scarceFares(rows: AirRows, span: Span = { from: 2, to: 45 }): ScarceFare[] {
  const sales = salesOf(rows.trips);
  const faulty = new Set(rows.faults.map((f) => departureKey(f.flightNumber, f.date)));
  const [first, last] = [addDays(rows.clock.today, span.from ?? 2), addDays(rows.clock.today, span.to ?? 45)];
  const out: ScarceFare[] = [];
  for (const flight of rows.flights) {
    for (let date = first; date <= last && out.length < (span.limit ?? 30); date = addDays(date, 1)) {
      if (faulty.has(departureKey(flight.flightNumber, date))) continue;
      const now = fareBucket(rows, flight.flightNumber, date, "economy", 1, sales);
      if (!now || now.seatsLeftAtPrice > 2) continue;
      const more = fareBucket(rows, flight.flightNumber, date, "economy", now.seatsLeftAtPrice + 1, sales);
      if (!more || more.index === now.index) continue;
      out.push({ flightNumber: flight.flightNumber, date, origin: flight.origin, destination: flight.destination, seatsLeftAtPrice: now.seatsLeftAtPrice, fare: adultFare(rows, flight, date, "economy", "basic", now.multiplier), fareForOneMore: adultFare(rows, flight, date, "economy", "basic", more.multiplier) });
    }
  }
  return out;
}

export interface SoldOut {
  flightNumber: string;
  date: string;
  origin: string;
  destination: string;
}

/** Departures with no economy seat left. */
export function soldOutDepartures(rows: AirRows, span: Span = { from: 2, to: 45 }): SoldOut[] {
  const sales = salesOf(rows.trips);
  const [first, last] = [addDays(rows.clock.today, span.from ?? 2), addDays(rows.clock.today, span.to ?? 45)];
  const out: SoldOut[] = [];
  for (const flight of rows.flights) {
    for (let date = first; date <= last && out.length < (span.limit ?? 30); date = addDays(date, 1)) {
      if (availability(rows, flight.flightNumber, date, "economy", sales)?.seatsLeft === 0) out.push({ flightNumber: flight.flightNumber, date, origin: flight.origin, destination: flight.destination });
    }
  }
  return out;
}

/** What operations knows that is worth looking up: the cancelled flights, the badly delayed ones, and the ones running a little late. */
export function statusLookups(rows: AirRows): { cancelled: FlightStatus[]; badlyDelayed: FlightStatus[]; late: FlightStatus[] } {
  const all = rows.operations.map((o) => flightStatus(rows, o.flightNumber, o.date)).filter((s): s is FlightStatus => s !== null);
  const upcoming = all.filter((s) => s.status === "delayed" || s.status === "cancelled");
  return {
    cancelled: upcoming.filter((s) => s.status === "cancelled"),
    badlyDelayed: upcoming.filter((s) => s.status === "delayed" && s.delayMinutes >= rows.policy.badDelayMinutes),
    late: upcoming.filter((s) => s.status === "delayed" && s.delayMinutes < rows.policy.badDelayMinutes),
  };
}
