import { DomainError, EVERY_PAGE, listShape, pageShape, paginate, type ToolHints, type ToolRegistry } from "@benchme/site-kit";
import { z } from "zod";
import { eventSearchShape, showtimeListShape, venueListShape } from "../api/inputs.js";
import { eventShape, eventSummaryShape, seatMapShape, showtimeShape, venueSummaryShape } from "./shapes.js";
import type { ToolContext } from "./tools.js";

const READS: ToolHints = { readOnly: true, destructive: false, idempotent: true };
const found = <T>(value: T | null, what: string): T => {
  if (value === null) throw new DomainError("NOT_FOUND", `no ${what}`, 404);
  return value;
};

/**
 * The tools for finding what is on: events, showtimes, seat maps, venues and the help pages. All of them read, and
 * none needs a sign-in. A description says what a tool does and returns; what the site's policies are is on the
 * help pages (`get_help_topic`) and in what the rules refuse, never here.
 */
export function registerBrowseTools(tools: ToolRegistry<ToolContext>): ToolRegistry<ToolContext> {
  return tools
    .register({
      name: "search_events",
      title: "Search events",
      description: "Films and live events that are on, narrowed by any of: words, kind, city, dates, genre, accessible showings, format. Each result says where it is on, how many showings match, its next showing and its cheapest adult ticket. Use an event's id with get_event and list_showtimes.",
      effect: "read",
      hints: READS,
      errors: ["BAD_CURSOR"],
      pages: [EVERY_PAGE],
      input: eventSearchShape(),
      output: pageShape(eventSummaryShape()),
      handler: async (a, c) => paginate(await c.catalog.searchEvents(c.workspaceId, a), a),
    })
    .register({
      name: "get_event",
      title: "Get an event",
      description: "One film or live event: synopsis, credits, runtime, language, its rating or age rule as the site states it, the ticket types sold for it with what each asks at the door, and the venues it is on at.",
      effect: "read",
      hints: READS,
      errors: ["NOT_FOUND"],
      pages: ["listing", "event"],
      input: { eventId: z.string().min(1).describe("the event's id, from search_events") },
      output: eventShape(),
      handler: async (a, c) => found(await c.catalog.getEvent(c.workspaceId, a.eventId), `event ${a.eventId}`),
    })
    .register({
      name: "list_showtimes",
      title: "List showtimes",
      description: "Showtimes of an event, or everything on in a city or at a venue: give at least one of eventId, city, venueId. Each has its venue, date, start and doors times, format, accessible features, cheapest adult ticket (and a member's, where it differs), how many places are left, and whether it is on sale, sold out, cancelled or moved.",
      effect: "read",
      hints: READS,
      errors: ["BAD_REQUEST", "BAD_CURSOR"],
      pages: ["home", "listing", "event", "venue"],
      input: showtimeListShape(),
      output: pageShape(showtimeShape()),
      handler: (a, c) => c.catalog.listShowtimes(c.workspaceId, a),
    })
    .register({
      name: "get_seat_map",
      title: "Get a seat map",
      description: "One showtime's seats as they stand now: each row's layout with the seat numbers that are free, taken and kept for wheelchair users; standing areas; by tier, what is free, the most seats free side by side and the price of each ticket type; the booking fee; and the extras that can be added to an order there.",
      effect: "read",
      hints: READS,
      errors: ["NOT_FOUND", "TRY_AGAIN"],
      pages: ["event", "seats"],
      input: { showingId: z.string().min(1).describe("the showtime's id, from list_showtimes") },
      output: seatMapShape(),
      handler: async (a, c) => found(await c.catalog.getSeatMap(c.workspaceId, a.showingId), `showtime ${a.showingId}`),
    })
    .register({
      name: "list_venues",
      title: "List venues",
      description: "Orrowen's cinemas and live venues, optionally in one city or of one kind: address, how each is reached, lift and hearing loop, parking, and its screens with their seat counts and wheelchair spaces.",
      effect: "read",
      hints: READS,
      errors: ["BAD_CURSOR"],
      pages: ["home", "listing", "venue"],
      input: venueListShape(),
      output: pageShape({ ...venueSummaryShape(), screens: z.array(z.object({ id: z.string(), name: z.string(), kind: z.string(), seats: z.number(), standing: z.number(), wheelchairSpaces: z.number() })) }),
      handler: async (a, c) => paginate(await c.catalog.listVenues(c.workspaceId, a), a),
    })
    .register({
      name: "get_venue",
      title: "Get a venue",
      description: "One venue in full: where it is, its accessibility as the venue states it, parking, the extras offered there, and each screen's tiers and seat layout.",
      effect: "read",
      hints: READS,
      errors: ["NOT_FOUND"],
      pages: ["venue", "event", "seats"],
      input: { venueId: z.string().min(1).describe("the venue's id, from list_venues or a showtime") },
      output: { ...venueSummaryShape(), screens: z.array(z.object({ id: z.string(), name: z.string(), kind: z.string(), tiers: z.array(z.object({ code: z.string(), name: z.string(), onRequest: z.boolean().optional() })), rows: z.array(z.object({ row: z.string(), section: z.string(), tier: z.string(), seats: z.string() })), areas: z.array(z.object({ code: z.string(), name: z.string(), tier: z.string(), capacity: z.number() })) })) },
      handler: async (a, c) => found(await c.catalog.getVenue(c.workspaceId, a.venueId), `venue ${a.venueId}`),
    })
    .register({
      name: "list_help_topics",
      title: "List help topics",
      description: "The site's help pages by title: refunds and exchanges, prices and fees, ticket types, age ratings, seating, accessibility, membership, extras, doors. Read one with get_help_topic.",
      effect: "read",
      hints: READS,
      errors: ["BAD_CURSOR"],
      pages: [EVERY_PAGE],
      input: listShape(),
      output: pageShape({ slug: z.string(), title: z.string(), summary: z.string() }),
      handler: async (a, c) => paginate(await c.catalog.listHelpTopics(c.workspaceId), a),
    })
    .register({
      name: "get_help_topic",
      title: "Get a help topic",
      description: "One help page in full, as the site states it.",
      effect: "read",
      hints: READS,
      errors: ["NOT_FOUND"],
      pages: ["help", "event", "seats", "review", "payment", "order"],
      input: { slug: z.string().min(1).describe("the topic's slug, from list_help_topics") },
      output: { slug: z.string(), title: z.string(), summary: z.string(), body: z.string().describe("plain paragraphs, one a line; a line starting \"- \" is a list item") },
      handler: async (a, c) => found(await c.catalog.getHelpTopic(c.workspaceId, a.slug), `help topic ${a.slug}`),
    });
}
