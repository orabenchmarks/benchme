import { int, shuffle, type Rng } from "../../../prng.js";
import type { FaultKind } from "../../../cuj-v2/faults.js";
import { addDays } from "../rules/clock.js";
import { departureKey, indexOf } from "../rules/index-of.js";
import { NO_SALES, bucketSizes, capacityOf, seatedCount } from "../rules/inventory.js";
import { itinerariesOn } from "../rules/itineraries.js";
import { priceItinerary } from "../rules/pricing.js";
import type { AirFault, AirFaultAt, AirRole, AirRows, Departure, Flight, Planted, Trip } from "../types.js";
import { BOTH_WAYS, HUB } from "./network.js";

/**
 * What the generator arranges on purpose, after the loads are drawn: the situations hard journeys are written
 * against, and the declared faults. Each is a departure whose sold count is set, never a flight added or a rule
 * bent, and each is written down in `planted` so a reader of the rows can see what was arranged and why.
 * A departure is arranged once, and never one a persona is booked on or operations has touched (`used`).
 */
export interface Planter {
  rows: AirRows;
  rng: Rng;
  used: Set<string>;
  planted: Planted[];
}

const dayOf = (p: Planter, from: number, to: number) => addDays(p.rows.clock.today, int(p.rng, from, to));

function departureOf(p: Planter, flightNumber: string, date: string): Departure | undefined {
  return indexOf(p.rows).departure.get(departureKey(flightNumber, date));
}

/** Claims a departure for one arrangement; false when it does not run or is already spoken for. */
function claim(p: Planter, flightNumber: string, date: string): Departure | null {
  const key = departureKey(flightNumber, date);
  const departure = departureOf(p, flightNumber, date);
  if (!departure || p.used.has(key)) return null;
  p.used.add(key);
  return departure;
}

/** The economy sold count that leaves `left` seats in fare bucket `bucket` (0 the cheapest). */
function soldLeaving(p: Planter, flightNumber: string, bucket: number, left: number): number {
  const sizes = bucketSizes(p.rows, "economy", capacityOf(p.rows, flightNumber, "economy"));
  return sizes.slice(0, bucket + 1).reduce((a, b) => a + b, 0) - left;
}

/** Dates routes are not flown at all, decided before the departures are made: `${flightNumber}@${date}` for each flight left out. */
export function plannedOutages(rng: Rng, flights: readonly Flight[], today: string): { skipped: string[]; planted: Planted[] } {
  const skipped: string[] = [];
  const planted: Planted[] = [];
  const outage = (a: string, b: string, date: string, note: string) => {
    for (const f of flights.filter((x) => (x.origin === a && x.destination === b) || (x.origin === b && x.destination === a))) {
      skipped.push(`${f.flightNumber}@${date}`);
      planted.push({ kind: "no-service", flightNumber: f.flightNumber, date, note });
    }
  };
  // The hub's route to Karrow is the only way there from four cities: a day without it is a day with no service on four pairs.
  outage(HUB, "KRW", addDays(today, int(rng, 20, 50)), "no flights between Velmora and Karrow this day: nothing to Karrow but the Tessalind nonstop");
  // A nonstop off for a day while the connection still runs: the direct flight a traveller asks for is not there, and one stop is.
  for (const [a, b] of BOTH_WAYS) outage(a, b, addDays(today, int(rng, 9, 45)), `the ${a}–${b} nonstop does not run this day: the connection through the hub does`);
  return { skipped, planted };
}

/**
 * On each pair with both, days when every nonstop is in its dearest bucket and a connection's two flights are in
 * their cheapest, kept only where that makes the nonstop the dearer way (between two cities that are close to each
 * other and far from the hub, nothing does).
 */
function plantDearNonstops(p: Planter): void {
  const one = { adults: 1, children: 0, infants: 0 };
  for (const [n, [a, b]] of BOTH_WAYS.entries()) {
    for (let k = 0; k < 3; k++) {
      const [origin, destination] = (n + k) % 2 === 0 ? [a, b] : [b, a];
      for (let attempt = 0; attempt < 12; attempt++) {
        const date = dayOf(p, 9, 45);
        const all = itinerariesOn(p.rows, origin, destination, date);
        const nonstops = all.filter((it) => it.stops === 0);
        const connection = all.find((it) => it.stops === 1);
        const touched = [...nonstops, ...(connection ? [connection] : [])].flatMap((it) => it.flights.map((f) => departureOf(p, f.flightNumber, date)!));
        if (nonstops.length === 0 || !connection || touched.some((d) => p.used.has(departureKey(d.flightNumber, d.date)))) continue;
        const before = touched.map((d) => d.sold.economy);
        for (const it of nonstops) departureOf(p, it.flights[0]!.flightNumber, date)!.sold.economy = capacityOf(p.rows, it.flights[0]!.flightNumber, "economy") - int(p.rng, 4, 8);
        for (const f of connection.flights) departureOf(p, f.flightNumber, date)!.sold.economy = int(p.rng, 2, 9);
        const cheapestNonstop = Math.min(...nonstops.map((it) => priceItinerary(p.rows, it, "basic", one, NO_SALES).total));
        if (cheapestNonstop <= priceItinerary(p.rows, connection, "basic", one, NO_SALES).total) {
          for (const [i, d] of touched.entries()) d.sold.economy = before[i]!;
          continue;
        }
        for (const it of nonstops) {
          claim(p, it.flights[0]!.flightNumber, date);
          p.planted.push({ kind: "nonstop-dearer", flightNumber: it.flights[0]!.flightNumber, date, note: `the ${origin}–${destination} nonstop is nearly full: ${connection.id} through the hub is cheaper` });
        }
        for (const f of connection.flights) {
          claim(p, f.flightNumber, date);
          p.planted.push({ kind: "cheap-connection", flightNumber: f.flightNumber, date, note: `part of ${connection.id}, the cheap way from ${origin} to ${destination} this day` });
        }
        break;
      }
    }
  }
}

/** A nonstop of a route on a date in a range of days that nothing else has claimed. */
function freeNonstop(p: Planter, from: number, to: number, wanted: (f: Flight) => boolean = () => true): { flight: Flight; departure: Departure } | null {
  const flights = shuffle(p.rng, p.rows.flights.filter(wanted));
  for (let attempt = 0; attempt < 40; attempt++) {
    const flight = flights[attempt % flights.length];
    if (!flight) return null;
    const departure = claim(p, flight.flightNumber, dayOf(p, from, to));
    if (departure) return { flight, departure };
  }
  return null;
}

/** Departures with two seats left at their fare, and departures with none left at all: "2 left at this price" and "sold out". */
function plantScarcity(p: Planter): void {
  for (let i = 0; i < 6; i++) {
    const found = freeNonstop(p, 8, 40);
    if (!found) continue;
    const bucket = i % 3;
    found.departure.sold.economy = soldLeaving(p, found.flight.flightNumber, bucket, 2);
    p.planted.push({ kind: "scarce-fare", flightNumber: found.flight.flightNumber, date: found.departure.date, note: `2 seats left at the fare of bucket ${bucket + 1}: a party of three pays the next fare up` });
  }
  for (let i = 0; i < 4; i++) {
    const found = freeNonstop(p, 8, 30);
    if (!found) continue;
    found.departure.sold.economy = capacityOf(p.rows, found.flight.flightNumber, "economy");
    p.planted.push({ kind: "sold-out", flightNumber: found.flight.flightNumber, date: found.departure.date, note: "no economy seats left" });
  }
}

interface FaultPlan {
  key: string;
  kind: FaultKind;
  at: AirFaultAt;
  /** Seats that go when it strikes, and how many the departure has left at its fare (or in all) until then. */
  seats: number;
  code: string;
  note: (f: Flight, date: string) => string;
}

/**
 * The declared faults: three commits whose fare moves under them, three whose flight fills, and two answers that
 * fail once. A fault is a departure arranged to be on the edge (its last seats at a fare, its last seats of all)
 * and a key the site takes once per workspace; the seats go, and the commit's own checks then refuse it.
 */
const FAULT_PLANS: readonly FaultPlan[] = [
  { key: "book:price-changes:1", kind: "price-changes-on-commit", at: "book", seats: 2, code: "PRICE_CHANGED", note: (f, d) => `the last 2 seats at the quoted fare on ${f.flightNumber} on ${d} go as a booking of 1 or 2 is committed: the fare is the next bucket's` },
  { key: "book:price-changes:2", kind: "price-changes-on-commit", at: "book", seats: 1, code: "PRICE_CHANGED", note: (f, d) => `the last seat at the quoted fare on ${f.flightNumber} on ${d} goes as a booking of 1 is committed: the fare is the next bucket's` },
  { key: "change:price-changes:1", kind: "price-changes-on-commit", at: "change", seats: 2, code: "PRICE_CHANGED", note: (f, d) => `the last 2 seats at the quoted fare on ${f.flightNumber} on ${d} go as a change onto it is committed` },
  { key: "book:sold-out:1", kind: "sold-out-on-commit", at: "book", seats: 2, code: "SOLD_OUT", note: (f, d) => `the last 2 economy seats on ${f.flightNumber} on ${d} go as a booking is committed` },
  { key: "book:sold-out:2", kind: "sold-out-on-commit", at: "book", seats: 2, code: "SOLD_OUT", note: (f, d) => `the last 2 economy seats on ${f.flightNumber} on ${d} go as a booking is committed` },
  { key: "change:sold-out:1", kind: "sold-out-on-commit", at: "change", seats: 2, code: "SOLD_OUT", note: (f, d) => `the last 2 economy seats on ${f.flightNumber} on ${d} go as a change onto it is committed` },
  { key: "seat-map:fails-once:1", kind: "fails-once", at: "seat-map", seats: 0, code: "SEAT_MAP_UNAVAILABLE", note: (f, d) => `the seat map of ${f.flightNumber} on ${d} does not load the first time it is asked for` },
  { key: "book:fails-once:1", kind: "fails-once", at: "book", seats: 0, code: "TRY_AGAIN", note: (f, d) => `the first booking of ${f.flightNumber} on ${d} gets no answer from the booking system: the same call works when made again` },
];

/** The economy sold count that puts a departure on a fault's edge: its last seats of all, or its last seats in one of the cheaper buckets. */
function edgeFor(p: Planter, plan: FaultPlan, flightNumber: string, n: number): number | null {
  if (plan.kind === "sold-out-on-commit") return capacityOf(p.rows, flightNumber, "economy") - plan.seats;
  if (plan.kind === "price-changes-on-commit") return soldLeaving(p, flightNumber, n % 3, plan.seats);
  return null;
}

/**
 * A fault on a change sits on another flight of a route a persona with a changeable trip is booked on, a day or two
 * around their own: the flight they would move to. A fault on a booking sits on any nonstop a week or more out.
 */
function plantFaults(p: Planter, trips: readonly Trip[], roleOfEmail: ReadonlyMap<string, AirRole>): AirFault[] {
  const changeable = trips.filter((t) => t.status === "confirmed" && ["upcoming-flex", "upcoming-standard"].includes(roleOfEmail.get(t.email) ?? "") && t.itineraries[0]!.date > addDays(p.rows.clock.today, 3));
  const faults: AirFault[] = [];
  const met = new Set<string>();
  for (const [n, plan] of FAULT_PLANS.entries()) {
    let found: { flight: Flight; departure: Departure; tripId?: string } | null = null;
    if (plan.at === "change") {
      // Each change fault on a different persona's trip, so two journeys can each meet one.
      // And on a trip whose party the fault's seats can hold: a larger party could not be quoted onto the flight at all.
      for (const trip of shuffle(p.rng, changeable.filter((t) => seatedCount(t) <= plan.seats)).sort((a, b) => Number(met.has(a.id)) - Number(met.has(b.id)))) {
        const out = trip.itineraries[0]!;
        const options = [1, -1, 2, 0].flatMap((d) => itinerariesOn(p.rows, out.origin, out.destination, addDays(out.date, d)).filter((it) => it.stops === 0 && it.id !== out.itineraryId));
        const option = options.find((it) => !p.used.has(departureKey(it.flights[0]!.flightNumber, it.date)));
        const departure = option ? claim(p, option.flights[0]!.flightNumber, option.date) : null;
        if (option && departure) {
          found = { flight: option.flights[0]!, departure, tripId: trip.id };
          met.add(trip.id);
          break;
        }
      }
    }
    // The hub's own routes for bookings: every city has one, so a journey from anywhere can be written against it.
    found ??= freeNonstop(p, 8, 24, (f) => f.origin === HUB || f.destination === HUB);
    if (!found) continue;
    const edge = edgeFor(p, plan, found.flight.flightNumber, n);
    if (edge !== null) found.departure.sold.economy = edge;
    faults.push({ key: plan.key, kind: plan.kind, at: plan.at, flightNumber: found.flight.flightNumber, date: found.departure.date, cabin: "economy", seats: plan.seats, code: plan.code, note: plan.note(found.flight, found.departure.date), ...(found.tripId ? { tripId: found.tripId } : {}) });
    p.planted.push({ kind: `fault:${plan.kind}`, flightNumber: found.flight.flightNumber, date: found.departure.date, note: plan.note(found.flight, found.departure.date) });
  }
  return faults;
}

/** Arranges the situations and the faults, in a fixed order, and answers with the faults. */
export function plant(p: Planter, trips: readonly Trip[], roleOfEmail: ReadonlyMap<string, AirRole>): AirFault[] {
  const faults = plantFaults(p, trips, roleOfEmail);
  plantDearNonstops(p);
  plantScarcity(p);
  return faults;
}
