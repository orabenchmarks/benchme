import type { Aircraft, AircraftSeat, AirRows, Airport, Departure, Flight, Operation } from "../types.js";

/** The rows by key: built once per rows object and kept beside it, so a rule looks a departure up instead of scanning 7,000 of them. */
export interface AirIndex {
  airport: ReadonlyMap<string, Airport>;
  aircraft: ReadonlyMap<string, Aircraft>;
  /** A seat of an aircraft type: `${type} ${seat}`. */
  seat: ReadonlyMap<string, AircraftSeat>;
  flight: ReadonlyMap<string, Flight>;
  /** `${flightNumber}@${date}` */
  departure: ReadonlyMap<string, Departure>;
  operation: ReadonlyMap<string, Operation>;
  /** Flights from an airport to another: `${origin}-${destination}`, earliest first. */
  route: ReadonlyMap<string, Flight[]>;
  hubs: readonly string[];
}

const cache = new WeakMap<AirRows, AirIndex>();

export const departureKey = (flightNumber: string, date: string): string => `${flightNumber}@${date}`;

export function indexOf(rows: AirRows): AirIndex {
  const known = cache.get(rows);
  if (known) return known;
  const route = new Map<string, Flight[]>();
  for (const f of [...rows.flights].sort((a, b) => a.departs.localeCompare(b.departs) || a.flightNumber.localeCompare(b.flightNumber))) {
    const key = `${f.origin}-${f.destination}`;
    route.set(key, [...(route.get(key) ?? []), f]);
  }
  const index: AirIndex = {
    airport: new Map(rows.airports.map((a) => [a.code, a])),
    aircraft: new Map(rows.aircraft.map((a) => [a.type, a])),
    seat: new Map(rows.aircraft.flatMap((a) => a.seats.map((s) => [`${a.type} ${s.seat}`, s] as const))),
    flight: new Map(rows.flights.map((f) => [f.flightNumber, f])),
    departure: new Map(rows.departures.map((d) => [departureKey(d.flightNumber, d.date), d])),
    operation: new Map(rows.operations.map((o) => [departureKey(o.flightNumber, o.date), o])),
    route,
    hubs: rows.airports.filter((a) => a.hub).map((a) => a.code),
  };
  cache.set(rows, index);
  return index;
}

/** An airport by its code or its city's name, whatever the case; undefined for anywhere the airline does not fly. */
export function airportOf(rows: AirRows, place: string): Airport | undefined {
  const wanted = place.trim().toLowerCase();
  return rows.airports.find((a) => a.code.toLowerCase() === wanted || a.city.toLowerCase() === wanted);
}

/** The seats of an aircraft type that are sold, per cabin: its capacity. */
export function sellableSeats(aircraft: Aircraft, cabin: string): AircraftSeat[] {
  return aircraft.seats.filter((s) => s.cabin === cabin && !s.blocked);
}
