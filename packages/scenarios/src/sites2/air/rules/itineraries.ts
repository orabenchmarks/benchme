import type { AirRows, Flight, TripItinerary, TripSegment, Direction } from "../types.js";
import { AirRefusal, isDate, minutesOf, momentOf, momentOfIso } from "./clock.js";
import { departureKey, indexOf } from "./index-of.js";

/** One way from an airport to another on a date: one flight, or two that connect at the hub. */
export interface Itinerary {
  /** "IT-TM204-20270305", "IT-TM102-TM405-20270305": the flights and the date. */
  id: string;
  origin: string;
  destination: string;
  date: string;
  departs: string;
  arrives: string;
  stops: number;
  /** The airport a connection is made at. */
  via: string | null;
  /** Minutes between the first flight's arrival and the second's departure. */
  layoverMinutes: number | null;
  /** From the first departure to the last arrival. */
  durationMinutes: number;
  flights: Flight[];
}

export const itineraryId = (flightNumbers: readonly string[], date: string): string => `IT-${flightNumbers.join("-")}-${date.replaceAll("-", "")}`;

/** The flights and the date an itinerary id names, or null for a string that is not one. */
export function parseItineraryId(id: string): { flightNumbers: string[]; date: string } | null {
  const m = /^IT-([A-Z]{2}\d{3,4})(?:-([A-Z]{2}\d{3,4}))?-(\d{4})(\d{2})(\d{2})$/.exec(id.trim().toUpperCase());
  if (!m) return null;
  const date = `${m[3]}-${m[4]}-${m[5]}`;
  return isDate(date) ? { flightNumbers: m[2] ? [m[1]!, m[2]] : [m[1]!], date } : null;
}

function itineraryOf(flights: Flight[], date: string): Itinerary {
  const [first, last] = [flights[0]!, flights[flights.length - 1]!];
  const layover = flights.length === 2 ? minutesOf(last.departs) - minutesOf(first.arrives) : null;
  return {
    id: itineraryId(flights.map((f) => f.flightNumber), date),
    origin: first.origin,
    destination: last.destination,
    date,
    departs: first.departs,
    arrives: last.arrives,
    stops: flights.length - 1,
    via: flights.length === 2 ? first.destination : null,
    layoverMinutes: layover,
    durationMinutes: minutesOf(last.arrives) - minutesOf(first.departs),
    flights,
  };
}

/**
 * Every way from `origin` to `destination` (airport codes) on a date: the nonstops that run that day, and each pair
 * of flights through the hub whose connection is no shorter than the minimum and no longer than the maximum.
 * Earliest departure first.
 */
export function itinerariesOn(rows: AirRows, origin: string, destination: string, date: string): Itinerary[] {
  const ix = indexOf(rows);
  const runs = (f: Flight) => ix.departure.has(departureKey(f.flightNumber, date));
  const out = (ix.route.get(`${origin}-${destination}`) ?? []).filter(runs).map((f) => itineraryOf([f], date));
  for (const hub of ix.hubs) {
    if (hub === origin || hub === destination) continue;
    for (const first of (ix.route.get(`${origin}-${hub}`) ?? []).filter(runs)) {
      for (const second of (ix.route.get(`${hub}-${destination}`) ?? []).filter(runs)) {
        const layover = minutesOf(second.departs) - minutesOf(first.arrives);
        if (layover >= rows.policy.minConnectionMinutes && layover <= rows.policy.maxConnectionMinutes) out.push(itineraryOf([first, second], date));
      }
    }
  }
  return out.sort((a, b) => a.departs.localeCompare(b.departs) || a.arrives.localeCompare(b.arrives) || a.id.localeCompare(b.id));
}

/**
 * The itinerary an id names, held to the schedule: its flights run that day, two flights meet at the hub, and the
 * connection is one the airline sells. An id is the flights and the date, so one can be made up; this is where a
 * made-up one with a connection that is too short is refused.
 */
export function itineraryById(rows: AirRows, id: string): Itinerary {
  const ix = indexOf(rows);
  const unknown = (why: string) => new AirRefusal("UNKNOWN_ITINERARY", `no such itinerary ${id}: ${why}`, 404);
  const parsed = parseItineraryId(id);
  if (!parsed) throw unknown("an itinerary id comes from a flight search");
  const flights = parsed.flightNumbers.map((n) => ix.flight.get(n));
  if (flights.some((f) => !f)) throw unknown("it names a flight the airline does not fly");
  const legs = flights as Flight[];
  for (const f of legs) if (!ix.departure.has(departureKey(f.flightNumber, parsed.date))) throw unknown(`${f.flightNumber} does not run on ${parsed.date}`);
  if (legs.length === 2) {
    const [first, second] = [legs[0]!, legs[1]!];
    if (first.destination !== second.origin || !ix.hubs.includes(first.destination) || second.destination === first.origin) throw unknown("those two flights do not connect");
    const layover = minutesOf(second.departs) - minutesOf(first.arrives);
    if (layover < rows.policy.minConnectionMinutes) throw new AirRefusal("CONNECTION_TOO_SHORT", `${first.flightNumber} arrives ${first.arrives} and ${second.flightNumber} leaves ${second.departs}: a connection needs at least ${rows.policy.minConnectionMinutes} minutes`);
    if (layover > rows.policy.maxConnectionMinutes) throw new AirRefusal("CONNECTION_TOO_LONG", `a connection of ${layover} minutes is longer than the ${rows.policy.maxConnectionMinutes} the airline sells as one trip`);
  }
  return itineraryOf(legs, parsed.date);
}

/** Whether the scenario's now is still before booking closes for the itinerary's first flight. */
export function bookingOpen(rows: AirRows, itinerary: Pick<Itinerary, "date" | "departs">): boolean {
  return momentOf(itinerary.date, itinerary.departs) - momentOfIso(rows.clock.now) >= rows.policy.bookingClosesMinutes;
}

/**
 * Whether a connection still holds with what operations knows: a first flight running late can leave less than the
 * minimum time to connect, and the airline does not sell a connection it expects to be missed.
 */
export function connectionHolds(rows: AirRows, itinerary: Pick<Itinerary, "flights" | "date" | "layoverMinutes">): boolean {
  if (itinerary.flights.length < 2 || itinerary.layoverMinutes === null) return true;
  const delay = (f: Flight) => indexOf(rows).operation.get(departureKey(f.flightNumber, itinerary.date))?.delayMinutes ?? 0;
  return itinerary.layoverMinutes - delay(itinerary.flights[0]!) + delay(itinerary.flights[1]!) >= rows.policy.minConnectionMinutes;
}

/** Refuses an itinerary that cannot be sold now: outside the schedule, closed for booking, on a cancelled flight, or with a connection a delay has broken. */
export function assertSellable(rows: AirRows, itinerary: Itinerary): void {
  if (itinerary.date < rows.window.first || itinerary.date > rows.window.last) throw new AirRefusal("OUTSIDE_SCHEDULE", `flights are sold from ${rows.window.first} to ${rows.window.last}`);
  if (!bookingOpen(rows, itinerary)) throw new AirRefusal("BOOKING_CLOSED", `booking for the ${itinerary.departs} departure on ${itinerary.date} has closed: it closes ${rows.policy.bookingClosesMinutes} minutes before a flight leaves`);
  const ix = indexOf(rows);
  for (const f of itinerary.flights) {
    if (ix.operation.get(departureKey(f.flightNumber, itinerary.date))?.status === "cancelled") throw new AirRefusal("FLIGHT_CANCELLED", `${f.flightNumber} on ${itinerary.date} is cancelled`, 409);
  }
  if (!connectionHolds(rows, itinerary)) throw new AirRefusal("CONNECTION_TOO_SHORT", `${itinerary.flights[0]!.flightNumber} is running late on ${itinerary.date}: it no longer leaves the ${rows.policy.minConnectionMinutes} minutes a connection needs`, 409);
}

/** Whether an itinerary can be sold now, as a yes or a no: what a search lists and what it leaves out. */
export function sellable(rows: AirRows, itinerary: Itinerary): boolean {
  try {
    assertSellable(rows, itinerary);
    return true;
  } catch (err) {
    if (err instanceof AirRefusal) return false;
    throw err;
  }
}

export const segmentOf = (flight: Flight, date: string): TripSegment => ({
  flightNumber: flight.flightNumber,
  date,
  origin: flight.origin,
  destination: flight.destination,
  departs: flight.departs,
  arrives: flight.arrives,
  durationMinutes: flight.durationMinutes,
  aircraft: flight.aircraft,
});

/** An itinerary as a trip keeps one direction of itself, with what that direction cost. */
export function tripItinerary(itinerary: Itinerary, direction: Direction, fare: number, taxes: number): TripItinerary {
  return {
    direction,
    itineraryId: itinerary.id,
    origin: itinerary.origin,
    destination: itinerary.destination,
    date: itinerary.date,
    departs: itinerary.departs,
    arrives: itinerary.arrives,
    stops: itinerary.stops,
    durationMinutes: itinerary.durationMinutes,
    segments: itinerary.flights.map((f) => segmentOf(f, itinerary.date)),
    fare,
    taxes,
  };
}
