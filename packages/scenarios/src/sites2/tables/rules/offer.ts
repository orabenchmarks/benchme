import { usd } from "../../../cuj-v2/world.js";
import type { AreaKind, Block, Reservation, Restaurant, SeatingArea, ServiceName, SetMenu } from "../types.js";
import { TABLES_CLOCK, clockOf, hoursBefore, hoursUntil, isDate, isTime, lastBookableDate, minutesOf, problem, sayDate, weekdayOf, type Clock, type Problem } from "./clock.js";
import { depositFor, prepaidFor, type Deposit, type DepositOverride, type Prepaid } from "./deposits.js";
import { closedOn, seatingsOn, serviceAt } from "./hours.js";
import { areaLabel, areaOf, freeTables, largestParty, seatParty, takenOn, turnMinutes, type HeldTable } from "./seating.js";

/** What a person asks for: a table for a party, somewhere, at some time; or a seat at a set menu's seating. */
export interface TableRequest {
  restaurantId: string;
  date: string;
  time: string;
  partySize: number;
  /** How many of the party are under 12. */
  children: number;
  area: AreaKind;
  menuId: string | null;
  pairing: boolean;
}

/** Everything that decides what is free at one restaurant on one date, and what a deposit is there. */
export interface DayState {
  blocks: readonly Block[];
  reservations: readonly Reservation[];
  holds?: readonly HeldTable[];
  /** Deposit rules a declared fault has changed (see ./faults.ts). */
  overrides?: readonly DepositOverride[];
}

/** What the site offers for a request: the tables, how long they are the party's, and what is paid when it is booked. */
export interface Offer extends TableRequest {
  service: ServiceName;
  tables: number[];
  /** Two tables pushed together. */
  combined: boolean;
  minutes: number;
  /** When the table is given back, "HH:MM". */
  until: string;
  deposit: Deposit | null;
  prepaid: Prepaid | null;
  dueNow: number;
  /** Until when cancelling gives everything back, and how many hours before the table that is. */
  cancellation: { freeUntilHours: number; freeUntil: string };
}

export type Offered = { ok: true; offer: Offer } | { ok: false; problem: Problem };

interface Ask {
  restaurant: Restaurant;
  request: TableRequest;
  menu: SetMenu | null;
  area: SeatingArea | undefined;
  minutes: number;
  clock: Clock;
}
type Check = (ask: Ask) => Problem | null;

/** Why a party is too large to book online at a restaurant, and what there is instead; null when it is not. */
export function partyLimitProblem(restaurant: Restaurant, partySize: number): Problem | null {
  const { maxOnlineParty, privateDining } = restaurant.policy;
  if (partySize <= maxOnlineParty) return null;
  const instead = privateDining && partySize <= privateDining.maxParty ? "a larger party is a private dining request" : "it cannot take a party that large";
  return problem("PARTY_TOO_LARGE", `${restaurant.name} books parties of up to ${maxOnlineParty} online; ${instead}`);
}

const say = (weekday: string): string => `${weekday[0]!.toUpperCase()}${weekday.slice(1)}s`;

/**
 * Why a request cannot be offered a table whatever is free, in the order the site says so. A list of checks, each
 * one rule: a new rule is a new entry, and the first that objects is the answer.
 */
export const OFFER_CHECKS: readonly { name: string; check: Check }[] = [
  { name: "party", check: ({ request: q }) => (!Number.isInteger(q.partySize) || q.partySize < 1 || !Number.isInteger(q.children) || q.children < 0 || q.children >= q.partySize ? problem("BAD_PARTY", "a party is one or more guests, at least one of them an adult") : null) },
  { name: "date", check: ({ request: q }) => (!isDate(q.date) || !isTime(q.time) ? problem("BAD_REQUEST", "a date is YYYY-MM-DD and a time HH:MM", 400) : null) },
  {
    name: "window",
    check: ({ request: q, clock }) => {
      if (q.date < clock.today || hoursUntil(q.date, q.time, clock) <= 0) return problem("IN_THE_PAST", `${sayDate(q.date)} at ${q.time} has already passed`);
      return q.date > lastBookableDate(clock) ? problem("OUTSIDE_BOOKING_WINDOW", `tables can be booked up to ${sayDate(lastBookableDate(clock))}`) : null;
    },
  },
  {
    name: "closed",
    check: ({ restaurant, request: q }) => {
      const closed = closedOn(restaurant, q.date);
      return closed ? problem("RESTAURANT_CLOSED", `${restaurant.name} is ${closed.reason}`) : null;
    },
  },
  { name: "largest party", check: ({ restaurant, request: q }) => partyLimitProblem(restaurant, q.partySize) },
  {
    name: "seating time",
    check: ({ restaurant, request: q, menu }) => {
      if (!menu) return serviceAt(restaurant, q.date, q.time) ? null : problem("NOT_A_SEATING_TIME", `${restaurant.name} does not seat at ${q.time} on ${sayDate(q.date)}: its seating times that day are ${seatingsOn(restaurant, q.date).map((s) => s.time).join(", ") || "none"}`);
      if (!menu.days.includes(weekdayOf(q.date))) return problem("MENU_NOT_SERVED", `${menu.name} is served on ${menu.days.map(say).join(", ")}`);
      if (!menu.seatings.includes(q.time)) return problem("NOT_A_SEATING_TIME", `${menu.name} is seated at ${menu.seatings.join(" and ")}`);
      if (q.partySize < menu.minParty || q.partySize > menu.maxParty) return problem("MENU_PARTY_SIZE", `${menu.name} is booked for ${menu.minParty} to ${menu.maxParty} guests`);
      return q.area === menu.area ? null : problem("MENU_AREA", `${menu.name} is served at the ${areaLabel(menu.area)}`);
    },
  },
  {
    name: "area",
    check: ({ restaurant, request: q, area }) => {
      if (!area) return problem("NO_SUCH_AREA", `${restaurant.name} has no ${areaLabel(q.area)}`);
      if (area.minParty && q.partySize < area.minParty) return problem("AREA_MIN_PARTY", `the ${areaLabel(q.area)} is booked for ${area.minParty} guests or more`);
      return area.opensOn && q.date < area.opensOn ? problem("TERRACE_CLOSED", `the terrace opens for the season on ${sayDate(area.opensOn)}`) : null;
    },
  },
  {
    name: "children",
    check: ({ restaurant, request: q, minutes }) => {
      if (q.children === 0) return null;
      const { notSeatedIn, outBy } = restaurant.policy.children;
      if (notSeatedIn.includes(q.area)) return problem("CHILDREN_NOT_SEATED", `under-12s are not seated at the ${areaLabel(q.area)}`);
      return outBy && minutesOf(q.time) + minutes > minutesOf(outBy) ? problem("CHILDREN_TOO_LATE", `a party with under-12s must have left by ${outBy}, and this table runs until ${clockOf(minutesOf(q.time) + minutes)}`) : null;
    },
  },
  { name: "fits", check: ({ request: q, area }) => (area && largestParty(area) < q.partySize ? problem("PARTY_DOES_NOT_FIT", `the ${areaLabel(q.area)} does not seat a party of ${q.partySize}`) : null) },
];

/** The hours before a table until which cancelling it gives everything back: the set menu's own where there is one. */
export const windowHours = (restaurant: Restaurant, menuId: string | null): number => restaurant.setMenus.find((m) => m.id === menuId)?.refundableUntilHours ?? restaurant.policy.cancellation.freeUntilHours;

/**
 * The table the site offers for a request, or why it offers none. Rules first (`OFFER_CHECKS`), then the room: the
 * tables free for the whole of the party's time. `except` seats a change of a reservation at its own tables too.
 */
export function offerFor(restaurant: Restaurant, request: TableRequest, day: DayState, clock: Clock = TABLES_CLOCK, except?: string): Offered {
  const menu = request.menuId === null ? null : (restaurant.setMenus.find((m) => m.id === request.menuId) ?? null);
  if (request.menuId !== null && !menu) return { ok: false, problem: problem("UNKNOWN_MENU", `${restaurant.name} has no set menu ${request.menuId}`, 404) };
  const area = areaOf(restaurant, request.area);
  const minutes = menu ? menu.minutes : turnMinutes(restaurant, Math.max(1, request.partySize));
  for (const { check } of OFFER_CHECKS) {
    const refused = check({ restaurant, request, menu, area, minutes, clock });
    if (refused) return { ok: false, problem: refused };
  }
  const from = minutesOf(request.time);
  const tables = seatParty(request.area, freeTables(area as SeatingArea, takenOn(restaurant.id, request.date, day, except), from, from + minutes), request.partySize);
  if (!tables) return { ok: false, problem: problem("NO_TABLE", `no table for ${request.partySize} is free at the ${areaLabel(request.area)} of ${restaurant.name} at ${request.time} on ${sayDate(request.date)}`, 409) };
  const pairing = request.pairing && !!menu?.pairing;
  const prepaid = menu ? prepaidFor(restaurant, menu, request.partySize, pairing) : null;
  const deposit = menu ? null : depositFor(restaurant, request, day.overrides);
  const hours = windowHours(restaurant, request.menuId);
  return {
    ok: true,
    offer: {
      ...request,
      pairing,
      service: serviceAt(restaurant, request.date, request.time) ?? "dinner",
      tables,
      combined: tables.length > 1,
      minutes,
      until: clockOf(from + minutes),
      deposit,
      prepaid,
      dueNow: usd(prepaid?.total ?? deposit?.total ?? 0),
      cancellation: { freeUntilHours: hours, freeUntil: hoursBefore(request.date, request.time, hours) },
    },
  };
}
