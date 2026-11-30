import type { Persona } from "../../../cuj-v2/personas.js";
import { int, pick, type Rng } from "../../../prng.js";
import { AirRefusal, addDays, isoOf, momentOfIso } from "../rules/clock.js";
import { airportOf } from "../rules/index-of.js";
import { salesOf } from "../rules/inventory.js";
import { itinerariesOn, type Itinerary } from "../rules/itineraries.js";
import { passengerTypeOn, type PassengerInput } from "../rules/passengers.js";
import { priceTrip, tripOf } from "../rules/quote.js";
import { seatMap } from "../rules/seats.js";
import type { AirRows, ExtraId, FareFamilyId, LoyaltyMember, Trip } from "../types.js";

/** A charge the site is seeded with: what a persona's trip was paid with, so a cancellation has a card to refund. */
export interface SeededCharge {
  /** "ch_seed_<trip id>" */
  id: string;
  email: string;
  amount: number;
  memo: string;
  personaId: string;
  /** The persona's card it was paid with: their first good one. */
  cardId: string;
  tripId: string;
}

const LOCATOR = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
/** A booking reference from a number: six letters and digits, none easy to misread, and no two numbers the same one. */
export function locator(n: number, salt = 0): string {
  // Multiplying by an odd number is a bijection on the low 30 bits (six characters of five), so distinct numbers give distinct references.
  let x = (Math.imul(n + 1, 0x9e3779b1) ^ Math.imul(salt + 1, 0x85ebca6b)) & 0x3fffffff;
  let out = "";
  for (let i = 0; i < 6; i++) {
    out += LOCATOR[x & 31];
    x >>>= 5;
  }
  return out;
}

export interface TripSpec {
  persona: Persona;
  travellers: readonly PassengerInput[];
  outbound: Itinerary;
  back?: Itinerary | undefined;
  fareFamily: FareFamilyId;
  /** Hours before the scenario's now that it was booked. */
  bookedHoursAgo: number;
  extras?: readonly ExtraId[];
  /** Whether seats are chosen: the first free plain ones in a row together, where there are any. */
  chooseSeats?: boolean;
}

/**
 * Books the personas' history through the site's own rules, one trip after another, each seeing the seats the
 * earlier ones took. A trip is priced as the site would price it; only the checks of what can be sold today are
 * left out, since these trips were booked before today.
 */
export class Booker {
  readonly trips: Trip[] = [];
  readonly charges: SeededCharge[] = [];
  private n = 0;

  private rng: Rng = () => 0;

  constructor(
    private readonly rows: AirRows,
    private readonly salt: number,
    private readonly members: ReadonlyMap<string, LoyaltyMember>,
  ) {}

  /** The stream the next trips draw from: each persona's history has its own, so one persona's trips do not move another's. */
  drawFrom(rng: Rng): this {
    this.rng = rng;
    return this;
  }

  /** The airport code of a city. */
  codeOf(city: string): string {
    return airportOf(this.rows, city)!.code;
  }

  /** An itinerary between two airports on a date, a nonstop where there is one; undefined when the route is not flown that day. */
  itinerary(origin: string, destination: string, date: string, wanted: (it: Itinerary) => boolean = () => true): Itinerary | undefined {
    const all = itinerariesOn(this.rows, origin, destination, date).filter(wanted);
    const nonstop = all.filter((it) => it.stops === 0);
    return nonstop.length > 0 ? pick(this.rng, nonstop) : all[0];
  }

  /** The first date from `from` on, within `tries` days, that the route is flown, with its itinerary. */
  firstFlown(origin: string, destination: string, from: string, tries = 10, wanted: (it: Itinerary) => boolean = () => true): Itinerary | undefined {
    for (let d = 0; d < tries; d++) {
      const found = this.itinerary(origin, destination, addDays(from, d), wanted);
      if (found) return found;
    }
    return undefined;
  }

  /** Free plain seats for a party on a flight: side by side where a row has enough, else the first free ones. */
  private seatsFor(flightNumber: string, date: string, cabin: string, count: number): string[] {
    const map = seatMap(this.rows, flightNumber, date, salesOf(this.trips));
    const rows = map?.cabins.find((c) => c.cabin === cabin)?.rows ?? [];
    const plain = (kind: string) => kind === "standard" || kind === "business";
    const free = rows.map((r) => r.seats.filter((s) => s.status === "free" && plain(s.kind)).map((s) => s.seat));
    return (free.find((r) => r.length >= count) ?? free.flat()).slice(0, count);
  }

  /** Books a trip, or returns null where the rules refuse it (a full flight): the caller tries another day. */
  book(spec: TripSpec): Trip | null {
    const cabin = spec.fareFamily === "business" ? "business" : "economy";
    const hasSeat = (t: PassengerInput) => passengerTypeOn(this.rows.policy, t.birthDate, spec.outbound.date) !== "infant";
    const seated = spec.travellers.filter(hasSeat).length;
    const flights = [spec.outbound, ...(spec.back ? [spec.back] : [])].flatMap((it) => it.flights.map((f) => ({ flightNumber: f.flightNumber, date: it.date })));
    const seats = spec.chooseSeats ? flights.map((f) => ({ ...f, seats: this.seatsFor(f.flightNumber, f.date, cabin, seated) })) : [];
    let next = 0;
    const passengers = spec.travellers.map((t) => {
      // A lap infant has no seat: only those old enough for one take the next of the row.
      const mine = hasSeat(t) ? next++ : -1;
      return { ...t, seats: mine < 0 ? [] : seats.filter((f) => f.seats[mine]).map((f) => ({ flightNumber: f.flightNumber, seat: f.seats[mine]! })) };
    });
    try {
      const draft = priceTrip(
        this.rows,
        { outboundItineraryId: spec.outbound.id, returnItineraryId: spec.back?.id, fareFamily: spec.fareFamily, passengers, extras: spec.extras ?? [] },
        { sales: salesOf(this.trips), member: this.members.get(spec.persona.email) ?? null, creditBalance: 0 },
        { history: true },
      );
      const id = locator(++this.n, this.salt);
      const chargeId = `ch_seed_${id.toLowerCase()}`;
      const trip = tripOf(draft, { id, email: spec.persona.email, bookedAt: isoOf(momentOfIso(this.rows.clock.now) - Math.round(spec.bookedHoursAgo * 60)), chargeId });
      this.trips.push(trip);
      const card = spec.persona.cards.find((c) => c.behaviour === "ok")!;
      this.charges.push({ id: chargeId, email: spec.persona.email, amount: draft.due, memo: `Trip ${id}`, personaId: spec.persona.id, cardId: card.id, tripId: id });
      return trip;
    } catch (err) {
      if (err instanceof AirRefusal) return null;
      throw err;
    }
  }

  /** A number of hours ago between two bounds, in whole hours. */
  hoursAgo(min: number, max: number): number {
    return int(this.rng, min, max);
  }
}

/** A persona as a passenger, and the people they live with as passengers. */
export const self = (p: Persona, checkedBags = 0): PassengerInput => ({ name: p.name, birthDate: p.birthDate, checkedBags });
export const household = (p: Persona, relation: string): PassengerInput[] => p.household.filter((m) => m.relation === relation).map((m) => ({ name: m.name, birthDate: m.birthDate }));
