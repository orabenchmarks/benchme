/**
 * Thistlecombe Tables' part of a plan: what the site offers a party at a restaurant at a time (`offerFor`, the rule
 * every hold is decided by, over the seeded blocks and reservations), the calls of a hold and a booking, and the
 * checks of a reservation. A plan never books at a restaurant a declared fault is about.
 */
import { tablesRules } from "../../../../../packages/scenarios/dist/index.js";
import { call, from, pattern, row } from "../../kit.mjs";
import { minutesOf } from "./kit.mjs";

export const TABLES = "tables";
const RESERVATIONS = "/api/v1/reservations";
const CHARGES = "/api/v1/charges";

export function indexTables(rows) {
  const faulted = new Set(rows.faults.map((f) => f.restaurantId));
  return { rows, faulted, day: { blocks: rows.blocks, reservations: rows.reservations } };
}

/** The restaurants of a city (or one neighbourhood of it) a plan may book at: none a declared fault is about. */
export const restaurantsIn = (t, city, neighbourhood) => t.rows.restaurants.filter((r) => r.city === city && (!neighbourhood || r.neighbourhood === neighbourhood) && !t.faulted.has(r.id));

/**
 * Whether a restaurant can be booked on a date with no declared fault in the way: a fault of a day (the last table
 * going, the deposit changing) holds on its own day only; one that fails a call once fails it whatever the day.
 */
export const clearOn = (t, restaurant, date) => t.rows.faults.every((f) => f.restaurantId !== restaurant.id || (f.date && f.date !== date));

/** The offer for a table, or null when the site would refuse it: the site's own rule, on the seeded day. */
export function offerAt(t, restaurant, { date, time, partySize, children = 0, area = "dining-room", menuId = null, pairing = false }) {
  const offered = tablesRules.offerFor(restaurant, { restaurantId: restaurant.id, date, time, partySize, children, area, menuId, pairing }, t.day);
  return offered.ok ? offered.offer : null;
}
/** Why the site would refuse that table: its reason code, or null. */
export function refusalAt(t, restaurant, request) {
  const offered = tablesRules.offerFor(restaurant, { restaurantId: restaurant.id, children: 0, area: "dining-room", menuId: null, pairing: false, ...request }, t.day);
  return offered.ok ? null : offered.problem.code;
}

/** The dinner seating times of a restaurant on a date, by its own hours: none on a day it is closed. */
export const dinnerTimes = (restaurant, date) => tablesRules.seatingsOn(restaurant, date).filter((s) => s.service === "dinner").map((s) => s.time);

/** Every dinner offer of a restaurant on a date for a party, in the order of its seating times, from `after` (inclusive) on. */
export function dinnerOffers(t, restaurant, { date, partySize, children = 0, area = "dining-room", after = "00:00", endsBy = "23:59" }) {
  return tablesRules
    .seatingsOn(restaurant, date)
    .filter((s) => s.service === "dinner" && minutesOf(s.time) >= minutesOf(after))
    .map((s) => offerAt(t, restaurant, { date, time: s.time, partySize, children, area }))
    .filter((o) => o && minutesOf(o.until) <= minutesOf(endsBy));
}

/** The calls: a hold of the table, and the booking made from it (paid when something is due). */
export const holdTable = (o, label = "table hold") =>
  call("hold_table", { restaurantId: o.restaurantId, date: o.date, time: o.time, partySize: o.partySize, ...(o.children ? { children: o.children } : {}), area: o.area }, { site: TABLES, label });
export const bookTable = (o, methodId, holdLabel = "table hold") => call("book_table", { holdId: from(holdLabel, (h) => h.holdId, pattern("^hold_")), ...(o.dueNow > 0 ? { payment: { methodId } } : {}) }, { site: TABLES });
export const findTables = (o) => call("find_tables", { restaurantId: o.restaurantId, date: o.date, partySize: o.partySize, ...(o.children ? { children: o.children } : {}) }, { site: TABLES });
export const searchRestaurants = (query) => call("search_restaurants", query, { site: TABLES });

/**
 * The checks of a table booked by the persona: one confirmed reservation of theirs at that restaurant on that date at
 * that time, for that party, in that area; made as them in its own turn; and what was charged, when anything was due.
 */
export function tableBookedChecks(me, o, methodId, name = "table booked") {
  return [
    row(name, TABLES, me.mine(RESERVATIONS), {
      where: { restaurantId: o.restaurantId, date: o.date, status: "confirmed" },
      expect: { time: o.time, partySize: o.partySize, children: o.children, area: o.area, paid: o.dueNow },
      count: { max: 1 },
      entity: { type: "reservation", id: "{id}", at: "first" },
    }),
    me.wrote(`${name} by them`, TABLES, { type: "reservation", id: `@${name}` }, "create"),
    ...(o.dueNow > 0 ? [row(`${name}: paid`, TABLES, me.mine(CHARGES), { expect: { amount: o.dueNow, refunded: 0, method: { id: methodId } } })] : []),
  ];
}

/**
 * What a plan claims on the restaurant site, in the tables journeys' own words (../tables/kit.mjs): every restaurant
 * it books at or reads tables of, `tables:restaurant:<id>`, so no other journey of the corpus is written there.
 */
export const claimRestaurants = (...restaurants) => restaurants.flat().map((r) => `tables:restaurant:${r.restaurantId ?? r.id ?? r}`);
