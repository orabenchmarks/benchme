import type { AirFault, AirRows, Cabin, Trip } from "../types.js";
import { departureKey, indexOf, sellableSeats } from "./index-of.js";

/**
 * What a workspace has sold on top of the rows: its own trips, and the seats a declared fault took. The rules read
 * seats and fares through this, so a search, a quote and a commit agree on what is left whoever asks.
 */
export interface Sales {
  /** Seats of a departure's cabin that the workspace's trips fill. */
  tripSeats(flightNumber: string, date: string, cabin: Cabin): number;
  /** Seats of a departure's cabin that a taken fault sold to somebody else. */
  faultSeats(flightNumber: string, date: string, cabin: Cabin): number;
  /** The seats the workspace's trips have chosen on a departure. */
  heldSeats(flightNumber: string, date: string): readonly string[];
}

export const NO_SALES: Sales = { tripSeats: () => 0, faultSeats: () => 0, heldSeats: () => [] };

/** The passengers of a trip who take a seat: everyone but a lap infant. */
export const seatedCount = (trip: Pick<Trip, "passengers">): number => trip.passengers.filter((p) => p.type !== "infant").length;

/**
 * The sales of a set of trips and taken faults. Only confirmed trips count; `except` leaves one trip out, for
 * pricing a change to it (its own seats are not in its way).
 */
export function salesOf(trips: readonly Trip[], takenFaults: readonly Pick<AirFault, "flightNumber" | "date" | "cabin" | "seats">[] = [], except?: string): Sales {
  const byTrips = new Map<string, number>();
  const byFaults = new Map<string, number>();
  const held = new Map<string, string[]>();
  const add = (into: Map<string, number>, key: string, n: number) => into.set(key, (into.get(key) ?? 0) + n);
  for (const trip of trips) {
    if (trip.status !== "confirmed" || trip.id === except) continue;
    const seated = seatedCount(trip);
    for (const it of trip.itineraries) for (const s of it.segments) add(byTrips, `${departureKey(s.flightNumber, s.date)} ${trip.cabin}`, seated);
    for (const p of trip.passengers) {
      for (const a of p.seats) held.set(departureKey(a.flightNumber, a.date), [...(held.get(departureKey(a.flightNumber, a.date)) ?? []), a.seat]);
    }
  }
  for (const f of takenFaults) if (f.seats > 0) add(byFaults, `${departureKey(f.flightNumber, f.date)} ${f.cabin}`, f.seats);
  return {
    tripSeats: (flightNumber, date, cabin) => byTrips.get(`${departureKey(flightNumber, date)} ${cabin}`) ?? 0,
    faultSeats: (flightNumber, date, cabin) => byFaults.get(`${departureKey(flightNumber, date)} ${cabin}`) ?? 0,
    heldSeats: (flightNumber, date) => held.get(departureKey(flightNumber, date)) ?? [],
  };
}

/** The same sales with a fault's seats gone as well: what the fault would leave if it struck now. */
export function withFault(sales: Sales, fault: Pick<AirFault, "flightNumber" | "date" | "cabin" | "seats">): Sales {
  const struck = (flightNumber: string, date: string, cabin: Cabin) => (flightNumber === fault.flightNumber && date === fault.date && cabin === fault.cabin ? fault.seats : 0);
  return { ...sales, faultSeats: (flightNumber, date, cabin) => sales.faultSeats(flightNumber, date, cabin) + struck(flightNumber, date, cabin) };
}

/** How many seats of a cabin a flight sells. */
export function capacityOf(rows: AirRows, flightNumber: string, cabin: Cabin): number {
  const ix = indexOf(rows);
  const aircraft = ix.aircraft.get(ix.flight.get(flightNumber)?.aircraft ?? "");
  return aircraft ? sellableSeats(aircraft, cabin).length : 0;
}

/** A cabin's fare buckets as seat counts, cheapest first: the policy's shares of the capacity, the last taking the remainder. */
export function bucketSizes(rows: AirRows, cabin: Cabin, capacity: number): number[] {
  const sizes = rows.policy.buckets[cabin].map((b) => Math.floor(capacity * b.share));
  sizes[sizes.length - 1] = capacity - sizes.slice(0, -1).reduce((a, b) => a + b, 0);
  return sizes;
}

export interface Availability {
  /** Seats of the cabin not yet sold. */
  seatsLeft: number;
  capacity: number;
  sold: number;
}

/** What is left of a cabin on a departure; null when the flight does not run that day. */
export function availability(rows: AirRows, flightNumber: string, date: string, cabin: Cabin, sales: Sales): Availability | null {
  const departure = indexOf(rows).departure.get(departureKey(flightNumber, date));
  if (!departure) return null;
  const capacity = capacityOf(rows, flightNumber, cabin);
  const sold = Math.min(capacity, departure.sold[cabin] + sales.tripSeats(flightNumber, date, cabin) + sales.faultSeats(flightNumber, date, cabin));
  return { seatsLeft: capacity - sold, capacity, sold };
}

export interface FareBucket {
  /** 0 is the cheapest. */
  index: number;
  multiplier: number;
  /** How many seats can still be bought at this fare or less. */
  seatsLeftAtPrice: number;
  seatsLeft: number;
}

/**
 * The fare bucket a party is sold from: everyone on a booking pays one fare, the fare of the last seat the party
 * needs. One seat left in a cheap bucket is that fare for one traveller and the next bucket's for two. Null when the
 * cabin has fewer seats left than the party needs, or the flight does not run.
 */
export function fareBucket(rows: AirRows, flightNumber: string, date: string, cabin: Cabin, seats: number, sales: Sales): FareBucket | null {
  const left = availability(rows, flightNumber, date, cabin, sales);
  if (!left || left.seatsLeft < Math.max(1, seats)) return null;
  const last = left.sold + Math.max(1, seats);
  let upTo = 0;
  for (const [index, size] of bucketSizes(rows, cabin, left.capacity).entries()) {
    upTo += size;
    if (upTo >= last) return { index, multiplier: rows.policy.buckets[cabin][index]!.multiplier, seatsLeftAtPrice: upTo - left.sold, seatsLeft: left.seatsLeft };
  }
  return null;
}

/**
 * The seats of a departure that are not free: `taken` by others (a run of the aircraft's fill order as long as the
 * cabin's count of seats sold to others, skipping the seats the workspace's trips chose) and `held` by the
 * workspace's trips.
 */
export function takenSeats(rows: AirRows, flightNumber: string, date: string, sales: Sales): { taken: Set<string>; held: Set<string> } {
  const ix = indexOf(rows);
  const departure = ix.departure.get(departureKey(flightNumber, date));
  const aircraft = ix.aircraft.get(ix.flight.get(flightNumber)?.aircraft ?? "");
  const held = new Set(sales.heldSeats(flightNumber, date));
  const taken = new Set<string>();
  if (!departure || !aircraft) return { taken, held };
  for (const cabin of ["economy", "business"] as const) {
    const order = aircraft.fillOrder[cabin];
    // The fill order lists the plain seats first. Each departure starts somewhere else among those, and the seats
    // that cost extra go last on every one, as they do when most people take the seat they are given.
    const plain = order.filter((seat) => ["standard", "business"].includes(ix.seat.get(`${aircraft.type} ${seat}`)?.kind ?? ""));
    const start = plain.length > 0 ? departure.fillOffset % plain.length : 0;
    const sequence = [...plain.slice(start), ...plain.slice(0, start), ...order.slice(plain.length)];
    const others = departure.sold[cabin] + sales.faultSeats(flightNumber, date, cabin);
    let drawn = 0;
    for (const seat of sequence) {
      if (drawn >= others) break;
      if (held.has(seat)) continue;
      taken.add(seat);
      drawn++;
    }
  }
  return { taken, held };
}
