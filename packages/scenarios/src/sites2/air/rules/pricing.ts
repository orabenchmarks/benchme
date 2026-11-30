import type { AirRows, Cabin, Direction, FareFamilyId, Flight, PriceLine } from "../types.js";
import { AirRefusal, cents, dollars, minutesOf, share, weekdayOf } from "./clock.js";
import { fareFamilyOf } from "./families.js";
import { indexOf } from "./index-of.js";
import { availability, fareBucket, type Sales } from "./inventory.js";
import type { Itinerary } from "./itineraries.js";
import { PASSENGER_KINDS, seatedOf, type PartyCounts } from "./passengers.js";

/** What the date and the hour do to a fare: the weekday's factor times the departure time band's. */
export function demandFactor(rows: AirRows, flight: Pick<Flight, "departs">, date: string): number {
  const { weekday, bands } = rows.policy.demand;
  const at = minutesOf(flight.departs);
  const band = [...bands].reverse().find((b) => minutesOf(b.from) <= at) ?? bands[0]!;
  return (weekday[weekdayOf(date)] ?? 1) * band.factor;
}

/**
 * The adult fare for one flight in a fare bucket, in whole dollars: the flight's base fare, moved by the date, the
 * hour and the bucket, and then the fare family's markup on top.
 */
export function adultFare(rows: AirRows, flight: Flight, date: string, cabin: Cabin, family: FareFamilyId, multiplier: number): number {
  return Math.round(flight.baseFare[cabin] * demandFactor(rows, flight, date) * multiplier) + rows.policy.familyMarkup[family];
}

/** One flight of an itinerary, priced for a party. */
export interface SegmentPrice {
  flightNumber: string;
  date: string;
  cabin: Cabin;
  /** The fare bucket the party is sold from, 0 the cheapest. */
  bucket: number;
  seatsLeftAtPrice: number;
  seatsLeft: number;
  /** Per adult, before taxes and fees. */
  adultFare: number;
}

/** An itinerary priced for a party in a fare family: its lines, and their sums in dollars. */
export interface ItineraryPrice {
  fareFamily: FareFamilyId;
  cabin: Cabin;
  /** Fares of everyone, lap infants included. */
  fare: number;
  /** Taxes and fees of everyone. */
  taxes: number;
  total: number;
  /** Per adult, over the whole itinerary, before taxes and fees. */
  perAdult: number;
  /** The fewest seats left at these fares on any of its flights: "2 left at this price". */
  seatsLeftAtPrice: number;
  seatsLeft: number;
  segments: SegmentPrice[];
  lines: PriceLine[];
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * Prices an itinerary for a party. Per flight: the fare of each kind of passenger from the adult fare in the party's
 * fare bucket; the passenger tax on each seated passenger's fare; the departure airport's fee and the security fee
 * per seated passenger. A lap infant pays the infant fee and nothing else. Refuses a flight with fewer seats left
 * than the party needs.
 */
export function priceItinerary(rows: AirRows, itinerary: Itinerary, family: FareFamilyId, counts: PartyCounts, sales: Sales, direction: Direction = "outbound"): ItineraryPrice {
  const { policy } = rows;
  const cabin = fareFamilyOf(family).cabin;
  const seated = seatedOf(counts);
  const lines: PriceLine[] = [];
  const segments: SegmentPrice[] = [];
  let fare = 0;
  let taxes = 0;
  for (const flight of itinerary.flights) {
    const bucket = fareBucket(rows, flight.flightNumber, itinerary.date, cabin, seated, sales);
    if (!bucket) {
      const left = availability(rows, flight.flightNumber, itinerary.date, cabin, sales)?.seatsLeft ?? 0;
      if (left === 0) throw new AirRefusal("SOLD_OUT", `${flight.flightNumber} on ${itinerary.date} is sold out in ${cabin}`, 409);
      throw new AirRefusal("NOT_ENOUGH_SEATS", `${flight.flightNumber} on ${itinerary.date} has ${plural(left, "seat")} left in ${cabin}, fewer than the ${seated} this party needs`, 409);
    }
    const adult = adultFare(rows, flight, itinerary.date, cabin, family, bucket.multiplier);
    segments.push({ flightNumber: flight.flightNumber, date: itinerary.date, cabin, bucket: bucket.index, seatsLeftAtPrice: bucket.seatsLeftAtPrice, seatsLeft: bucket.seatsLeft, adultFare: adult });
    const at = { direction, flightNumber: flight.flightNumber };
    const route = `${flight.flightNumber} ${flight.origin}–${flight.destination}`;
    let tax = 0;
    for (const kind of Object.values(PASSENGER_KINDS)) {
      const n = kind.id === "adult" ? counts.adults : kind.id === "child" ? counts.children : counts.infants;
      if (n === 0) continue;
      const each = kind.fare(cents(adult), policy);
      fare += each * n;
      if (kind.seated) tax += share(each, policy.taxRate) * n;
      lines.push({ code: kind.seated ? "fare" : "infant", label: `${kind.label} fare, ${route}`, amount: dollars(each * n), quantity: n, ...at });
    }
    const airport = indexOf(rows).airport.get(flight.origin);
    const airportFee = cents(airport?.departureFee ?? 0) * seated;
    const security = cents(policy.securityFee) * seated;
    taxes += tax + airportFee + security;
    lines.push({ code: "tax", label: `Passenger tax (${Math.round(policy.taxRate * 100)}%), ${route}`, amount: dollars(tax), quantity: seated, ...at });
    lines.push({ code: "airport-fee", label: `${airport?.city ?? flight.origin} airport fee`, amount: dollars(airportFee), quantity: seated, ...at });
    lines.push({ code: "security-fee", label: `Security fee, ${route}`, amount: dollars(security), quantity: seated, ...at });
  }
  return {
    fareFamily: family,
    cabin,
    fare: dollars(fare),
    taxes: dollars(taxes),
    total: dollars(fare + taxes),
    perAdult: segments.reduce((sum, s) => sum + s.adultFare, 0),
    seatsLeftAtPrice: Math.min(...segments.map((s) => s.seatsLeftAtPrice)),
    seatsLeft: Math.min(...segments.map((s) => s.seatsLeft)),
    segments,
    lines,
  };
}

/** The same, or null where the party cannot be seated: what a search lists and what it leaves out. */
export function priceItineraryIfSeats(rows: AirRows, itinerary: Itinerary, family: FareFamilyId, counts: PartyCounts, sales: Sales): ItineraryPrice | null {
  try {
    return priceItinerary(rows, itinerary, family, counts, sales);
  } catch (err) {
    if (err instanceof AirRefusal) return null;
    throw err;
  }
}

/** The codes of the lines that are a direction's transport: what a change of that direction replaces, and what it is worth. */
export const TRANSPORT_CODES: readonly string[] = ["fare", "infant", "tax", "airport-fee", "security-fee", "waiver"];

export const sumLines = (lines: readonly PriceLine[]): number => lines.reduce((sum, l) => sum + cents(l.amount), 0);
