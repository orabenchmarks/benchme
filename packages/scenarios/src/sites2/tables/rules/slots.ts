import type { AreaKind, Restaurant, ServiceName } from "../types.js";
import { TABLES_CLOCK, hoursUntil, isDate, lastBookableDate, minutesOf, problem, sayDate, weekdayOf, type Clock, type Problem } from "./clock.js";
import { prepaidFor, type Deposit, type Prepaid } from "./deposits.js";
import { closedOn, seatingsOn } from "./hours.js";
import { offerFor, partyLimitProblem, type DayState, type Offer } from "./offer.js";
import { areasOf } from "./seating.js";

/** What a person looks a day up with: a party, and optionally one area or one set menu. */
export interface SlotQuery {
  date: string;
  partySize: number;
  children: number;
  area?: AreaKind;
  menuId?: string;
  /** Only one sitting's seating times. */
  service?: ServiceName;
}

/** One area's offer at one time, as a list shows it: enough to decide, and to hold it. */
export interface AreaOffer {
  area: AreaKind;
  tables: number[];
  combined: boolean;
  minutes: number;
  until: string;
  deposit: Deposit | null;
  prepaid: Prepaid | null;
  dueNow: number;
}
export interface Slot {
  time: string;
  service: ServiceName;
  /** Whether any area has a table for the party then. A slot that is not available can be waited for. */
  available: boolean;
  areas: AreaOffer[];
}
/** A set menu on a day: its seatings, and what the party would prepay without the pairing. */
export interface MenuSeatings {
  menuId: string;
  name: string;
  area: AreaKind;
  pricePerPerson: number;
  prepaid: Prepaid;
  seatings: { time: string; available: boolean }[];
}
export interface DaySlots {
  restaurantId: string;
  date: string;
  partySize: number;
  children: number;
  /** False on the closing day or a dated closure; `closed` then says which. */
  open: boolean;
  closed: string | null;
  slots: Slot[];
  /** The set menus the party could book that day; empty when a menu was asked for by id (its seatings are the slots). */
  setMenus: MenuSeatings[];
}

const brief = (o: Offer): AreaOffer => ({ area: o.area, tables: o.tables, combined: o.combined, minutes: o.minutes, until: o.until, deposit: o.deposit, prepaid: o.prepaid, dueNow: o.dueNow });

/**
 * A restaurant's day for a party: every seating time, with the areas that have a table then and what each would
 * cost to book. A closed day is an answer (`open: false`), not a refusal; a day nobody can book (past, beyond the
 * window, a party too large for the site) is refused with the same code a hold would be.
 */
export function findTables(restaurant: Restaurant, query: SlotQuery, day: DayState, clock: Clock = TABLES_CLOCK): { ok: true; day: DaySlots } | { ok: false; problem: Problem } {
  const refuse = (p: Problem) => ({ ok: false as const, problem: p });
  if (!isDate(query.date)) return refuse(problem("BAD_REQUEST", "a date is YYYY-MM-DD", 400));
  if (!Number.isInteger(query.partySize) || query.partySize < 1 || query.children < 0 || query.children >= query.partySize) return refuse(problem("BAD_PARTY", "a party is one or more guests, at least one of them an adult"));
  if (query.date < clock.today) return refuse(problem("IN_THE_PAST", `${sayDate(query.date)} has already passed`));
  if (query.date > lastBookableDate(clock)) return refuse(problem("OUTSIDE_BOOKING_WINDOW", `tables can be booked up to ${sayDate(lastBookableDate(clock))}`));
  const menu = query.menuId === undefined ? null : restaurant.setMenus.find((m) => m.id === query.menuId);
  if (menu === undefined) return refuse(problem("UNKNOWN_MENU", `${restaurant.name} has no set menu ${query.menuId}`, 404));
  if (query.area && !restaurant.areas.some((a) => a.kind === query.area)) return refuse(problem("NO_SUCH_AREA", `${restaurant.name} has no such area`));
  const base = { restaurantId: restaurant.id, date: query.date, partySize: query.partySize, children: query.children };
  const closed = closedOn(restaurant, query.date);
  if (closed) return { ok: true, day: { ...base, open: false, closed: `${restaurant.name} is ${closed.reason}`, slots: [], setMenus: [] } };
  // The whole day refused for one reason (a party too large): say so once, as a hold would.
  const tooLarge = partyLimitProblem(restaurant, query.partySize);
  if (tooLarge) return refuse(tooLarge);
  const offer = (time: string, area: AreaKind, menuId: string | null) => offerFor(restaurant, { ...base, time, area, menuId, pairing: false }, day, clock);
  const upcoming = (time: string) => hoursUntil(query.date, time, clock) > 0;
  const areas = menu ? [menu.area] : query.area ? [query.area] : areasOf(restaurant).map((a) => a.kind);
  const times = menu ? (menu.days.includes(weekdayOf(query.date)) ? menu.seatings.map((time) => ({ time, service: "dinner" as ServiceName })) : []) : seatingsOn(restaurant, query.date);
  const slots = times.filter((s) => upcoming(s.time) && (!query.service || s.service === query.service)).map((s): Slot => {
    const offers = areas.map((area) => offer(s.time, area, menu?.id ?? null)).flatMap((o) => (o.ok ? [brief(o.offer)] : []));
    return { time: s.time, service: s.service, available: offers.length > 0, areas: offers };
  });
  const setMenus = menu
    ? []
    : restaurant.setMenus
        .filter((m) => m.days.includes(weekdayOf(query.date)) && query.partySize >= m.minParty && query.partySize <= m.maxParty && (!query.area || query.area === m.area))
        .map((m): MenuSeatings => {
          const seatings = m.seatings.filter(upcoming).map((time) => ({ time, available: offer(time, m.area, m.id).ok }));
          return { menuId: m.id, name: m.name, area: m.area, pricePerPerson: m.pricePerPerson, prepaid: prepaidFor(restaurant, m, query.partySize, false), seatings };
        });
  return { ok: true, day: { ...base, open: true, closed: null, slots, setMenus } };
}

/** The seating times a party could have near a time: within an hour either side, any area. For a search's cards. */
export function timesNear(restaurant: Restaurant, query: { date: string; time: string; partySize: number; children: number }, day: DayState, clock: Clock = TABLES_CLOCK): string[] {
  const found = findTables(restaurant, query, day, clock);
  if (!found.ok) return [];
  return found.day.slots.filter((s) => s.available && Math.abs(minutesOf(s.time) - minutesOf(query.time)) <= 60).map((s) => s.time);
}
