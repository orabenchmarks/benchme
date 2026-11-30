import type { Persona } from "../../../cuj-v2/personas.js";
import { int, pick, shuffle, type Rng } from "../../../prng.js";
import { addDays, type Clock } from "../rules/clock.js";
import type { DepositRule, TablesRole } from "../types.js";
import type { Booker } from "./booker.js";
import type { Plan } from "./plants.js";
import type { Draft } from "./restaurants.js";
import { personasIn } from "./roles.js";
import { setDeposit } from "./tune.js";

/**
 * What each role's history is, persona by persona (the k-th persona of a role, in id order, gets the k-th variant).
 * A registry: a role is added by adding its planter here and its count in ./roles.ts.
 */
type Planter = (persona: Persona, k: number, tools: Tools) => void;
interface Tools {
  rng: Rng;
  clock: Clock;
  booker: Booker;
  plan: Plan;
  drafts: readonly Draft[];
}

const partyRule = (r: Draft): Extract<DepositRule, { trigger: "party-size" }> | undefined => r.policy.deposits.find((d): d is Extract<DepositRule, { trigger: "party-size" }> => d.trigger === "party-size" && d.minParty >= 4);
const primeRule = (r: Draft): DepositRule | undefined => r.policy.deposits.find((d) => d.trigger === "prime-time");
const askParty = (r: Draft) => setDeposit(r, "party-size", { trigger: "party-size", minParty: Math.min(6, r.policy.maxOnlineParty), perPerson: 15 });
const askPrime = (r: Draft) => setDeposit(r, "prime-time", { trigger: "prime-time", days: ["friday", "saturday"], from: "19:00", to: "20:30", perPerson: 15 });
const dinesOn = (r: Draft, day: "monday") => r.hours[day].dinner !== null;
/** Weekday evenings two to four weeks out: far outside every cancellation window, and never a prime-time slot. */
const MIDWEEK = [8, 9, 10, 15, 16, 17, 22, 23, 24];
const anywhere = () => true;
const noFix = () => undefined;

/** A few visits before the workspace opened, at restaurants near home: what an account that has been used looks like. */
function visits(persona: Persona, n: number, { rng, booker, drafts, plan }: Tools): void {
  const near = shuffle(rng, drafts.filter((r) => r.city === persona.homeCity && !plan.faulty.has(r.id)));
  for (let i = 0; i < n; i++) {
    const r = near[i % Math.min(near.length, 5)] as Draft;
    const status = i === 3 ? "cancelled" : i === 8 ? "no-show" : "completed";
    booker.past(persona, r, 6 + i * int(rng, 6, 9), pick(rng, ["19:00", "19:30", "20:00"]), int(rng, 2, 4), status);
  }
}

export const ROLE_PLANTERS: Readonly<Record<Exclude<TablesRole, "clean" | "no-account">, Planter>> = {
  // Nothing upcoming: a long history (longer than one page of a list) for the first, a short one for the others.
  past: (p, k, t) => visits(p, k === 0 ? 14 : 3 + k, t),

  // A table for two, midweek, weeks away: no deposit, free to change or cancel.
  "upcoming-free": (p, k, t) => {
    const r = t.booker.host(p, anywhere, noFix);
    t.booker.upcoming(p, r, { date: t.booker.freeDate(r, MIDWEEK), time: pick(t.rng, ["19:00", "19:30", "20:00"]), partySize: 2 + (k % 2) });
    if (k > 0) visits(p, k, t);
  },

  // No deposit now, and one change away from one: a guest short of the party-size rule, or a Thursday next to a prime-time Friday.
  "upcoming-near-deposit": (p, k, t) => {
    if (k === 1) {
      const weeks = [[10, 11], [17, 18], [24, 25]];
      const r = t.booker.host(p, (x) => !!primeRule(x) && weeks.some((w) => w.every((n) => t.booker.isFree(x, addDays(t.clock.today, n)))), (x) => (askPrime(x), t.booker.openFor(x, "thursday")));
      const [thursday, friday] = t.booker.freeDates(r, weeks) as [string, string];
      t.booker.upcoming(p, r, { date: thursday, time: "19:30", partySize: 2 });
      // The Friday after is empty too: the move is there to make, and it carries the prime-time deposit.
      t.booker.empty(r, friday);
      return;
    }
    const r = t.booker.host(p, (x) => !!partyRule(x), askParty);
    t.booker.upcoming(p, r, { date: t.booker.freeDate(r, MIDWEEK), time: "19:00", partySize: (partyRule(r)?.minParty ?? 6) - 1 });
  },

  // A deposit paid on a table weeks away: cancelling gives it all back.
  "upcoming-deposit": (p, k, t) => {
    if (k === 1) {
      const r = t.booker.host(p, (x) => !!primeRule(x), askPrime);
      t.booker.upcoming(p, r, { date: t.booker.freeDate(r, [11, 18, 25]), time: "20:00", partySize: 2, occasion: "anniversary" });
      return;
    }
    const r = t.booker.host(p, (x) => !!partyRule(x), askParty);
    t.booker.upcoming(p, r, { date: t.booker.freeDate(r, MIDWEEK), time: "19:30", partySize: partyRule(r)?.minParty ?? 6, occasion: k === 0 ? "birthday" : "celebration" });
    if (k === 2) visits(p, 2, t);
  },

  // A deposit paid on a table tonight: inside every window. The first cannot be changed at all, the second only with nothing given back.
  "upcoming-inside-window": (p, k, t) => {
    const r = t.booker.host(p, (x) => !!partyRule(x) && dinesOn(x, "monday"), (x) => (askParty(x), t.booker.openFor(x, "monday")));
    if (k < 2) r.policy.changes.insideWindow = k === 0 ? "refused" : "no-refund";
    t.booker.upcoming(p, r, { date: t.clock.today, time: "19:30", partySize: partyRule(r)?.minParty ?? 6 });
  },

  // Two bookings that look alike. First: one restaurant, the same table a week apart. Second: the same, on prime-time
  // Fridays, each with its deposit. Third: one evening, two restaurants in one city, half an hour apart.
  twins: (p, k, t) => {
    if (k === 2) {
      const evenings = [12, 19, 26, 13, 20].map((n) => addDays(t.clock.today, n));
      const first = t.booker.host(p, (x) => evenings.some((d) => t.booker.isFree(x, d)), noFix);
      const shared = (x: Draft) => evenings.find((d) => t.booker.isFree(first, d) && t.booker.isFree(x, d));
      const second = t.booker.host({ ...p, homeCity: first.city }, (x) => x.city === first.city && !!shared(x), noFix);
      const date = shared(second) ?? evenings.find((d) => t.booker.isFree(first, d)) ?? (evenings[0] as string);
      t.booker.upcoming(p, first, { date, time: "19:00", partySize: 2 });
      t.booker.upcoming(p, second, { date: t.booker.isFree(second, date) ? date : t.booker.freeDate(second, [12, 19, 26, 13, 20, 14, 21]), time: "19:30", partySize: 2 });
      return;
    }
    const days = k === 1 ? [11, 18] : [10, 17];
    const free = (x: Draft) => days.every((n) => t.booker.isFree(x, addDays(t.clock.today, n)));
    const r = k === 1 ? t.booker.host(p, (x) => !!primeRule(x) && free(x), askPrime) : t.booker.host(p, free, (x) => t.booker.openFor(x, "thursday"));
    for (const n of days) t.booker.upcoming(p, r, { date: addDays(t.clock.today, n), time: "19:30", partySize: k === 1 ? 2 : 4 });
    if (k === 0) t.booker.past(p, r, 18, "19:30", 4, "completed");
  },

  // A prepaid tasting menu. First: weeks away, refundable. Second: tomorrow, with the pairing, inside its own window.
  tasting: (p, k, t) => {
    const r = t.plan.tastingHosts[k % t.plan.tastingHosts.length] as Draft;
    const menu = r.setMenus[0];
    if (!menu) throw new Error(`${r.id} was to host a tasting menu and has none`);
    const date = k === 0 ? t.booker.freeDate(r, [15, 16, 17, 22, 23]) : addDays(t.clock.today, 1);
    t.booker.upcoming(p, r, { date, time: menu.seatings[0] as string, partySize: 2, area: menu.area, menuId: menu.id, pairing: k === 1, occasion: k === 0 ? "anniversary" : "date-night" });
  },

  // In line for a full house. First: two guests ahead. Second: next in line, with others behind.
  waitlisted: (p, k, t) => {
    const full = t.plan.full[k % t.plan.full.length];
    if (!full) throw new Error("no full evening to wait for");
    if (k === 0) for (const party of [2, 4]) t.booker.wait(full.r, full.date, "19:30", party, null);
    t.booker.wait(full.r, full.date, "19:30", 2, p.email);
    for (const party of [2, 3]) t.booker.wait(full.r, full.date, k === 0 ? "20:00" : "19:30", party, null);
  },
};

/** Gives every persona with a history its rows. */
export function plantHistories(personas: readonly Persona[], roles: Readonly<Record<string, TablesRole>>, tools: Tools): void {
  for (const [role, planter] of Object.entries(ROLE_PLANTERS) as [TablesRole, Planter][]) {
    for (const [k, persona] of personasIn(personas, roles, role).entries()) planter(persona, k, tools);
  }
}
