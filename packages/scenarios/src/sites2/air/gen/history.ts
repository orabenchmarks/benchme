import type { Persona } from "../../../cuj-v2/personas.js";
import { int, pick, shuffle, type Rng } from "../../../prng.js";
import { paidFor } from "../rules/cancel.js";
import { addDays, dollars, isoOf, minutesOf, momentOf, momentOfIso } from "../rules/clock.js";
import { fareFamilyOf } from "../rules/families.js";
import { seatedCount } from "../rules/inventory.js";
import type { Itinerary } from "../rules/itineraries.js";
import type { PassengerInput } from "../rules/passengers.js";
import type { AirRole, AirRows, ExtraId, FareFamilyId, Operation, TravelCredit, Trip } from "../types.js";
import { household, self, type Booker } from "./booker.js";

/** What a role's history is written with. */
export interface HistoryContext {
  rows: AirRows;
  rng: Rng;
  booker: Booker;
  credits: TravelCredit[];
  /** Operations the histories ask for: a disrupted persona's flight, cancelled or badly delayed. */
  operations: Operation[];
}

interface Plan {
  family: FareFamilyId;
  /** Days from today to the outbound: a range to draw from. Negative for a trip already flown. */
  out: readonly [number, number];
  /** Nights away for a round trip; absent for one way. */
  nights?: readonly [number, number];
  travellers: readonly PassengerInput[];
  bookedHoursAgo: number;
  chooseSeats?: boolean;
  extras?: readonly ExtraId[];
  /** Fixes the destination (an airport code); drawn when absent. */
  destination?: string;
  wanted?: (it: Itinerary) => boolean;
}

const DAY = 24;

/** Books one trip from the persona's home city to somewhere else, trying other days and places until the rules take it. */
function trip(ctx: HistoryContext, persona: Persona, plan: Plan): Trip | null {
  const { rows, rng, booker } = ctx;
  const home = booker.codeOf(persona.homeCity);
  const elsewhere = shuffle(rng, rows.airports.map((a) => a.code).filter((code) => code !== home));
  for (let attempt = 0; attempt < 12; attempt++) {
    const destination = plan.destination ?? elsewhere[attempt % elsewhere.length]!;
    const from = addDays(rows.clock.today, int(rng, plan.out[0], plan.out[1]));
    const outbound = booker.firstFlown(home, destination, from, 6, plan.wanted);
    if (!outbound) continue;
    const back = plan.nights ? booker.firstFlown(destination, home, addDays(outbound.date, int(rng, plan.nights[0], plan.nights[1])), 6) : undefined;
    if (plan.nights && !back) continue;
    // A trip planned as flown must be flown whole: the way back has landed before today.
    if (plan.out[1] < 0 && (back ?? outbound).date >= rows.clock.today) continue;
    const booked = booker.book({ persona, travellers: plan.travellers, outbound, back, fareFamily: plan.family, bookedHoursAgo: plan.bookedHoursAgo, ...(plan.chooseSeats ? { chooseSeats: true } : {}), ...(plan.extras ? { extras: plan.extras } : {}) });
    if (booked) return booked;
  }
  return null;
}

/** A trip flown in the last weeks, booked two to three weeks before it. */
function flown(ctx: HistoryContext, persona: Persona, family: FareFamilyId, round: boolean): Trip | null {
  const out: [number, number] = round ? [-40, -12] : [-40, -4];
  const daysAgo = -out[0] + int(ctx.rng, 14, 21);
  return trip(ctx, persona, { family, out, ...(round ? { nights: [2, 5] as const } : {}), travellers: [self(persona)], bookedHoursAgo: daysAgo * DAY, chooseSeats: family !== "basic" });
}

/** The people of a household who would come on a family trip: the partner and the children. */
const family = (p: Persona): PassengerInput[] => [self(p, 1), ...household(p, "partner"), ...household(p, "child")];
const couple = (p: Persona): PassengerInput[] => [self(p), ...household(p, "partner").slice(0, 1)];

function credit(ctx: HistoryContext, persona: Persona, amount: number, reason: string, tripId: string | null, daysAgo: number): void {
  const id = `TC-${String(ctx.credits.length + 1).padStart(4, "0")}`;
  ctx.credits.push({ id, email: persona.email, amount, remaining: amount, reason, tripId, issuedAt: isoOf(momentOfIso(ctx.rows.clock.now) - daysAgo * DAY * 60) });
}

/** Marks a flight of a booked trip as one operations has cancelled or badly delayed. */
function disrupt(ctx: HistoryContext, booked: Trip | null, status: "cancelled" | "delayed"): void {
  const segment = booked?.itineraries[0]?.segments[0];
  if (!segment) return;
  const reason = pick(ctx.rng, status === "cancelled" ? CANCEL_REASONS : DELAY_REASONS);
  ctx.operations.push({ flightNumber: segment.flightNumber, date: segment.date, status, delayMinutes: status === "cancelled" ? 0 : int(ctx.rng, 37, 48) * 5, reason });
}

export const CANCEL_REASONS = ["Aircraft out of service for a technical inspection", "Crew unavailable", "Airport closed by fog"] as const;
export const DELAY_REASONS = ["Aircraft arriving late from its previous flight", "Air traffic restrictions", "Waiting for a replacement aircraft"] as const;

/**
 * What each role's history is, by role. Registry, not a switch: a role added to the plan gets its history here, and
 * a role with none (`clean`, `no-account`) has no entry. `nth` is the persona's place among those of the role, in id
 * order, so the variants of a role are spread the same way at every seed.
 */
export const ROLE_HISTORIES: Readonly<Partial<Record<AirRole, (ctx: HistoryContext, persona: Persona, nth: number) => void>>> = {
  past(ctx, p) {
    flown(ctx, p, "standard", true);
    flown(ctx, p, "basic", false);
    // And one they cancelled: a Standard fare, outside the 24 hours, so it came back as travel credit less the fee.
    const dropped = trip(ctx, p, { family: "standard", out: [-20, -6], travellers: [self(p)], bookedHoursAgo: 45 * DAY });
    if (!dropped) return;
    const refund = fareFamilyOf("standard").refund(ctx.rows.policy, seatedCount(dropped), paidFor(dropped));
    dropped.status = "cancelled";
    dropped.cancelledAt = isoOf(momentOfIso(dropped.bookedAt) + 9 * DAY * 60);
    dropped.refund = { method: "credit", amount: dollars(refund.amount), rule: "fare-rules", toCard: 0, toCredit: dollars(refund.amount) };
    dropped.version += 1;
    credit(ctx, p, dollars(refund.amount), `Cancelled trip ${dropped.id}`, dropped.id, 36);
  },
  tier(ctx, p, nth) {
    const fares: FareFamilyId[] = ["flex", "standard", "business"];
    for (let i = 0; i < 3; i++) flown(ctx, p, fares[(nth + i) % fares.length]!, i !== 1);
    // Two of the three hold a goodwill credit from a delay: a total that takes a credit off needs one to take.
    if (nth < 2) credit(ctx, p, nth === 0 ? 60 : 35, "Goodwill for a delayed flight", null, 20 + nth * 9);
  },
  "upcoming-flex"(ctx, p, nth) {
    // The second was booked this morning: inside the 24 hours, though for a Flex fare the window changes nothing.
    trip(ctx, p, { family: "flex", out: [8, 30], ...(nth === 0 ? { nights: [2, 5] as const } : {}), travellers: nth === 0 ? couple(p) : [self(p, 1)], bookedHoursAgo: nth === 0 ? int(ctx.rng, 6, 9) * DAY : 5, chooseSeats: true });
    if (nth === 0) flown(ctx, p, "flex", false);
  },
  "upcoming-standard"(ctx, p, nth) {
    const whole = p.household.some((m) => m.relation === "child");
    trip(ctx, p, { family: "standard", out: [6, 35], ...(nth !== 2 ? { nights: [2, 6] as const } : {}), travellers: whole ? family(p) : [self(p, nth === 0 ? 1 : 0)], bookedHoursAgo: int(ctx.rng, 4, 25) * DAY, chooseSeats: nth !== 2 });
    if (nth === 0) flown(ctx, p, "standard", true);
  },
  "upcoming-basic"(ctx, p, nth) {
    trip(ctx, p, { family: "basic", out: [5, 30], ...(nth === 1 ? { nights: [3, 6] as const } : {}), travellers: nth === 1 ? couple(p).map((t, i) => (i === 0 ? { ...t, checkedBags: 1 } : t)) : [self(p)], bookedHoursAgo: (nth === 0 ? 5 : 12) * DAY });
  },
  "upcoming-fresh"(ctx, p, nth) {
    // Booked within the last day: whatever the fare, cancelling now refunds everything.
    trip(ctx, p, { family: nth === 0 ? "basic" : "standard", out: [10, 40], ...(nth === 1 ? { nights: [2, 4] as const } : {}), travellers: [self(p)], bookedHoursAgo: nth === 0 ? int(ctx.rng, 3, 8) : int(ctx.rng, 10, 18), chooseSeats: nth === 1 });
  },
  twins(ctx, p, nth) {
    TWIN_VARIANTS[nth % TWIN_VARIANTS.length]!(ctx, p);
  },
  disrupted(ctx, p, nth) {
    const fares: FareFamilyId[] = ["basic", "standard", "flex"];
    const fare = fares[nth % fares.length]!;
    // A delay is given to a flight that leaves by mid-afternoon, so the delayed departure is still the same day.
    const early = (it: Itinerary) => it.departs <= "15:00";
    const booked = trip(ctx, p, { family: fare, out: [1, 3], ...(nth % 3 === 2 ? { nights: [3, 5] as const } : {}), travellers: [self(p)], bookedHoursAgo: int(ctx.rng, 8, 20) * DAY, chooseSeats: fare !== "basic", ...(nth % 3 === 1 ? { wanted: early } : {}) });
    disrupt(ctx, booked, nth % 3 === 1 ? "delayed" : "cancelled");
  },
  imminent(ctx, p) {
    // A flight that leaves inside the two hours before which nothing can be changed online, even on a Flex fare.
    const now = momentOfIso(ctx.rows.clock.now);
    const soon = (it: Itinerary) => {
      const until = momentOf(it.date, it.departs) - now;
      return until >= 25 && until <= ctx.rows.policy.changeCutoffMinutes - 10 && minutesOf(it.departs) > 0;
    };
    const home = ctx.booker.codeOf(p.homeCity);
    const others = shuffle(ctx.rng, ctx.rows.airports.map((a) => a.code).filter((code) => code !== home));
    // From home if a flight leaves then; else the flight home; else any flight that does: someone is always about to board.
    const pairs = [...others.map((d) => [home, d] as const), ...others.map((o) => [o, home] as const), ...others.flatMap((o) => others.filter((d) => d !== o).map((d) => [o, d] as const))];
    for (const [origin, destination] of pairs) {
      const outbound = ctx.booker.itinerary(origin, destination, ctx.rows.clock.today, soon);
      if (outbound && ctx.booker.book({ persona: p, travellers: [self(p)], outbound, fareFamily: "flex", bookedHoursAgo: 10 * DAY, chooseSeats: true })) return;
    }
  },
};

/** The look-alike pairs: two trips on one route that differ by one thing a traveller has to look for. */
const TWIN_VARIANTS: readonly ((ctx: HistoryContext, p: Persona) => void)[] = [
  // The same flight a week apart.
  (ctx, p) => {
    const first = trip(ctx, p, { family: "standard", out: [9, 16], travellers: [self(p)], bookedHoursAgo: 20 * DAY, chooseSeats: true, wanted: (it) => it.stops === 0 });
    if (!first) return;
    const flight = first.itineraries[0]!.segments[0]!.flightNumber;
    const again = ctx.booker.firstFlown(first.itineraries[0]!.origin, first.itineraries[0]!.destination, addDays(first.itineraries[0]!.date, 7), 1, (it) => it.flights[0]!.flightNumber === flight);
    if (again) ctx.booker.book({ persona: p, travellers: [self(p)], outbound: again, fareFamily: "standard", bookedHoursAgo: 20 * DAY, chooseSeats: true });
  },
  // The same day, booked twice: a morning flight on a Flex fare and a later one on Basic.
  (ctx, p) => {
    const first = trip(ctx, p, { family: "flex", out: [7, 21], travellers: [self(p)], bookedHoursAgo: 6 * DAY, chooseSeats: true, wanted: (it) => it.stops === 0 && it.departs < "12:00" });
    if (!first) return;
    const it = first.itineraries[0]!;
    const later = ctx.booker.itinerary(it.origin, it.destination, it.date, (x) => x.stops === 0 && x.departs > it.departs);
    if (later) ctx.booker.book({ persona: p, travellers: [self(p)], outbound: later, fareFamily: "basic", bookedHoursAgo: 4 * DAY });
  },
  // Two round trips to the same city, a fortnight apart.
  (ctx, p) => {
    const first = trip(ctx, p, { family: "standard", out: [8, 14], nights: [2, 3], travellers: couple(p), bookedHoursAgo: 15 * DAY, chooseSeats: true });
    if (!first) return;
    const out = first.itineraries[0]!;
    trip(ctx, p, { family: "standard", out: [22, 26], nights: [2, 3], travellers: couple(p), bookedHoursAgo: 15 * DAY, chooseSeats: true, destination: out.destination });
  },
];
