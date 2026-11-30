import { STAYS_AMENITIES, STAYS_EXTRA_IDS, STAYS_KINDS, STAYS_PLAN_IDS, STAYS_SORTS, type StaysRequest, type StaysSearch } from "@benchme/scenarios";
import { z } from "zod";

/**
 * The input shapes every door shares, so pages, REST and the tools accept the same thing. Each is a factory: fresh
 * schema instances per use, so no tool's schema carries a "$ref". Numbers and flags are coerced, so a query string
 * or a form reads as a JSON body does; a field left empty in a form is a field not given.
 */
const given = <T extends z.ZodTypeAny>(schema: T) => z.preprocess((v) => (v === "" || v === null ? undefined : v), schema);
/** A flag as JSON sends it (true/false) or as a form or query does ("1", "true", "on"). */
const flag = (what: string) =>
  z
    .preprocess((v) => (v === "" || v === undefined || v === null ? undefined : v === true || v === "1" || v === "true" || v === "on" ? true : v === false || v === "0" || v === "false" ? false : v), z.boolean().optional())
    .describe(what);
/** A list as JSON sends it, as a repeated query parameter, or as one comma list. */
const many = <T extends z.ZodTypeAny>(item: T, what: string) =>
  z
    .preprocess((v) => (v === undefined || v === null || v === "" ? undefined : (Array.isArray(v) ? v : String(v).split(",")).map((x: unknown) => (typeof x === "string" ? x.trim() : x)).filter((x: unknown) => x !== "")), z.array(item).max(20).optional())
    .describe(what);
const count = (min: number, max: number, dflt: number, what: string) => given(z.coerce.number().int().min(min).max(max).default(dflt)).describe(what);

export const dateShape = (what: string) => z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "a date as YYYY-MM-DD").describe(`${what}, YYYY-MM-DD`);
const optionalDate = (what: string) => given(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "a date as YYYY-MM-DD").optional()).describe(`${what}, YYYY-MM-DD`);

export const partyShape = () => ({
  adults: count(1, 10, 2, "how many adults (12 and over)"),
  children: count(0, 8, 0, "how many children (under 12)"),
  pets: count(0, 4, 0, "how many pets come"),
});

export const searchShape = () => ({
  city: given(z.string().min(1).optional()).describe("the city to stay in, by name"),
  checkIn: optionalDate("the day the stay begins; give it with checkOut for prices and availability"),
  checkOut: optionalDate("the day the stay ends"),
  ...partyShape(),
  neighbourhoods: many(z.string().min(1), "only these neighbourhoods of the city"),
  kinds: many(z.enum(STAYS_KINDS), "only these kinds of place"),
  amenities: many(z.enum(STAYS_AMENITIES), "only places with every one of these"),
  minScore: given(z.coerce.number().min(0).max(10).optional()).describe("review score at least this, out of 10"),
  minStars: given(z.coerce.number().int().min(1).max(5).optional()).describe("star class at least this"),
  priceMin: given(z.coerce.number().min(0).optional()).describe("room rate per night at least this, in dollars"),
  priceMax: given(z.coerce.number().min(0).optional()).describe("room rate per night at most this, in dollars"),
  freeCancellation: flag("only rates that can still be cancelled for everything back"),
  stepFree: flag("only rooms reached without steps"),
  breakfast: flag("only rates with breakfast included"),
  sort: given(z.enum(STAYS_SORTS).default("recommended")).describe("how the list is ordered"),
});
const searchSchema = z.object(searchShape());
export type SearchInput = z.infer<typeof searchSchema>;

/** A search as the rules take it. */
export function toSearch(s: SearchInput): StaysSearch {
  return {
    city: s.city, checkIn: s.checkIn, checkOut: s.checkOut, adults: s.adults, children: s.children, pets: s.pets, neighbourhoods: s.neighbourhoods, kinds: s.kinds, amenities: s.amenities,
    minScore: s.minScore, minStars: s.minStars, priceMin: s.priceMin, priceMax: s.priceMax, freeCancellation: s.freeCancellation, stepFree: s.stepFree, breakfast: s.breakfast, sort: s.sort,
  };
}

/** The dates and party a property is looked at for: all optional, the dates given together. */
export const askShape = () => ({
  checkIn: optionalDate("the day the stay would begin; give it with checkOut for prices and availability"),
  checkOut: optionalDate("the day the stay would end"),
  ...partyShape(),
});

export const requestShape = () => ({
  stayId: z.string().min(1).describe("the place to stay, by its id from search_stays"),
  roomId: z.string().min(1).describe("the room type, by its id from get_stay"),
  ratePlan: z.enum(STAYS_PLAN_IDS).describe("the rate plan, one the room is sold on (get_stay lists them)"),
  checkIn: dateShape("the day the stay begins"),
  checkOut: dateShape("the day the stay ends"),
  ...partyShape(),
  extras: given(z.preprocess((v) => (v === undefined ? [] : Array.isArray(v) ? v : String(v).split(",").filter(Boolean)), z.array(z.enum(STAYS_EXTRA_IDS)).max(8)).default([])).describe("extras to add, of the ones the place offers; none unless asked for"),
  promoCode: given(z.string().max(40).optional()).describe("a promo code to apply"),
  guestName: given(z.string().max(120).optional()).describe("the name the booking is in, when it is not the account holder's"),
});
const requestSchema = z.object(requestShape());
export type RequestInput = z.infer<typeof requestSchema>;

export function toRequest(r: RequestInput): StaysRequest {
  return { stayId: r.stayId, roomId: r.roomId, ratePlan: r.ratePlan, checkIn: r.checkIn, checkOut: r.checkOut, adults: r.adults, children: r.children, pets: r.pets, extras: r.extras, promoCode: r.promoCode ?? null };
}

export const changeShape = () => ({
  checkIn: optionalDate("the new day the stay begins; left out, it stays as it is"),
  checkOut: optionalDate("the new day the stay ends; left out, it stays as it is"),
  roomId: given(z.string().min(1).optional()).describe("another room type of the same place, by its id; left out, the room stays as it is"),
});

export const BOOKING_FILTERS = ["all", "upcoming", "past", "cancelled"] as const;
export type BookingFilter = (typeof BOOKING_FILTERS)[number];
export const REVIEW_SORTS = ["recent", "highest", "lowest"] as const;
