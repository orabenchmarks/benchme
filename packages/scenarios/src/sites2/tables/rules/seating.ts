import { AREA_KINDS, type AreaKind, type Block, type Reservation, type Restaurant, type SeatingArea, type TableGroup } from "../types.js";
import { SLOT_MINUTES, minutesOf } from "./clock.js";

/**
 * How each kind of area seats a party. A registry: a new kind of area is an entry here (and a member of
 * `AREA_KINDS`), and nothing that seats a party is edited.
 */
export interface AreaRule {
  label: string;
  /** Whether two free tables may be pushed together for a party no single one seats. */
  combines: boolean;
}
export const AREA_RULES: Readonly<Record<AreaKind, AreaRule>> = {
  "dining-room": { label: "dining room", combines: true },
  terrace: { label: "terrace", combines: false },
  bar: { label: "bar", combines: false },
  counter: { label: "chef's counter", combines: false },
  "private-room": { label: "private room", combines: false },
};
export const areaLabel = (kind: AreaKind): string => AREA_RULES[kind].label;
export const areaOf = (restaurant: Restaurant, kind: AreaKind): SeatingArea | undefined => restaurant.areas.find((a) => a.kind === kind);
/** A restaurant's areas in the order the site lists them. */
export const areasOf = (restaurant: Restaurant): SeatingArea[] => [...restaurant.areas].sort((a, b) => AREA_KINDS.indexOf(a.kind) - AREA_KINDS.indexOf(b.kind));

/** How long a table is the party's: the restaurant's own table of times by party size. */
export function turnMinutes(restaurant: Restaurant, partySize: number): number {
  const turn = restaurant.turnTimes.find((t) => partySize <= t.upTo) ?? restaurant.turnTimes[restaurant.turnTimes.length - 1];
  if (!turn) throw new Error(`${restaurant.id} has no table times`);
  return turn.minutes;
}

/** Tables taken for a while: minutes since midnight, `to` exclusive. */
export interface Taken {
  area: AreaKind;
  seats: number;
  count: number;
  from: number;
  to: number;
}
/** A table someone is holding while they decide: it is taken until the hold lapses. */
export interface HeldTable {
  restaurantId: string;
  date: string;
  time: string;
  area: AreaKind;
  tables: number[];
  minutes: number;
  /** The reservation the hold is a change of, whose own tables it may sit at. */
  forReservation: string | null;
}

const takenBy = (r: Pick<Reservation, "area" | "tables" | "time" | "minutes">): Taken[] => r.tables.map((seats) => ({ area: r.area, seats, count: 1, from: minutesOf(r.time), to: minutesOf(r.time) + r.minutes }));

/**
 * Everything that takes a restaurant's tables on one date: other guests' tables (blocks), confirmed reservations and
 * holds that have not lapsed. `except` leaves one reservation's own tables out, for seating a change of it.
 */
export function takenOn(restaurantId: string, date: string, from: { blocks: readonly Block[]; reservations: readonly Reservation[]; holds?: readonly HeldTable[] }, except?: string): Taken[] {
  const here = <T extends { restaurantId: string; date: string }>(x: T) => x.restaurantId === restaurantId && x.date === date;
  return [
    ...from.blocks.filter(here).map((b) => ({ area: b.area, seats: b.seats, count: b.count, from: minutesOf(b.from), to: minutesOf(b.to) })),
    ...from.reservations.filter((r) => here(r) && r.status === "confirmed" && r.id !== except).flatMap(takenBy),
    ...(from.holds ?? []).filter((h) => here(h) && (!except || h.forReservation !== except)).flatMap(takenBy),
  ];
}

/**
 * The tables of an area free for all of [from, to): for each size, how many are left at the busiest moment of it.
 * Tables of one size are alike, so a party needs only that one is free throughout, not which one.
 */
export function freeTables(area: SeatingArea, taken: readonly Taken[], from: number, to: number): TableGroup[] {
  return area.tables.map((group) => {
    const mine = taken.filter((t) => t.area === area.kind && t.seats === group.seats && t.from < to && from < t.to);
    let busiest = 0;
    for (let m = from; m < to; m += SLOT_MINUTES) {
      const now = mine.reduce((n, t) => (t.from <= m && m < t.to ? n + t.count : n), 0);
      if (now > busiest) busiest = now;
    }
    return { seats: group.seats, count: Math.max(0, group.count - busiest) };
  });
}

/**
 * The tables a party gets in an area, from those free: the smallest single table that seats it, or, where the area
 * pushes tables together, the two free tables with the fewest seats between them that do. Never more than two.
 * Null when the area cannot seat the party from what is free.
 */
export function seatParty(kind: AreaKind, free: readonly TableGroup[], partySize: number): number[] | null {
  const sizes = free.filter((g) => g.count > 0).sort((a, b) => a.seats - b.seats);
  const single = sizes.find((g) => g.seats >= partySize);
  if (single) return [single.seats];
  if (!AREA_RULES[kind].combines) return null;
  let best: number[] | null = null;
  for (const [i, a] of sizes.entries()) {
    for (const b of sizes.slice(i)) {
      if (a === b && a.count < 2) continue;
      if (a.seats + b.seats < partySize) continue;
      if (!best || a.seats + b.seats < best[0]! + best[1]!) best = [b.seats, a.seats];
    }
  }
  return best;
}

/** The most an area could ever seat as one party, every table free: what decides "this area never fits you". */
export function largestParty(area: SeatingArea): number {
  const sizes = area.tables.flatMap((g) => Array.from({ length: Math.min(g.count, 2) }, () => g.seats)).sort((a, b) => b - a);
  if (sizes.length === 0) return 0;
  return AREA_RULES[area.kind].combines && sizes.length > 1 ? sizes[0]! + sizes[1]! : sizes[0]!;
}
