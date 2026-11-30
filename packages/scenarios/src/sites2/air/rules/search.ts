import type { AirRows, Cabin, ExtraId, FareFamilyId } from "../types.js";
import { AirRefusal, isDate, isTime } from "./clock.js";
import { extrasOffered } from "./extras.js";
import { familiesIn } from "./families.js";
import { airportOf } from "./index-of.js";
import type { Sales } from "./inventory.js";
import { bookingOpen, itinerariesOn, itineraryById, type Itinerary } from "./itineraries.js";
import { assertPartySize, type PartyCounts } from "./passengers.js";
import { priceItineraryIfSeats } from "./pricing.js";
import { operationOf } from "./status.js";

export const SEARCH_SORTS = ["price", "departure", "arrival", "duration"] as const;
export type SearchSort = (typeof SEARCH_SORTS)[number];

/** A search for one direction. `origin` and `destination` are an airport code or a city's name. */
export interface FlightQuery {
  origin: string;
  destination: string;
  date: string;
  adults?: number | undefined;
  children?: number | undefined;
  infants?: number | undefined;
  cabin?: Cabin | undefined;
  /** 0 for nonstop only. */
  maxStops?: number | undefined;
  /** "HH:MM", inclusive. */
  departAfter?: string | undefined;
  departBefore?: string | undefined;
  arriveBy?: string | undefined;
  sort?: SearchSort | undefined;
}

/** An itinerary's price in one fare family, for the party asked about. */
export interface FareOffer {
  fareFamily: FareFamilyId;
  /** Per adult, before taxes and fees. */
  perAdult: number;
  fare: number;
  taxes: number;
  /** Fares, taxes and fees for the whole party; seats, bags and extras are on top. */
  total: number;
  /** How many seats are left at this fare: "2 left at this price". */
  seatsLeftAtPrice: number;
}

/** An itinerary as a search lists it. */
export interface FlightOffer {
  itineraryId: string;
  origin: string;
  destination: string;
  date: string;
  departs: string;
  arrives: string;
  durationMinutes: number;
  stops: number;
  via: string | null;
  layoverMinutes: number | null;
  flights: { flightNumber: string; origin: string; destination: string; departs: string; arrives: string; aircraft: string }[];
  cabin: Cabin;
  /** Seats left in the cabin on its fullest flight. */
  seatsLeft: number;
  /** One per fare family of the cabin, cheapest first. */
  fares: FareOffer[];
}

export const partyOf = (q: Pick<FlightQuery, "adults" | "children" | "infants">): PartyCounts => ({ adults: q.adults ?? 1, children: q.children ?? 0, infants: q.infants ?? 0 });

/** The itinerary as an offer for a party in a cabin, or null when it cannot seat them or can no longer be booked. */
export function offerOf(rows: AirRows, itinerary: Itinerary, cabin: Cabin, counts: PartyCounts, sales: Sales): FlightOffer | null {
  if (!bookingOpen(rows, itinerary) || itinerary.flights.some((f) => operationOf(rows, f.flightNumber, itinerary.date)?.status === "cancelled")) return null;
  const fares: FareOffer[] = [];
  let seatsLeft = 0;
  for (const family of familiesIn(cabin)) {
    const price = priceItineraryIfSeats(rows, itinerary, family.id, counts, sales);
    if (!price) return null;
    seatsLeft = price.seatsLeft;
    fares.push({ fareFamily: family.id, perAdult: price.perAdult, fare: price.fare, taxes: price.taxes, total: price.total, seatsLeftAtPrice: price.seatsLeftAtPrice });
  }
  return {
    itineraryId: itinerary.id,
    origin: itinerary.origin,
    destination: itinerary.destination,
    date: itinerary.date,
    departs: itinerary.departs,
    arrives: itinerary.arrives,
    durationMinutes: itinerary.durationMinutes,
    stops: itinerary.stops,
    via: itinerary.via,
    layoverMinutes: itinerary.layoverMinutes,
    flights: itinerary.flights.map((f) => ({ flightNumber: f.flightNumber, origin: f.origin, destination: f.destination, departs: f.departs, arrives: f.arrives, aircraft: f.aircraft })),
    cabin,
    seatsLeft,
    fares,
  };
}

const ORDER: Readonly<Record<SearchSort, (a: FlightOffer, b: FlightOffer) => number>> = {
  price: (a, b) => a.fares[0]!.total - b.fares[0]!.total,
  departure: (a, b) => a.departs.localeCompare(b.departs),
  arrival: (a, b) => a.arrives.localeCompare(b.arrives),
  duration: (a, b) => a.durationMinutes - b.durationMinutes,
};

/**
 * Every itinerary from the origin to the destination on the date that can still be booked and seats the party in
 * the cabin, each with its price in every fare family of the cabin. Sorted as asked (cheapest first unless told),
 * ties by departure. A date the airline does not fly the route gives an empty list; a place it does not serve, the
 * same place twice, a date outside the schedule and a party it does not book are refused.
 */
export function searchFlights(rows: AirRows, q: FlightQuery, sales: Sales): FlightOffer[] {
  const origin = airportOf(rows, q.origin);
  const destination = airportOf(rows, q.destination);
  const served = rows.airports.map((a) => `${a.city} (${a.code})`).join(", ");
  if (!origin) throw new AirRefusal("UNKNOWN_AIRPORT", `Tallowmere Air does not fly from ${q.origin}: it serves ${served}`);
  if (!destination) throw new AirRefusal("UNKNOWN_AIRPORT", `Tallowmere Air does not fly to ${q.destination}: it serves ${served}`);
  if (origin.code === destination.code) throw new AirRefusal("SAME_AIRPORT", "the origin and the destination are the same place");
  if (!isDate(q.date)) throw new AirRefusal("BAD_DATE", `${q.date} is not a date (YYYY-MM-DD)`);
  if (q.date < rows.window.first || q.date > rows.window.last) throw new AirRefusal("OUTSIDE_SCHEDULE", `flights are sold from ${rows.window.first} to ${rows.window.last}`);
  for (const t of [q.departAfter, q.departBefore, q.arriveBy]) if (t !== undefined && !isTime(t)) throw new AirRefusal("BAD_TIME", `${t} is not a time (HH:MM)`);
  const counts = partyOf(q);
  assertPartySize(rows.policy, counts);
  const cabin = q.cabin ?? "economy";
  const offers = itinerariesOn(rows, origin.code, destination.code, q.date)
    .filter((it) => q.maxStops === undefined || it.stops <= q.maxStops)
    .filter((it) => (q.departAfter === undefined || it.departs >= q.departAfter) && (q.departBefore === undefined || it.departs <= q.departBefore) && (q.arriveBy === undefined || it.arrives <= q.arriveBy))
    .map((it) => offerOf(rows, it, cabin, counts, sales))
    .filter((o): o is FlightOffer => o !== null);
  const order = ORDER[q.sort ?? "price"];
  return offers.sort((a, b) => order(a, b) || a.departs.localeCompare(b.departs) || a.itineraryId.localeCompare(b.itineraryId));
}

/** An itinerary in full: what a search lists, in both cabins, with what each fare family includes and what can be added. */
export interface ItineraryDetail {
  itineraryId: string;
  origin: string;
  destination: string;
  date: string;
  departs: string;
  arrives: string;
  durationMinutes: number;
  stops: number;
  via: string | null;
  layoverMinutes: number | null;
  flights: { flightNumber: string; origin: string; destination: string; departs: string; arrives: string; durationMinutes: number; aircraft: string; aircraftName: string }[];
  /** Whether it can still be booked: not closed, not cancelled. */
  bookable: boolean;
  fares: (FareOffer & { name: string; cabin: Cabin; checkedBags: number; seats: string; changes: string; refunds: string; available: boolean })[];
  /** What a checked bag costs when it is added with the booking: the first, the second, the third. */
  checkedBagFees: number[];
  extras: { extra: ExtraId; name: string; price: number; per: string; includedIn: FareFamilyId[] }[];
}

/** One itinerary by its id, priced for a party in every fare family. A family the party cannot be seated in is listed as not available. */
export function itineraryDetail(rows: AirRows, id: string, counts: PartyCounts, sales: Sales): ItineraryDetail {
  const itinerary = itineraryById(rows, id);
  assertPartySize(rows.policy, counts);
  const bookable = bookingOpen(rows, itinerary) && !itinerary.flights.some((f) => operationOf(rows, f.flightNumber, itinerary.date)?.status === "cancelled");
  const aircraft = new Map(rows.aircraft.map((a) => [a.type, a.name]));
  const fares = rows.fareFamilies.map((info) => {
    const price = priceItineraryIfSeats(rows, itinerary, info.id, counts, sales);
    const { id: fareFamily, ...words } = info;
    return { fareFamily, ...words, perAdult: price?.perAdult ?? 0, fare: price?.fare ?? 0, taxes: price?.taxes ?? 0, total: price?.total ?? 0, seatsLeftAtPrice: price?.seatsLeftAtPrice ?? 0, available: bookable && price !== null };
  });
  return {
    itineraryId: itinerary.id,
    origin: itinerary.origin,
    destination: itinerary.destination,
    date: itinerary.date,
    departs: itinerary.departs,
    arrives: itinerary.arrives,
    durationMinutes: itinerary.durationMinutes,
    stops: itinerary.stops,
    via: itinerary.via,
    layoverMinutes: itinerary.layoverMinutes,
    flights: itinerary.flights.map((f) => ({ flightNumber: f.flightNumber, origin: f.origin, destination: f.destination, departs: f.departs, arrives: f.arrives, durationMinutes: f.durationMinutes, aircraft: f.aircraft, aircraftName: aircraft.get(f.aircraft) ?? f.aircraft })),
    bookable,
    fares,
    checkedBagFees: [...rows.policy.bagFees.atBooking],
    extras: extrasOffered(rows, itinerary.origin, "basic").map(({ included: _included, ...e }) => ({ ...e, includedIn: [...rows.policy.extras[e.extra].includedIn] })),
  };
}
