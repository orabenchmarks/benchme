import { minutesOf, weekdayOf } from "../rules/clock.js";
import { hoursOf, seatingTimes } from "../rules/hours.js";
import { areaOf, freeTables, takenOn, turnMinutes } from "../rules/seating.js";
import { lineFor } from "../rules/waitlist.js";
import type { AreaKind, Restaurant, TablesRows } from "../types.js";
import { Scan } from "./scan.js";

/** A seating time at a restaurant, for a party. */
export interface SlotOf {
  restaurantId: string;
  date: string;
  time: string;
  partySize: number;
}

const dinnerTimes = (r: Restaurant, date: string): string[] => {
  const dinner = hoursOf(r, date, "dinner");
  return dinner ? seatingTimes(dinner) : [];
};

/** Slots whose only free table for two is on the terrace: at most one a restaurant and date. */
export function terraceOnlySlots(rows: TablesRows): (SlotOf & { covered: boolean })[] {
  const scan = new Scan(rows);
  const found: (SlotOf & { covered: boolean })[] = [];
  for (const r of scan.ordinary().filter((x) => areaOf(x, "terrace"))) {
    for (const date of scan.dates(2, 30)) {
      const time = dinnerTimes(r, date).find((t) => {
        const areas = scan.areasFree(r, { date, time: t, partySize: 2 });
        return areas.length === 1 && areas[0] === "terrace";
      });
      if (time) found.push({ restaurantId: r.id, date, time, partySize: 2, covered: areaOf(r, "terrace")?.covered === true });
    }
  }
  return found;
}

/** An evening with no table for anyone at any seating time, and how many are already in line for it. */
export interface FullEvening {
  restaurantId: string;
  date: string;
  /** Its seating times: any of them can be waited for. */
  times: string[];
  waiting: number;
}

export function fullEvenings(rows: TablesRows): FullEvening[] {
  const scan = new Scan(rows);
  const found: FullEvening[] = [];
  for (const r of scan.ordinary()) {
    for (const date of scan.dates(2, 30)) {
      const times = dinnerTimes(r, date);
      if (times.length === 0 || times.some((time) => [1, 2, 4].some((partySize) => scan.areasFree(r, { date, time, partySize }).length > 0))) continue;
      found.push({ restaurantId: r.id, date, times, waiting: times.reduce((n, time) => n + lineFor(rows.waitlist, { restaurantId: r.id, date, time }).length, 0) });
    }
  }
  return found;
}

/** The tables of every area free for a party of two from a time, all told. */
function tablesFree(scan: Scan, r: Restaurant, date: string, time: string): number {
  const from = minutesOf(time);
  const taken = takenOn(r.id, date, scan.day(r.id, date));
  return r.areas.reduce((n, area) => n + freeTables(area, taken, from, from + turnMinutes(r, 2)).reduce((m, g) => m + g.count, 0), 0);
}

/**
 * A last table: an evening on which one seating time has exactly one table free and no other has any. `fault` is
 * the key of the fault declared on it, where another guest takes it as it is booked.
 */
export function lastTables(rows: TablesRows): (SlotOf & { area: AreaKind; fault: string | null })[] {
  const scan = new Scan(rows);
  const found: (SlotOf & { area: AreaKind; fault: string | null })[] = [];
  for (const r of rows.restaurants) {
    for (const date of scan.dates(2, 30)) {
      const open = dinnerTimes(r, date).filter((time) => tablesFree(scan, r, date, time) > 0);
      const time = open[0];
      if (open.length !== 1 || !time || tablesFree(scan, r, date, time) !== 1) continue;
      const area = scan.areasFree(r, { date, time, partySize: 2 })[0];
      if (!area) continue;
      const fault = rows.faults.find((f) => f.kind === "sold-out-on-commit" && f.restaurantId === r.id && f.date === date && f.time === time);
      if (scan.faulty.has(r.id) && !fault) continue;
      found.push({ restaurantId: r.id, date, time, partySize: 2, area, fault: fault?.key ?? null });
    }
  }
  return found;
}

/** A party that fits only at two tables pushed together in the dining room: no single table, and no other area. */
export function combineOnlyParties(rows: TablesRows): (SlotOf & { tables: number[] })[] {
  const scan = new Scan(rows);
  const found: (SlotOf & { tables: number[] })[] = [];
  for (const r of scan.ordinary()) {
    for (const date of scan.dates(2, 30)) {
      for (const partySize of [5, 6].filter((n) => n <= r.policy.maxOnlineParty)) {
        const time = dinnerTimes(r, date).find((t) => {
          const areas = scan.areasFree(r, { date, time: t, partySize });
          return areas.length === 1 && areas[0] === "dining-room" && scan.offer(r, { date, time: t, partySize })?.combined === true;
        });
        const offer = time ? scan.offer(r, { date, time, partySize }) : null;
        if (time && offer) found.push({ restaurantId: r.id, date, time, partySize, tables: offer.tables });
      }
      // One evening a restaurant is enough to write a journey from: the first it has.
      if (found[found.length - 1]?.restaurantId === r.id) break;
    }
  }
  return found;
}

/** A party with an under-12 the restaurant will not seat there or then, and what it would seat instead. */
export interface ChildRefusal extends SlotOf {
  children: number;
  area: AreaKind;
  code: "CHILDREN_NOT_SEATED" | "CHILDREN_TOO_LATE";
  /** The latest seating time that evening the same party is offered a dining-room table; null when there is none. */
  latestSeated: string | null;
}

/** Refusals of a party of four with one child, on the first Saturday a restaurant serves dinner: one of each kind it has. */
export function childRefusals(rows: TablesRows): ChildRefusal[] {
  const scan = new Scan(rows);
  const found: ChildRefusal[] = [];
  for (const r of scan.ordinary()) {
    const date = scan.dates(5, 26).find((d) => weekdayOf(d) === "saturday" && dinnerTimes(r, d).length > 0);
    if (!date) continue;
    const party = { date, partySize: 4, children: 1 };
    const seated = dinnerTimes(r, date).filter((time) => scan.offer(r, { ...party, time }) !== null);
    const latestSeated = seated[seated.length - 1] ?? null;
    const { outBy, notSeatedIn } = r.policy.children;
    if (outBy) {
      const late = dinnerTimes(r, date).find((time) => scan.refusal(r, { ...party, time }) === "CHILDREN_TOO_LATE");
      if (late) found.push({ restaurantId: r.id, ...party, time: late, area: "dining-room", code: "CHILDREN_TOO_LATE", latestSeated: seated.filter((t) => t < late).pop() ?? null });
    }
    const adultsOnly = notSeatedIn.find((kind) => (areaOf(r, kind)?.tables ?? []).some((g) => g.seats >= 2));
    const first = dinnerTimes(r, date)[0];
    if (adultsOnly && first && scan.refusal(r, { date, partySize: 2, children: 1, time: first, area: adultsOnly }) === "CHILDREN_NOT_SEATED") {
      found.push({ restaurantId: r.id, date, partySize: 2, children: 1, time: first, area: adultsOnly, code: "CHILDREN_NOT_SEATED", latestSeated });
    }
  }
  return found;
}
