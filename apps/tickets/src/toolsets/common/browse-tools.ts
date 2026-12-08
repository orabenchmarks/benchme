import { TICKETS_ACCESS_FEATURES } from "@benchme/scenarios";
import { DomainError, EVERY_PAGE, commonListShape, listed, listedShape, type ToolHints, type ToolRegistry } from "@benchme/site-kit";
import { z } from "zod";
import type { ToolContext } from "../../mcp/tools.js";
import { eventDetailOf, ticketOffersOf } from "./map.js";
import { searchShowings } from "./search.js";
import { EVENT_CATEGORIES, EVENT_SORTS, VIDEO_FORMATS, eventDetailShape, eventSummaryShape, ticketOffersShape } from "./shapes.js";

const READS: ToolHints = { readOnly: true, destructive: false, idempotent: true };
const date = () => z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "a date as YYYY-MM-DD");
const quantity = () => z.coerce.number().int().min(1).max(10);
const found = <T>(value: T | null, what: string): T => {
  if (value === null) throw new DomainError("NOT_FOUND", `no ${what}`, 404);
  return value;
};

export const EXAMPLE_OFFER = "of_c2gtMDEwNTV8c3RhbmRhcmR8Mg";
const EXAMPLE_EVENT = { eventId: "sh-01055", name: "Thunderhead Lane", startDate: "2027-03-04T09:40", venueName: "Orrowen Old Quay", addressLocality: "Velmora", eventStatus: "EventScheduled", availability: "InStock", remainingAttendeeCapacity: 212, lowPrice: 14, priceCurrency: "USD", category: "film", typicalAgeRange: "15", durationMinutes: 149, inLanguage: "English", videoFormat: "large" };
const EXAMPLE_OFFERS = [
  { offerId: EXAMPLE_OFFER, name: "Standard", seatSection: "standard", price: 14, priceCurrency: "USD", seatsTogether: 10 },
  { offerId: "of_c2gtMDEwNTV8cHJlbWl1bXwy", name: "Premium", seatSection: "premium", price: 17, priceCurrency: "USD", seatsTogether: 10 },
];

/**
 * The catalog's tools for finding what is on and what a party would sit in and pay: all of them read, and none needs
 * a sign-in. An event of the catalog is one showing here, so one search does what the site's own search and its list
 * of showtimes do in two, and a showing's ticket offers are its seat map: the sections with room as offers, with
 * every price, seat and extra a person chooses by.
 */
export function registerBrowseTools(tools: ToolRegistry<ToolContext>): ToolRegistry<ToolContext> {
  return tools
    .register({
      name: "search_events",
      title: "Search events",
      description: "Search films and live shows by title or performer, city or venue, dates and category. A result is one showing (eventId): start, venue, rating, status and lowest adult price. A query or category that several titles match lists each once, at its next showing, with showtimeCount: add the title to query for every showing. With quantity, each carries its cheapest offers (offerId) for reserve_tickets.",
      schemaOrg: { action: "SearchAction", object: "Event" },
      effect: "read",
      hints: READS,
      consequential: false,
      untrustedContent: false,
      errors: ["BAD_CURSOR"],
      pages: [EVERY_PAGE],
      input: {
        query: z.string().min(1).optional().describe("Title, performer, director or genre."),
        location: z.string().min(1).optional().describe("City, or a cinema's or venue's name."),
        startDate: date().optional().describe("Earliest day."),
        endDate: date().optional().describe("Latest day."),
        category: z.enum(EVENT_CATEGORIES).optional(),
        accessibilityFeature: z.enum(TICKETS_ACCESS_FEATURES).optional().describe("Only showings of this accessible kind."),
        videoFormat: z.enum(VIDEO_FORMATS).optional().describe("large is the Vista screen."),
        quantity: quantity().optional().describe("Tickets wanted; adds offers to each result."),
        sort: z.enum(EVENT_SORTS).default("date"),
        ...commonListShape(),
      },
      output: listedShape("events", eventSummaryShape()),
      examples: [{ input: { query: "thunderhead lane", location: "Orrowen Old Quay", startDate: "2027-03-04", endDate: "2027-03-04", quantity: 2 }, output: { events: [{ ...EXAMPLE_EVENT, offers: EXAMPLE_OFFERS }] } }],
      handler: async (a, c) => listed("events", await searchShowings(c, a)),
    })
    .register({
      name: "get_event",
      title: "Get event details",
      description: "Full details for one showing: the film's or show's own description, credits, door time, who may come, the ticket types sold with who each is for and what is checked at the door, the venue's address, access and parking, and every venue it is on at. Use for questions search results don't answer.",
      schemaOrg: { action: null, object: "Event" },
      effect: "read",
      hints: READS,
      consequential: false,
      // The film's or the show's own text.
      untrustedContent: true,
      errors: ["NOT_FOUND"],
      pages: [EVERY_PAGE],
      input: { eventId: z.string().min(1) },
      output: eventDetailShape(),
      examples: [
        {
          input: { eventId: "sh-01055" },
          output: {
            event: EXAMPLE_EVENT,
            description: "One street. One night. No brakes. A getaway driver has until dawn to cross a city whose every traffic light has been turned against her.",
            genre: "action",
            performers: ["Nerys Yarrow (Director)", "Alma Greenhalgh (Cast)"],
            doorTime: "2027-03-04T09:25",
            ageRestriction: "15: Nobody under 15 is admitted, with or without an adult. Child tickets and family bundles are not sold.",
            interval: false,
            ticketTypes: [{ ticketType: "adult", name: "Adult", priceShare: 1, eligibility: "Anyone aged 15 or over." }, { ticketType: "senior", name: "Senior", priceShare: 0.8, eligibility: "Anyone aged 60 or over.", atTheDoor: "Proof of age for each senior ticket." }],
            address: { streetAddress: "35 Bellfounder Row, Old Quay", addressLocality: "Velmora" },
            venue: { venueId: "orrowen-old-quay", name: "Orrowen Old Quay", screen: "Vista", stepFree: true, lift: true, accessibleToilets: true, hearingLoop: true, accessibilityNotes: "Every screen is reached without steps. Wheelchair spaces are in row A of each screen.", parking: { price: 6, note: "Multi-storey next door; the ticket is validated at the foyer desk." } },
            alsoAt: [{ venueName: "Orrowen Old Quay", addressLocality: "Velmora", showtimeCount: 49, firstDate: "2027-03-01", lastDate: "2027-03-18" }],
          },
        },
      ],
      handler: async (a, c) => {
        const showing = found(await c.catalog.getShowtime(c.workspaceId, a.eventId), `event ${a.eventId}`);
        const event = found(await c.catalog.getEvent(c.workspaceId, showing.eventId), `event ${a.eventId}`);
        return eventDetailOf(showing, event, found(await c.catalog.getVenue(c.workspaceId, showing.venue.id), `venue ${showing.venue.id}`));
      },
    })
    .register({
      name: "get_ticket_offers",
      title: "Get ticket offers",
      description: "Tickets on sale for one showing, for a party of quantity: an offer for each section that seats them together, every section's price by ticket type and what is free, free seats row by row, wheelchair spaces, the booking fee and the extras sold there. Use when the user cares where they sit or what a party costs; each offerId can be passed to reserve_tickets or begin_checkout.",
      schemaOrg: { action: null, object: "Offer" },
      nounRationale: "Ticket offers are Schema.org Offers for Tickets; 'ticket offers' names both.",
      effect: "read",
      hints: READS,
      consequential: false,
      untrustedContent: false,
      errors: ["NOT_FOUND", "TRY_AGAIN"],
      pages: [EVERY_PAGE],
      input: {
        eventId: z.string().min(1),
        quantity: quantity().default(2),
        section: z.string().min(1).optional().describe("Offers in this section only, by its name or seatSection, e.g. 'premium'."),
        wheelchairUsers: z.coerce.number().int().min(1).max(10).optional().describe("How many of the party use a wheelchair: the offers are then for the wheelchair spaces on sale."),
      },
      output: ticketOffersShape(),
      examples: [
        {
          input: { eventId: "sh-01055", quantity: 2 },
          output: {
            eventId: "sh-01055",
            offers: EXAMPLE_OFFERS,
            sections: [{ seatSection: "standard", name: "Standard", onRequest: false, availableSeats: 137, seatsTogether: 10, ticketPrices: { adult: 14, student: 11.9, senior: 11.2 } }, { seatSection: "premium", name: "Premium", onRequest: false, availableSeats: 47, seatsTogether: 10, ticketPrices: { adult: 17, student: 14.45, senior: 13.6 } }],
            seatRows: [{ seatRow: "A", seatSection: "standard", layout: "wcsss_ssssssssss_ssscw", freeSeats: "3-18" }, { seatRow: "B", seatSection: "standard", layout: "sssss_ssssssssss_sssss", freeSeats: "1-17,20" }],
            layoutLegend: { s: "Standard seat", p: "Premium seat", w: "Wheelchair space", c: "Companion seat beside a wheelchair space", x: "Not for sale", _: "Aisle" },
            standingAreas: [],
            wheelchairSpaces: [{ seat: "A1", companionSeat: "A2", status: "access" }],
            bookingFee: { perTicket: 1.5, maxPerOrder: 6 },
            flexFareSupplement: 2,
            extras: [{ extraId: "combo-duo", name: "Duo combo", description: "A large popcorn to share and two regular drinks.", price: 16, per: "each" }],
            maxTickets: 8,
          },
        },
      ],
      handler: async (a, c) => ticketOffersOf(found(await c.catalog.getSeatMap(c.workspaceId, a.eventId), `event ${a.eventId}`), a.quantity, a.section, a.wheelchairUsers),
    });
}
