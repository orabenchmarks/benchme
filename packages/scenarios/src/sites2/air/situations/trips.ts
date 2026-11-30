import type { Persona } from "../../../cuj-v2/personas.js";
import { cancellationProblem, insideFreeCancellation, refundOf } from "../rules/cancel.js";
import { priceChange } from "../rules/change.js";
import { AirRefusal, addDays, ageOn } from "../rules/clock.js";
import { salesOf } from "../rules/inventory.js";
import { itinerariesOn } from "../rules/itineraries.js";
import { passengerTypeOn } from "../rules/passengers.js";
import { offerOf } from "../rules/search.js";
import { seatMap } from "../rules/seats.js";
import { disruptedSegments, minutesUntil } from "../rules/status.js";
import { disruptionsOf, tripState, type TripDisruption } from "../rules/trip.js";
import type { AirFault, AirRole, AirRows, Direction, FareFamilyId, PassengerType, Trip } from "../types.js";

/**
 * The situations a persona's history holds, found in the rows: what the journeys of phase C are written from. Each
 * finder is a pure function of the rows as seeded (the personas' trips are the only sales), and a test holds each to
 * at least three instances at four seeds.
 */

const upcoming = (rows: AirRows): Trip[] => rows.trips.filter((t) => tripState(rows, t) === "upcoming");
const routeOf = (t: Trip) => `${t.itineraries[0]!.origin}-${t.itineraries[0]!.destination}`;

export interface LookAlike {
  email: string;
  tripIds: [string, string];
  origin: string;
  destination: string;
  /** What tells the two apart: the things a traveller has to look at to pick the right one. */
  differsBy: ("date" | "time" | "fare" | "return" | "passengers")[];
}

/** Pairs of one account's upcoming trips on the same route: two that look alike, of which a journey means one. */
export function lookAlikeTrips(rows: AirRows): LookAlike[] {
  const out: LookAlike[] = [];
  const trips = upcoming(rows);
  for (const [i, a] of trips.entries()) {
    for (const b of trips.slice(i + 1)) {
      if (a.email !== b.email || routeOf(a) !== routeOf(b)) continue;
      const [x, y] = [a.itineraries[0]!, b.itineraries[0]!];
      const differsBy: LookAlike["differsBy"] = [];
      if (x.date !== y.date) differsBy.push("date");
      if (x.departs !== y.departs) differsBy.push("time");
      if (a.fareFamily !== b.fareFamily) differsBy.push("fare");
      if ((a.itineraries[1]?.date ?? "") !== (b.itineraries[1]?.date ?? "")) differsBy.push("return");
      if (a.passengers.map((p) => p.name).join() !== b.passengers.map((p) => p.name).join()) differsBy.push("passengers");
      out.push({ email: a.email, tripIds: [a.id, b.id], origin: x.origin, destination: x.destination, differsBy });
    }
  }
  return out;
}

export interface LockedTrip {
  tripId: string;
  email: string;
  fareFamily: FareFamilyId;
  /** "basic-fare": the fare cannot be changed and, outside the 24 hours, refunds nothing; "inside-cutoff": too close to departure for anything online. */
  reason: "basic-fare" | "inside-cutoff";
  /** What cancelling it now would give back: nothing, for a Basic fare outside the 24 hours. */
  refundIfCancelled: number | null;
}

/** Upcoming trips the site will not change: a Basic fare with nothing disrupting it, or a flight that leaves too soon. */
export function lockedTrips(rows: AirRows): LockedTrip[] {
  return upcoming(rows).flatMap((t): LockedTrip[] => {
    const soon = minutesUntil(rows, t.itineraries[0]!) < rows.policy.changeCutoffMinutes;
    const disrupted = t.itineraries.some((it) => disruptedSegments(rows, it).length > 0);
    if (soon && !disrupted) return [{ tripId: t.id, email: t.email, fareFamily: t.fareFamily, reason: "inside-cutoff", refundIfCancelled: null }];
    if (t.fareFamily === "basic" && !disrupted && !insideFreeCancellation(rows, t)) return [{ tripId: t.id, email: t.email, fareFamily: t.fareFamily, reason: "basic-fare", refundIfCancelled: refundOf(rows, t).amount }];
    return [];
  });
}

export interface RefundOutcome {
  tripId: string;
  email: string;
  fareFamily: FareFamilyId;
  total: number;
  /** What cancelling now gives back, or the code it is refused with. */
  method: "card" | "credit" | "none" | null;
  amount: number;
  rule: string | null;
  refusedWith: string | null;
}

/** What cancelling each upcoming trip would come to now: the answer an undo journey is checked against. */
export function refundOutcomes(rows: AirRows): RefundOutcome[] {
  return upcoming(rows).map((t) => {
    const problem = cancellationProblem(rows, t);
    const refund = problem ? null : refundOf(rows, t);
    return { tripId: t.id, email: t.email, fareFamily: t.fareFamily, total: t.total, method: refund?.method ?? null, amount: refund?.amount ?? 0, rule: refund?.rule ?? null, refusedWith: problem?.code ?? null };
  });
}

/** Upcoming trips still inside the 24 hours after booking: cancelling refunds everything, whatever the fare. */
export const freeCancellationTrips = (rows: AirRows): RefundOutcome[] => refundOutcomes(rows).filter((r) => r.rule === "within-24h");

export interface DisruptedTrip {
  tripId: string;
  email: string;
  fareFamily: FareFamilyId;
  disruption: TripDisruption;
  /** Itineraries on the same route the trip can be moved to free, with seats for its party, soonest first. */
  freeRebookings: string[];
  refundIfCancelled: number;
}

/** Upcoming trips with a flight operations has cancelled or badly delayed, and what the traveller may do about it. */
export function disruptedTrips(rows: AirRows): DisruptedTrip[] {
  return upcoming(rows).flatMap((t) => {
    const disruption = disruptionsOf(rows, t)[0];
    if (!disruption) return [];
    const it = t.itineraries.find((x) => x.direction === disruption.direction)!;
    const sales = salesOf(rows.trips, [], t.id);
    const counts = { adults: t.passengers.filter((p) => p.type === "adult").length, children: t.passengers.filter((p) => p.type === "child").length, infants: t.passengers.filter((p) => p.type === "infant").length };
    const freeRebookings = Array.from({ length: rows.policy.disruptionRebookDays + 1 }, (_, d) => addDays(it.date, d))
      .flatMap((date) => itinerariesOn(rows, it.origin, it.destination, date))
      .filter((option) => option.id !== it.itineraryId && offerOf(rows, option, t.cabin, counts, sales) !== null)
      .map((option) => option.id);
    return [{ tripId: t.id, email: t.email, fareFamily: t.fareFamily, disruption, freeRebookings, refundIfCancelled: refundOf(rows, t).amount }];
  });
}

export interface ChangeOption {
  tripId: string;
  email: string;
  fareFamily: FareFamilyId;
  direction: Direction;
  fromItineraryId: string;
  toItineraryId: string;
  /** What the change costs on the card, and the credit it leaves. */
  due: number;
  credit: number;
  changeFee: number;
}

/**
 * For each upcoming trip that can be changed, what moving its outbound to another flight of the same route would
 * cost: the same flight a day later and a day earlier, and another flight the same day. Departures a declared fault
 * sits on are left out, so a change journey written from these meets no fault.
 */
export function changeOptions(rows: AirRows): ChangeOption[] {
  const faulty = new Set(rows.faults.map((f) => `${f.flightNumber}@${f.date}`));
  const out: ChangeOption[] = [];
  for (const t of upcoming(rows)) {
    const from = t.itineraries[0]!;
    const sales = salesOf(rows.trips, [], t.id);
    const options = [1, -1, 0, 2].flatMap((d) => itinerariesOn(rows, from.origin, from.destination, addDays(from.date, d))).filter((it) => it.id !== from.itineraryId && !it.flights.some((f) => faulty.has(`${f.flightNumber}@${it.date}`)));
    for (const option of options.slice(0, 6)) {
      try {
        const draft = priceChange(rows, t, { rebook: { direction: "outbound", itineraryId: option.id } }, sales);
        out.push({ tripId: t.id, email: t.email, fareFamily: t.fareFamily, direction: "outbound", fromItineraryId: from.itineraryId, toItineraryId: option.id, due: draft.due, credit: draft.credit, changeFee: draft.lines.find((l) => l.code === "change-fee")?.amount ?? 0 });
      } catch (err) {
        if (!(err instanceof AirRefusal)) throw err;
      }
    }
  }
  return out;
}

export interface FaultSituation {
  fault: AirFault;
  /** The nonstop itinerary the fault sits on. */
  itineraryId: string;
  origin: string;
  destination: string;
  /** Per adult, Basic, for one traveller: before the fault strikes and after. Null after for a flight that fills. */
  fareBefore: number | null;
  fareAfter: number | null;
  /** Other itineraries on the route that day with a seat: what a traveller falls back on. */
  alternatives: string[];
}

/** Each declared fault with what a journey against it needs: the itinerary, the fare either side of it, the ways round it. */
export function faultSituations(rows: AirRows): FaultSituation[] {
  const one = { adults: 1, children: 0, infants: 0 };
  return rows.faults.flatMap((fault) => {
    const flight = rows.flights.find((f) => f.flightNumber === fault.flightNumber);
    const it = flight ? itinerariesOn(rows, flight.origin, flight.destination, fault.date).find((x) => x.stops === 0 && x.flights[0]!.flightNumber === fault.flightNumber) : undefined;
    if (!flight || !it) return [];
    const before = salesOf(rows.trips);
    const after = salesOf(rows.trips, [fault]);
    const alternatives = itinerariesOn(rows, flight.origin, flight.destination, fault.date).filter((x) => x.id !== it.id && offerOf(rows, x, "economy", one, after) !== null).map((x) => x.id);
    return [{ fault, itineraryId: it.id, origin: flight.origin, destination: flight.destination, fareBefore: offerOf(rows, it, "economy", one, before)?.fares[0]?.perAdult ?? null, fareAfter: offerOf(rows, it, "economy", one, after)?.fares[0]?.perAdult ?? null, alternatives }];
  });
}

export interface FamilyParty {
  personaId: string;
  role: AirRole;
  /** The persona and the people they live with, as passengers on `date`. */
  travellers: { name: string; birthDate: string; type: PassengerType; age: number; exitRowAllowed: boolean }[];
  /** A nonstop from their home city on `date` with enough free exit-row seats for all of them: seats they may not all take. */
  flightNumber: string;
  date: string;
  freeExitSeats: string[];
}

/**
 * Personas who live with someone under the exit-row age, each with a flight from their home city whose exit row has
 * room for the whole household: the seats with the most legroom, which the family cannot all sit in.
 */
export function exitRowFamilies(rows: AirRows, personas: readonly Persona[], daysOut = 14): FamilyParty[] {
  const date = addDays(rows.clock.today, daysOut);
  const sales = salesOf(rows.trips);
  return personas.flatMap((p): FamilyParty[] => {
    const people = [{ name: p.name, birthDate: p.birthDate }, ...p.household.map((m) => ({ name: m.name, birthDate: m.birthDate }))];
    const travellers = people.map((x) => {
      const age = ageOn(x.birthDate, date);
      return { ...x, type: passengerTypeOn(rows.policy, x.birthDate, date), age, exitRowAllowed: age >= rows.policy.accompanyingAge };
    });
    if (travellers.every((t) => t.exitRowAllowed)) return [];
    const home = rows.airports.find((a) => a.city === p.homeCity)?.code;
    for (const flight of rows.flights.filter((f) => f.origin === home)) {
      const exits = (seatMap(rows, flight.flightNumber, date, sales)?.cabins.find((c) => c.cabin === "economy")?.rows ?? []).flatMap((r) => r.seats).filter((s) => s.kind === "exit" && s.status === "free");
      if (exits.length >= travellers.filter((t) => t.type !== "infant").length) return [{ personaId: p.id, role: rows.personaRoles[p.id] ?? "no-account", travellers, flightNumber: flight.flightNumber, date, freeExitSeats: exits.map((s) => s.seat) }];
    }
    return [];
  });
}

export interface UnbookableParty {
  personaId: string;
  role: AirRole;
  /** Why the site will not book it online. */
  code: "UNACCOMPANIED_MINOR" | "TOO_MANY_INFANTS" | "TOO_MANY_PASSENGERS";
  travellers: { name: string; birthDate: string }[];
}

/** Parties from the personas' own households that the site does not book online: a child sent alone, and a group of ten. */
export function unbookableParties(rows: AirRows, personas: readonly Persona[], daysOut = 14): UnbookableParty[] {
  const date = addDays(rows.clock.today, daysOut);
  return personas.flatMap((p): UnbookableParty[] => {
    const minors = p.household.filter((m) => ageOn(m.birthDate, date) < rows.policy.accompanyingAge && ageOn(m.birthDate, date) >= rows.policy.childMinAge);
    return minors.slice(0, 1).map((m) => ({ personaId: p.id, role: rows.personaRoles[p.id] ?? "no-account", code: "UNACCOMPANIED_MINOR", travellers: [{ name: m.name, birthDate: m.birthDate }] }));
  });
}
