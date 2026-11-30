import { TICKETS_ACCESS_FEATURES, TICKETS_EVENT_KINDS, TICKETS_FARES, TICKETS_FORMATS, TICKETS_TICKET_TYPES } from "@benchme/scenarios";
import { listShape } from "@benchme/site-kit";
import { z } from "zod";
import { EVENT_SORTS, SHOWTIME_SORTS } from "../services/catalog.js";

/**
 * The input shapes REST and the tools share, so every door accepts the same thing. Each is a factory: a fresh
 * schema for every field of every tool, so no published schema carries a "$ref". Bounds here are only what keeps a
 * request well-formed; what the site's policy allows (how many tickets, which types) is the rules' to refuse, with
 * a reason code.
 */
const date = (what: string) => z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "a date as YYYY-MM-DD").describe(`${what}, YYYY-MM-DD`);
const count = (what: string) => z.number().int().min(0).max(20).optional().describe(what);

const when = () => ({
  date: date("only that day").optional(),
  dateFrom: date("the first day").optional(),
  dateTo: date("the last day").optional(),
});

export const eventSearchShape = () => ({
  query: z.string().optional().describe("words from a title, a genre, or a performer's or director's name"),
  kind: z.enum(TICKETS_EVENT_KINDS).optional().describe("films, or one kind of live event"),
  city: z.string().optional().describe("a city by name: only what is on there"),
  ...when(),
  genre: z.string().optional().describe("a genre exactly as events carry it, e.g. comedy, horror, stand-up"),
  access: z.enum(TICKETS_ACCESS_FEATURES).optional().describe("only events with a showing of this accessible kind"),
  format: z.enum(TICKETS_FORMATS).optional().describe("only events with a showing in this format (large is the Vista screen)"),
  sort: z.enum(EVENT_SORTS).default("soonest").describe("soonest next showing first, by title, or cheapest adult ticket first"),
  ...listShape(),
});

export const showtimeListShape = () => ({
  eventId: z.string().optional().describe("the event's id, from search_events"),
  city: z.string().optional().describe("a city by name"),
  venueId: z.string().optional().describe("a venue's id"),
  ...when(),
  format: z.enum(TICKETS_FORMATS).optional().describe("2d, 3d, large (the Vista screen) or live"),
  access: z.enum(TICKETS_ACCESS_FEATURES).optional().describe("only showings of this accessible kind"),
  sort: z.enum(SHOWTIME_SORTS).default("soonest").describe("soonest first, or cheapest adult ticket first"),
  ...listShape(),
});

export const venueListShape = () => ({
  city: z.string().optional().describe("a city by name"),
  kind: z.enum(["cinema", "live"]).optional().describe("cinemas, or live venues"),
  ...listShape(),
});

export const orderListShape = () => ({
  when: z.enum(["upcoming", "past", "all"]).default("all").describe("orders for showings still to come, for showings that have been, or both (upcoming first)"),
  status: z.enum(["confirmed", "refunded"]).optional().describe("only orders in this state"),
  ...listShape(),
});

export const holdShape = () => ({
  showingId: z.string().min(1).describe("the showtime's id, from list_showtimes"),
  seats: z
    .array(z.object({ seat: z.string().min(1).describe('a seat label from the seat map, e.g. "F7"'), ticketType: z.enum(TICKETS_TICKET_TYPES).describe("the ticket type for that seat") }).strict())
    .optional()
    .describe("the seats by name, each with its ticket type; give this or bestAvailable, not both"),
  bestAvailable: z
    .object({
      tier: z.string().optional().describe("the tier to be in, from the seat map; left out, the cheapest that seats the party together"),
      adult: count("how many adult tickets"),
      child: count("how many child tickets"),
      student: count("how many student tickets"),
      senior: count("how many senior tickets"),
      family: count("how many seats on family bundles (a bundle is four seats)"),
    })
    .strict()
    .optional()
    .describe("let the site choose places side by side for a party; give this or seats, not both"),
  wheelchairUsers: z.number().int().min(0).max(20).optional().describe("how many of the party use a wheelchair"),
  fare: z.enum(TICKETS_FARES).optional().describe("standard (the default) or flex"),
  extras: z
    .array(z.object({ code: z.string().min(1).describe("the extra's code, from the seat map's extras"), quantity: z.number().int().min(1).max(20).optional().describe("how many, for an extra priced each; default 1") }).strict())
    .optional()
    .describe("extras to add to the order; none unless given"),
  exchangeOrderId: z.string().min(1).optional().describe("the id of one of your orders, to hold these places as an exchange of it"),
});
export const holdSchema = z.object(holdShape()).strict();

/** A query string as the schemas read it: a parameter left blank ("?date=") is one not given. */
export const blankless = (q: unknown): Record<string, unknown> => Object.fromEntries(Object.entries((q ?? {}) as Record<string, unknown>).filter(([, v]) => v !== "" && v !== undefined));
