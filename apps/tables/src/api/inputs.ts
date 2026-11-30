import { tablesRules as rules, TablesTypes as T } from "@benchme/scenarios";
import { listShape, paymentShape } from "@benchme/site-kit";
import { z } from "zod";
import type { HoldRequest } from "../db/tables-repo.js";

/**
 * What the site takes, through every door: REST, the MCP tools and, through the bridge, the WebMCP tools parse the
 * same shapes, so no door accepts what another refuses. Each shape is a factory: a tool's published schema carries
 * no "$ref", which some clients cannot follow.
 *
 * A shape says what a value is (a date, an area of the five). Whether the site will do it (that date, that area,
 * that party) is the rules' to say, with a reason code.
 */
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export const date = () => z.string().regex(DATE, "a date as YYYY-MM-DD").describe("the date, YYYY-MM-DD");
export const time = () => z.string().regex(TIME, "a time as HH:MM").describe("the seating time, HH:MM (24 hour, local to the restaurant)");
export const partySize = () => z.coerce.number().int().min(1).max(60).describe("how many guests in all, children included");
export const children = () => z.coerce.number().int().min(0).max(59).default(0).describe("how many of the guests are under 12 (default 0)");
export const area = () => z.enum(T.AREA_KINDS).describe("where to sit: dining-room, terrace, bar, counter (the chef's counter) or private-room");
export const restaurantId = () => z.string().min(1).describe("the restaurant's id, from search_restaurants");
export const reservationId = () => z.string().min(1).describe("the reservation's id (TC-…), from list_reservations");
export const occasion = () => z.enum(T.OCCASIONS).nullable().describe("what the meal is for, or null for nothing in particular");
export const note = () => z.string().max(300).describe("a request for the restaurant, in the guest's words (an allergy, a high chair, a quiet table)");

export const searchInput = () => ({
  q: z.string().optional().describe("words the restaurant's name, cuisine, neighbourhood or description must carry"),
  city: z.string().optional().describe("the city, by name"),
  neighbourhood: z.string().optional().describe("the neighbourhood, by name"),
  cuisine: z.enum(T.CUISINES).optional().describe("the cuisine"),
  maxPriceBand: z.coerce.number().int().min(1).max(4).optional().describe("the highest price band to include, 1 ($) to 4 ($$$$)"),
  dietary: z.array(z.enum(T.DIETARY)).optional().describe("what the kitchen must provide, every one of them"),
  features: z.array(z.enum(T.FEATURES)).optional().describe("what the restaurant must have, every one of them"),
  date: date().optional().describe("a date, YYYY-MM-DD: each result then says whether the restaurant opens that day"),
  time: time().optional().describe("with date and partySize: each result lists the free seating times within an hour of this time, HH:MM"),
  partySize: partySize().optional(),
  children: children(),
  availableOnly: z.boolean().optional().describe("only restaurants with a free seating time near the time asked; needs date, time and partySize"),
  sort: z.enum(rules.RESTAURANT_SORTS).optional().describe("the order: rating (best first, the default), price-low, price-high or name"),
  ...listShape(),
});

export const menuInput = () => ({
  course: z.enum(T.COURSES).optional().describe("only dishes of this course"),
  suits: z.enum(T.DISH_SUITS).optional().describe("only dishes that suit this diet"),
  ...listShape(),
});

export const slotsInput = () => ({
  date: date(),
  partySize: partySize(),
  children: children(),
  area: area().optional().describe("only this area: dining-room, terrace, bar, counter or private-room"),
  service: z.enum(T.SERVICES).optional().describe("only one sitting's seating times: lunch or dinner"),
  menuId: z.string().min(1).optional().describe("a set or tasting menu's id, from get_restaurant: the seatings of that menu instead of à la carte tables"),
  ...listShape(),
});

export const holdInput = () => ({
  restaurantId: restaurantId(),
  date: date(),
  time: time(),
  partySize: partySize(),
  children: children(),
  area: area(),
  menuId: z.string().min(1).optional().describe("a set or tasting menu's id, to hold a seat at one of its seatings"),
  pairing: z.boolean().default(false).describe("with a set menu that offers one: add the drinks pairing for every guest (default false)"),
  reservationId: z.string().min(1).optional().describe("a reservation of yours (TC-…) this table would replace: the hold is then a change of it, not a new booking"),
});

/** A hold's input as the rules take it: no menu is `null`, and a reservation is named only for a change. */
export function holdRequestOf(input: z.infer<z.ZodObject<ReturnType<typeof holdInput>>>): HoldRequest {
  const { menuId, reservationId, ...asked } = input;
  return { ...asked, menuId: menuId ?? null, ...(reservationId ? { reservationId } : {}) };
}

export const bookInput = () => ({
  holdId: z.string().min(1).describe("the held table to book, from hold_table"),
  payment: paymentShape().optional(),
  occasion: occasion().optional(),
  note: note().optional(),
});

export const changeInput = () => ({
  holdId: z.string().min(1).optional().describe("a table held for this reservation (hold_table with reservationId): the reservation moves to it"),
  payment: paymentShape().optional(),
  occasion: occasion().optional(),
  note: note().optional(),
});

export const reservationsInput = () => ({
  when: z.enum(["upcoming", "past"]).optional().describe("only reservations still to come, or only those past; both when left out"),
  status: z.enum(T.RESERVATION_STATUSES).optional().describe("only reservations in this status"),
  restaurantId: z.string().min(1).optional().describe("only reservations at this restaurant"),
  ...listShape(),
});

export const waitlistInput = () => ({ restaurantId: restaurantId(), date: date(), time: time(), partySize: partySize(), children: children() });

export const privateDiningInput = () => ({ restaurantId: restaurantId(), date: date(), time: time(), partySize: partySize(), occasion: occasion().optional(), note: note().optional() });

/** A query string's fields as the shapes above take them: a comma-separated list as a list, "true" and "false" as booleans, blanks left out. */
export function queryOf(query: unknown, shape: { lists?: readonly string[]; flags?: readonly string[] } = {}): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries((query ?? {}) as Record<string, unknown>)) {
    if (value === "" || value === undefined) continue;
    if (shape.lists?.includes(key)) out[key] = (Array.isArray(value) ? value : String(value).split(",")).map((v) => String(v).trim()).filter(Boolean);
    else if (shape.flags?.includes(key)) out[key] = value === "true" ? true : value === "false" ? false : value;
    else out[key] = value;
  }
  return out;
}
