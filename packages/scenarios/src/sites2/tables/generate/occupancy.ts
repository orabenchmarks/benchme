import { int, pick, type Rng } from "../../../prng.js";
import { bookableDates, clockOf, minutesOf, weekdayOf, type Clock } from "../rules/clock.js";
import { hoursOf } from "../rules/hours.js";
import { turnMinutes } from "../rules/seating.js";
import type { AreaKind, Block, Restaurant, ServiceHours } from "../types.js";
import type { Draft } from "./restaurants.js";

/**
 * Other guests' tables. Most evenings a restaurant has some tables taken at some hours, more of them at the weekend;
 * a few evenings are shaped on purpose (`Evenings`), so that the situations hard journeys need are there at every
 * seed: a full house, a last table, a table only on the terrace, a party that fits only at two tables pushed together.
 */

const asRestaurant = (r: Draft): Restaurant => r as Restaurant;
const dinnerOf = (r: Draft, date: string): ServiceHours => {
  const dinner = hoursOf(asRestaurant(r), date, "dinner");
  if (!dinner) throw new Error(`${r.id} serves no dinner on ${date}: a plant must open it first`);
  return dinner;
};
/** An evening from its first seating until everyone seated at its last one has gone. */
const eveningOf = (r: Draft, date: string): { from: string; to: string } => {
  const dinner = dinnerOf(r, date);
  return { from: dinner.opens, to: clockOf(minutesOf(dinner.lastSeating) + 240) };
};

const ODDS: Readonly<Record<string, number>> = { friday: 0.85, saturday: 0.9, thursday: 0.55, sunday: 0.4 };

/** The ordinary busyness of every restaurant over the booking window. */
export function ordinaryBlocks(rng: Rng, drafts: readonly Draft[], clock: Clock): Block[] {
  const blocks: Block[] = [];
  for (const r of drafts) {
    for (const date of bookableDates(clock)) {
      for (const service of ["lunch", "dinner"] as const) {
        const hours = hoursOf(asRestaurant(r), date, service);
        if (!hours || rng() > (ODDS[weekdayOf(date)] ?? 0.3) * (service === "lunch" ? 0.5 : 1)) continue;
        const first = minutesOf(hours.opens);
        const last = minutesOf(hours.lastSeating);
        for (let n = int(rng, 1, 3); n > 0; n--) {
          const area = pick(rng, r.areas);
          const group = pick(rng, area.tables);
          const from = first + 30 * int(rng, 0, Math.max(0, (last - first) / 30));
          blocks.push({ restaurantId: r.id, date, area: area.kind, seats: group.seats, count: int(rng, 1, group.count), from: clockOf(from), to: clockOf(from + pick(rng, [90, 120, 150])) });
        }
      }
    }
  }
  return blocks;
}

/** The evenings shaped on purpose, over a list of blocks it rewrites: each method replaces what the restaurant had that date. */
export class Evenings {
  /** "restaurantId date" of every evening a plant or a persona's booking has claimed. */
  readonly claimed = new Set<string>();

  constructor(private blocks: Block[]) {}

  all(): Block[] {
    return this.blocks;
  }

  isClaimed(r: Draft, date: string): boolean {
    return this.claimed.has(`${r.id} ${date}`);
  }

  claim(r: Draft, date: string): void {
    this.claimed.add(`${r.id} ${date}`);
  }

  /** Nobody else is in that day: every table free. */
  clear(r: Draft, date: string): void {
    this.claim(r, date);
    this.blocks = this.blocks.filter((b) => !(b.restaurantId === r.id && b.date === date));
  }

  /** Takes `count` tables (default all) of every size in `areas` for the whole evening. */
  private fill(r: Draft, date: string, areas: readonly AreaKind[], keep: (area: AreaKind, seats: number) => number = () => 0): void {
    const { from, to } = eveningOf(r, date);
    for (const area of r.areas.filter((a) => areas.includes(a.kind))) {
      for (const group of area.tables) {
        const count = group.count - keep(area.kind, group.seats);
        if (count > 0) this.blocks.push({ restaurantId: r.id, date, area: area.kind, seats: group.seats, count, from, to });
      }
    }
  }

  private allAreas = (r: Draft): AreaKind[] => r.areas.map((a) => a.kind);

  /** A full house: no table for anyone, all evening. */
  full(r: Draft, date: string): void {
    this.clear(r, date);
    this.fill(r, date, this.allAreas(r));
  }

  /** Every area full but one: the only tables that evening are in `area`. */
  only(r: Draft, date: string, area: AreaKind): void {
    this.clear(r, date);
    this.fill(r, date, this.allAreas(r).filter((a) => a !== area));
  }

  /**
   * One table left: a two-top in the dining room, free for exactly the time a party of two holds it from `time`, so
   * that seating time is the only one that evening with anything.
   */
  lastTable(r: Draft, date: string, time: string): void {
    this.clear(r, date);
    this.fill(r, date, this.allAreas(r), (area, seats) => (area === "dining-room" && seats === 2 ? 1 : 0));
    const { from, to } = eveningOf(r, date);
    const starts = minutesOf(time);
    const ends = starts + turnMinutes(asRestaurant(r), 2);
    const last = { restaurantId: r.id, date, area: "dining-room" as const, seats: 2, count: 1 };
    if (minutesOf(from) < starts) this.blocks.push({ ...last, from, to: time });
    this.blocks.push({ ...last, from: clockOf(ends), to });
  }

  /** Only a four-top and a two-top are free, in the dining room: five or six fit by pushing them together, and no other way. */
  combineOnly(r: Draft, date: string): void {
    this.clear(r, date);
    this.fill(r, date, this.allAreas(r), (area, seats) => (area === "dining-room" && (seats === 4 || seats === 2) ? 1 : 0));
  }
}
