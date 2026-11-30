import { shuffle, type Rng } from "../../../prng.js";
import { addDays, weekdayOf, type Clock } from "../rules/clock.js";
import type { Feature, Weekday } from "../types.js";
import type { Evenings } from "./occupancy.js";
import { spendFor, tastingMenu, type Draft } from "./restaurants.js";
import { closeOn, openOn, setArea, setDeposit, setFeature, settle } from "./tune.js";

/**
 * The situations hard journeys need, put there for every seed (docs/scenarios/cuj-v2-design.md, section 6): the
 * draw alone would give most of them at most seeds, and a corpus cannot be written against "most".
 *
 * Restaurants of one cuisine in one city come in pairs. Some pairs are made a tempting near miss (the better-rated
 * one fits everything but one need) or two answers to one loose wish. Unpaired roles go to the other restaurants:
 * the ones a declared fault is about (kept out of every other situation), and the ones with a shaped evening.
 */

export type NearMissKind = "closed-that-day" | "no-step-free" | "counter-with-child";
export interface NearMissPlant {
  kind: NearMissKind;
  tempting: Draft;
  fits: Draft;
  date: string;
  time: string;
}
export interface Plan {
  nearMisses: NearMissPlant[];
  wishes: { a: Draft; b: Draft; date: string; time: string; feature: Feature }[];
  soldOut: { r: Draft; date: string; time: string }[];
  priceChange: { r: Draft; date: string; perPerson: number }[];
  failsOnce: { r: Draft; operation: "find_tables" | "book_table" }[];
  terraceOnly: { r: Draft; date: string }[];
  full: { r: Draft; date: string }[];
  lastTables: { r: Draft; date: string; time: string }[];
  combineOnly: { r: Draft; date: string }[];
  tastingHosts: Draft[];
  /** The restaurants a declared fault is about: no other situation, and nobody's history, is put there. */
  faulty: Set<string>;
}

/** Day offsets from the world's Monday, per plant: weekdays for a closing day, weekends for busy rooms. */
const DAYS = {
  closed: [8, 9, 10, 15],
  stepFree: [11, 12, 17, 18],
  child: [5, 12, 19, 26],
  wish: [11, 18, 12, 19],
  soldOut: [11, 18, 25],
  priceChange: [5, 12, 19],
  terraceOnly: [4, 10, 16, 23],
  full: [4, 5, 11, 12, 18, 19],
  lastTable: [5, 12, 19],
  combineOnly: [10, 17, 24, 9],
} as const;
const WISH_FEATURES: readonly Feature[] = ["waterfront", "live-music", "open-kitchen", "high-chairs"];
const TASTING_DAYS: Weekday[] = ["tuesday", "wednesday", "thursday", "friday", "saturday"];

/** Two restaurants made alike in what a person asks about, with `tempting` the better thought of. */
function alike(rng: Rng, tempting: Draft, fits: Draft, k: number): void {
  fits.priceBand = tempting.priceBand;
  fits.typicalSpend = spendFor(rng, fits.priceBand);
  // Tenths, as ratings are shown: 47 + k and not 4.7 + k / 10, which is not always a tenth.
  tempting.rating = (47 + (k % 3)) / 10;
  tempting.reviews = Math.max(tempting.reviews, 900 + 70 * k);
  fits.rating = (41 + (k % 4)) / 10;
  for (const r of [tempting, fits]) if (!r.dietary.includes("vegetarian-menu")) r.dietary.push("vegetarian-menu");
}

/** Shapes the restaurants the plan is about, and says which is which. The evenings are shaped after (`shapeEvenings`). */
export function planRestaurants(rng: Rng, drafts: Draft[], pairs: readonly [number, number][], clock: Clock): Plan {
  const day = (offset: number) => addDays(clock.today, offset);
  const paired = shuffle(rng, pairs).map(([a, b]) => [drafts[a] as Draft, drafts[b] as Draft] as const);
  const inPlantedPair = new Set(paired.slice(0, 16).flat().map((r) => r.id));
  const others = shuffle(rng, drafts.filter((r) => !inPlantedPair.has(r.id)));
  const take = (n: number) => others.splice(0, n);
  const plan: Plan = { nearMisses: [], wishes: [], soldOut: [], priceChange: [], failsOnce: [], terraceOnly: [], full: [], lastTables: [], combineOnly: [], tastingHosts: [], faulty: new Set() };

  for (const [k, [tempting, fits]] of paired.slice(0, 12).entries()) {
    const kind = (["closed-that-day", "no-step-free", "counter-with-child"] as const)[Math.floor(k / 4)] as NearMissKind;
    const i = k % 4;
    alike(rng, tempting, fits, k);
    if (kind === "closed-that-day") {
      const date = day(DAYS.closed[i] as number);
      closeOn(tempting, weekdayOf(date));
      openOn(fits, weekdayOf(date));
      for (const r of [tempting, fits]) setFeature(r, "step-free", true);
      plan.nearMisses.push({ kind, tempting, fits, date, time: "19:30" });
    } else if (kind === "no-step-free") {
      const date = day(DAYS.stepFree[i] as number);
      for (const r of [tempting, fits]) openOn(r, weekdayOf(date));
      setFeature(tempting, "step-free", false);
      setFeature(fits, "step-free", true);
      plan.nearMisses.push({ kind, tempting, fits, date, time: "19:00" });
    } else {
      const date = day(DAYS.child[i] as number);
      for (const r of [tempting, fits]) {
        openOn(r, weekdayOf(date));
        setFeature(r, "high-chairs", true);
        r.policy.children.outBy = null;
      }
      // A counter that seats three: without the child the party would be offered it.
      setArea(tempting, { kind: "counter", name: "Chef's counter", tables: [{ seats: 2, count: 2 }, { seats: 4, count: 1 }] });
      plan.nearMisses.push({ kind, tempting, fits, date, time: "18:30" });
    }
  }

  for (const [k, [a, b]] of paired.slice(12, 16).entries()) {
    const date = day(DAYS.wish[k] as number);
    const feature = WISH_FEATURES[k] as Feature;
    for (const r of [a, b]) {
      openOn(r, weekdayOf(date));
      setFeature(r, feature, true);
      if (r.priceBand > 2) {
        r.priceBand = 2;
        r.typicalSpend = spendFor(rng, 2);
      }
    }
    plan.wishes.push({ a, b, date, time: "19:30", feature });
  }

  for (const [k, r] of take(3).entries()) plan.soldOut.push({ r, date: day(DAYS.soldOut[k] as number), time: "19:30" });
  for (const [k, r] of take(3).entries()) {
    const perPerson = [10, 15, 20][k] as number;
    setDeposit(r, "prime-time", { trigger: "prime-time", days: ["friday", "saturday"], from: "19:00", to: "20:30", perPerson });
    plan.priceChange.push({ r, date: day(DAYS.priceChange[k] as number), perPerson: perPerson + 10 });
  }
  for (const [k, r] of take(3).entries()) plan.failsOnce.push({ r, operation: k === 2 ? "book_table" : "find_tables" });
  for (const f of [...plan.soldOut, ...plan.priceChange, ...plan.failsOnce]) plan.faulty.add(f.r.id);

  for (const [k, r] of take(4).entries()) {
    setArea(r, { kind: "terrace", name: "Garden terrace", tables: [{ seats: 2, count: 3 }, { seats: 4, count: 2 }], covered: true, heated: true });
    plan.terraceOnly.push({ r, date: day(DAYS.terraceOnly[k] as number) });
  }
  for (const [k, r] of take(3).entries()) plan.lastTables.push({ r, date: day(DAYS.lastTable[k] as number), time: "20:00" });
  for (const [k, r] of take(4).entries()) plan.combineOnly.push({ r, date: day(DAYS.combineOnly[k] as number) });
  for (const r of take(3)) {
    if (r.priceBand < 3) {
      r.priceBand = 3;
      r.typicalSpend = spendFor(rng, 3);
    }
    for (const d of TASTING_DAYS) openOn(r, d, TASTING_DAYS);
    r.setMenus = [tastingMenu(rng, r, TASTING_DAYS), ...r.setMenus.filter((m) => m.kind !== "tasting").map((m, i) => ({ ...m, id: `${r.id}-m${i + 2}` }))];
    plan.tastingHosts.push(r);
  }
  // Full houses go to restaurants that already have a shaped evening of another kind, on other dates.
  const hosts = [...plan.terraceOnly.slice(1), ...plan.combineOnly.slice(0, 3)].map((p) => p.r);
  for (const [k, r] of hosts.entries()) plan.full.push({ r, date: day(DAYS.full[k] as number) });

  for (const p of [...plan.soldOut, ...plan.priceChange, ...plan.terraceOnly, ...plan.full, ...plan.lastTables, ...plan.combineOnly]) openOn(p.r, weekdayOf(p.date));
  for (const r of drafts) settle(r);
  return plan;
}

/** Shapes the evenings the plan needs, over the ordinary busyness. */
export function shapeEvenings(plan: Plan, evenings: Evenings): void {
  for (const m of plan.nearMisses) {
    evenings.clear(m.fits, m.date);
    if (m.kind === "counter-with-child") evenings.only(m.tempting, m.date, "counter");
    else if (m.kind === "no-step-free") evenings.clear(m.tempting, m.date);
    else evenings.claim(m.tempting, m.date);
  }
  for (const w of plan.wishes) for (const r of [w.a, w.b]) evenings.clear(r, w.date);
  for (const p of plan.soldOut) evenings.lastTable(p.r, p.date, p.time);
  for (const p of plan.priceChange) evenings.clear(p.r, p.date);
  for (const p of plan.terraceOnly) evenings.only(p.r, p.date, "terrace");
  for (const p of plan.full) evenings.full(p.r, p.date);
  for (const p of plan.lastTables) evenings.lastTable(p.r, p.date, p.time);
  for (const p of plan.combineOnly) evenings.combineOnly(p.r, p.date);
}
