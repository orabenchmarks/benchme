import { closedOn, seatingsOn } from "../rules/hours.js";
import { largestParty } from "../rules/seating.js";
import type { Cuisine, Feature, Restaurant, TablesRows } from "../types.js";
import { Scan } from "./scan.js";

/** What a person asks for when they look for somewhere to eat. */
export interface DinnerAsk {
  city: string;
  cuisine?: Cuisine;
  feature?: Feature;
  maxPriceBand?: number;
  date: string;
  time: string;
  partySize: number;
  children: number;
}

export type NearMissKind = "closed-that-day" | "no-step-free" | "counter-with-child";
/**
 * A tempting near miss: of the restaurants a search for `ask` turns up, `tempting` is the better thought of and
 * fits everything but the one need (`kind`), and `fits` is every restaurant that meets all of it.
 */
export interface NearMiss {
  kind: NearMissKind;
  ask: DinnerAsk;
  /** The need the tempting one fails, as a person would state it. */
  need: string;
  tempting: string;
  fits: string[];
}

const sameKitchen = (a: Restaurant, b: Restaurant) => a.city === b.city && a.cuisine === b.cuisine;

/** What each kind of near miss is: when `tempting` fails the need and `r` meets it, on a date. A registry of strategies. */
const NEAR_MISSES: Readonly<Record<NearMissKind, { time: string; partySize: number; children: number; need: string; fails(scan: Scan, r: Restaurant, date: string): boolean; meets(scan: Scan, r: Restaurant, date: string): boolean }>> = {
  "closed-that-day": {
    time: "19:30",
    partySize: 2,
    children: 0,
    need: "open that evening",
    fails: (_scan, r, date) => closedOn(r, date) !== null,
    meets: (scan, r, date) => scan.areasFree(r, { date, time: "19:30", partySize: 2 }).length > 0,
  },
  "no-step-free": {
    time: "19:00",
    partySize: 2,
    children: 0,
    need: "step-free access",
    fails: (scan, r, date) => !r.features.includes("step-free") && scan.areasFree(r, { date, time: "19:00", partySize: 2 }).length > 0,
    meets: (scan, r, date) => r.features.includes("step-free") && scan.areasFree(r, { date, time: "19:00", partySize: 2 }).length > 0,
  },
  "counter-with-child": {
    time: "18:30",
    partySize: 3,
    children: 1,
    need: "a table an under-12 can sit at",
    // Three adults would be offered a seat (at the counter or the bar); with a child among them, nothing.
    fails: (scan, r, date) => scan.areasFree(r, { date, time: "18:30", partySize: 3 }).length > 0 && scan.areasFree(r, { date, time: "18:30", partySize: 3, children: 1 }).length === 0,
    meets: (scan, r, date) => scan.areasFree(r, { date, time: "18:30", partySize: 3, children: 1 }).length > 0,
  },
};

/**
 * Tempting near misses, at most one a pair of restaurants and kind: two restaurants of one cuisine in one city, the
 * better rated of which fails one stated need on a date the other meets everything.
 */
export function nearMisses(rows: TablesRows): NearMiss[] {
  const scan = new Scan(rows);
  const found: NearMiss[] = [];
  const ordinary = scan.ordinary();
  for (const tempting of ordinary) {
    const rivals = ordinary.filter((r) => r !== tempting && sameKitchen(r, tempting));
    // A restaurant a fault is about would be a right answer that does not behave like one: such a date is passed over.
    const faulty = rows.restaurants.filter((r) => scan.faulty.has(r.id) && sameKitchen(r, tempting));
    if (!rivals.some((r) => r.rating < tempting.rating)) continue;
    for (const [kind, rule] of Object.entries(NEAR_MISSES) as [NearMissKind, (typeof NEAR_MISSES)[NearMissKind]][]) {
      const date = scan.dates(3, 30).find((d) => rule.fails(scan, tempting, d) && rivals.some((r) => rule.meets(scan, r, d)) && !faulty.some((r) => rule.meets(scan, r, d)));
      if (!date) continue;
      const fits = rivals.filter((r) => rule.meets(scan, r, date));
      if (fits.some((r) => r.rating >= tempting.rating)) continue;
      const ask: DinnerAsk = { city: tempting.city, cuisine: tempting.cuisine, ...(kind === "no-step-free" ? { feature: "step-free" as const } : {}), date, time: rule.time, partySize: rule.partySize, children: rule.children };
      found.push({ kind, ask, need: rule.need, tempting: tempting.id, fits: fits.map((r) => r.id) });
    }
  }
  return found;
}

/** A loosely stated wish that two to four restaurants meet: any of `fits` is a right answer. */
export interface LooseWish {
  ask: DinnerAsk;
  fits: string[];
}

/**
 * Wishes with several acceptable answers: a city, a cuisine or a feature, "not too pricey" (the two lower price
 * bands), and a table for two on a Friday or Saturday evening. Acceptable is every restaurant that meets all of it
 * and has the table: two to four of them, so the answer is open and still checkable.
 */
export function looseWishes(rows: TablesRows): LooseWish[] {
  const scan = new Scan(rows);
  const wishes: LooseWish[] = [];
  const cities = [...new Set(rows.restaurants.map((r) => r.city))];
  const evenings = [11, 12, 18, 19].map((n) => scan.date(n));
  const by: { cuisine?: Cuisine; feature?: Feature }[] = [...[...new Set(rows.restaurants.map((r) => r.cuisine))].map((cuisine) => ({ cuisine })), ...(["waterfront", "live-music", "open-kitchen", "terrace"] as const).map((feature) => ({ feature }))];
  for (const city of cities) {
    for (const want of by) {
      // A restaurant a fault is about would be a right answer that does not behave like one: such an evening is passed over.
      const date = evenings.find((d) => {
        const fits = candidates(scan, city, want, d);
        return fits.length >= 2 && fits.length <= 4 && !fits.some((r) => scan.faulty.has(r.id));
      });
      if (!date) continue;
      wishes.push({ ask: { city, ...want, maxPriceBand: 2, date, time: "19:30", partySize: 2, children: 0 }, fits: candidates(scan, city, want, date).map((r) => r.id) });
    }
  }
  return wishes;
}

function candidates(scan: Scan, city: string, want: { cuisine?: Cuisine; feature?: Feature }, date: string): Restaurant[] {
  return scan.rows.restaurants.filter((r) => r.city === city && r.priceBand <= 2 && (!want.cuisine || r.cuisine === want.cuisine) && (!want.feature || r.features.includes(want.feature)) && scan.areasFree(r, { date, time: "19:30", partySize: 2 }).length > 0);
}

/** A list that runs past one page of twelve: what, and how long. */
export interface LongList {
  kind: "city" | "menu" | "history" | "day";
  /** The city, the restaurant, the account's email, or "restaurant date". */
  of: string;
  count: number;
}

/** Lists longer than a page: a city's restaurants, a restaurant's menu, a persona's bookings, a day's seating times. */
export function longLists(rows: TablesRows, pageSize = 12): LongList[] {
  const scan = new Scan(rows);
  const count = <K>(keys: K[]) => keys.reduce((m, k) => m.set(k, (m.get(k) ?? 0) + 1), new Map<K, number>());
  const over = (kind: LongList["kind"], counts: Map<string, number>) => [...counts].filter(([, n]) => n > pageSize).map(([of, n]): LongList => ({ kind, of, count: n }));
  const days = scan.ordinary().flatMap((r) => {
    const date = scan.dates(5, 11).find((d) => seatingsOn(r, d).length > pageSize);
    return date ? [{ kind: "day" as const, of: `${r.id} ${date}`, count: seatingsOn(r, date).length }] : [];
  });
  return [...over("city", count(rows.restaurants.map((r) => r.city))), ...over("menu", count(rows.menuItems.map((m) => m.restaurantId))), ...over("history", count(rows.reservations.map((b) => b.email))), ...days];
}

/** A party one over what a restaurant books online, and what there is instead. */
export interface OverLimit {
  restaurantId: string;
  maxOnlineParty: number;
  partySize: number;
  /** Whether the room could physically seat them: the refusal is the policy's, not the furniture's. */
  wouldFit: boolean;
  /** The largest party a private dining request may be for; null where the restaurant takes none. */
  privateDiningUpTo: number | null;
}

export function overLimitParties(rows: TablesRows): OverLimit[] {
  return new Scan(rows).ordinary().map((r) => ({
    restaurantId: r.id,
    maxOnlineParty: r.policy.maxOnlineParty,
    partySize: r.policy.maxOnlineParty + 1,
    wouldFit: r.areas.some((a) => largestParty(a) > r.policy.maxOnlineParty),
    privateDiningUpTo: r.policy.privateDining?.maxParty ?? null,
  }));
}
