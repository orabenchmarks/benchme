import { TablesTypes as T } from "@benchme/scenarios";
import { EVERY_PAGE, SIGN_IN_REQUIRED_CODE, ToolRegistry, commonListShape, listed, listedShape, paginate, signedIn, type ToolHints } from "@benchme/site-kit";
import { z } from "zod";
import { notFound, type ToolContext } from "../../mcp/context.js";
import { registerCommonBookingTools, type TablesCommonDeps } from "./booking-tools.js";
import { CANCELLATION_POLICY, DINING_ROOM_SLOT, RESERVATION, RESTAURANT, SLOT } from "./examples.js";
import { SORT_OF, amenitiesOf, detailOf, priceBandOf, reservationDetailOf, reservationOf, summaryOf, waitlistEntryOf } from "./map.js";
import { placeOf } from "./place.js";
import { AMENITIES, INCLUDES, PRICE_RANGES, RESTAURANT_SORTS, date, partyShape, reservationDetailShape, reservationListShape, restaurantDetailShape, restaurantSummaryShape, time } from "./shapes.js";

const READS: ToolHints = { readOnly: true, destructive: false, idempotent: true };

/**
 * Thistlecombe Tables' `common` tools: the table-reservation part of the WebMCP common-tools catalog's
 * food-and-dining domain and its shared reservation tools, in the catalog's names, over the same rules the site's own
 * tools, its REST API and its pages run (`TablesRepo`, with the ledger kept), so what they leave in the site's rows
 * and ledger is what those leave. Here: finding a restaurant and a table, and reading what is the visitor's. The ones
 * that hold, reserve, change and undo are in ./booking-tools.ts.
 *
 * How they differ from the site's own tools is the catalog's design:
 * - one small set on every page, not a tool per control of each page;
 * - a search with a date, a time and a party answers with slots, and `reserve_table` takes a slot: finding and
 *   reserving a table is two calls. The site still holds the table and then books the hold underneath;
 * - a restaurant's page, its menu and its day are one read (`get_restaurant`), by the sections asked for;
 * - what a table takes is paid with a saved payment method, the default unless one is named. No tool takes a card;
 * - no tool signs anybody in: a person does that on the site's sign-in page.
 *
 * What the catalog's domain has and this site does not sell (delivery and pickup orders, a cart, a courier to track)
 * is left out. So is what the site does that neither the catalog nor a journey written for the site asks of a tool:
 * a line is joined, and a private dining request sent, on the restaurant's own page.
 */
export function tablesCommonTools(d: TablesCommonDeps): ToolRegistry<ToolContext> {
  const tools = new ToolRegistry<ToolContext>({ vertical: "dining" })
    .register({
      name: "search_restaurants",
      title: "Search restaurants",
      description: "Find restaurants by name, cuisine, city or neighbourhood, price and what they have. With date, time and partySize each result lists its free seating times within an hour of that time as slots (slotId) for reserve_table; get_restaurant says where each table is and what it takes.",
      schemaOrg: { action: "SearchAction", object: "Restaurant" },
      effect: "read",
      hints: READS,
      consequential: false,
      untrustedContent: false,
      requiresAuth: false,
      errors: ["BAD_CURSOR"],
      pages: [EVERY_PAGE],
      input: {
        query: z.string().max(120).optional().describe("Words of the name, cuisine or description."),
        location: z.string().min(1).optional().describe("City or neighbourhood, by name. Left out: every city."),
        date: date().optional().describe("YYYY-MM-DD: each result then says whether it opens that day."),
        time: time().optional().describe("HH:MM, 24 hour."),
        ...partyShape(),
        servesCuisine: z.enum(T.CUISINES).optional(),
        maxPriceRange: z.enum(PRICE_RANGES).optional().describe("The dearest band to include."),
        amenityFeature: z.array(z.enum(AMENITIES)).max(13).optional().describe("Every one of these: what the place has, and what its kitchen provides."),
        sort: z.enum(RESTAURANT_SORTS).default("rating"),
        ...commonListShape(),
      },
      output: listedShape("items", restaurantSummaryShape()),
      examples: [{ input: { location: "Velmora", servesCuisine: "lebanese", date: "2027-03-12", time: "19:30", partySize: 2 }, output: { items: [{ ...RESTAURANT, opensOnDate: true, availableSlots: [{ slotId: SLOT, startTime: "2027-03-12T19:30" }] }] } }],
      handler: async (a, c) => {
        // The cities and neighbourhoods a location is read against are the ones the site's restaurants are in.
        const place = placeOf(a.location, a.location === undefined ? [] : await c.tables.searchRestaurants(c.workspaceId, {}));
        const found = await c.tables.searchRestaurants(c.workspaceId, {
          q: a.query, city: place.city, neighbourhood: place.neighbourhood, cuisine: a.servesCuisine, maxPriceBand: a.maxPriceRange ? priceBandOf(a.maxPriceRange) : undefined,
          ...amenitiesOf(a.amenityFeature), date: a.date, time: a.time, partySize: a.partySize, children: a.numChildren, sort: SORT_OF[a.sort],
        });
        const asked = a.date !== undefined && a.time !== undefined ? { date: a.date, partySize: a.partySize, children: a.numChildren } : null;
        return listed("items", paginate(place.narrow(found).map((card) => summaryOf(card, asked)), a));
      },
    })
    .register({
      name: "get_restaurant",
      title: "Get restaurant details and menu",
      description: "Full details for one restaurant: where it is, seating areas, opening hours and closures, the menu with allergens and diets, set and tasting menus, and its house rules. With date, the day's bookable slots for the party: each seating time by area with the deposit or prepayment it takes. Use for what search results don't cover; request only the sections you need.",
      schemaOrg: { action: null, object: "Restaurant" },
      effect: "read",
      hints: READS,
      consequential: false,
      // The restaurant's own words: its description and its house rules.
      untrustedContent: true,
      requiresAuth: false,
      errors: ["NOT_FOUND", "BAD_REQUEST", "BAD_PARTY", "IN_THE_PAST", "OUTSIDE_BOOKING_WINDOW", "PARTY_TOO_LARGE", "TRY_AGAIN"],
      pages: [EVERY_PAGE],
      input: { restaurantId: z.string().min(1), date: date().optional().describe("YYYY-MM-DD: adds that day's slots."), ...partyShape(), include: z.array(z.enum(INCLUDES)).max(4).optional().describe("Sections to return (default all).") },
      output: restaurantDetailShape(),
      examples: [
        {
          input: { restaurantId: "r-vlm-01", date: "2027-03-12", partySize: 2, include: ["slots"] },
          output: {
            restaurant: { ...RESTAURANT, opensOnDate: true, availableSlots: [{ slotId: DINING_ROOM_SLOT, startTime: "2027-03-12T19:30", endTime: "2027-03-12T21:00", seatingType: "dining-room", dueNow: 40, priceCurrency: "USD", depositPerPerson: 20, depositReason: "prime-time" }] },
            description: "A Lebanese dining room on the water in Old Quay.",
            address: { streetAddress: "90 Wharf Street, Old Quay, Velmora", addressLocality: "Velmora" },
            telephone: "555-0200",
            dressCode: "smart-casual",
            seating: [{ seatingType: "dining-room", name: "Dining room", largestParty: 8 }],
          },
        },
      ],
      handler: async (a, c) => {
        const want = new Set<string>(a.include ?? INCLUDES);
        const view = (await c.tables.getRestaurant(c.workspaceId, a.restaurantId)) ?? notFound(`restaurant ${a.restaurantId}`);
        const day = a.date !== undefined && want.has("slots") ? await c.tables.findTables(c.workspaceId, view.id, { date: a.date, partySize: a.partySize, children: a.numChildren }) : null;
        const menu = want.has("menu") ? await c.tables.listMenu(c.workspaceId, view.id, {}) : null;
        return detailOf(view, { want, day, menu });
      },
    })
    .register({
      name: "list_reservations",
      title: "List my reservations",
      description: "List the signed-in user's table reservations, soonest first. Each item includes status, time, party, what was paid, and whether it can still be cancelled and what that would give back, so cancel_reservation or update_reservation can be called directly. Also lists the waitlists the user is on, with their place in line.",
      schemaOrg: { action: null, object: "Reservation" },
      effect: "read",
      hints: READS,
      consequential: false,
      untrustedContent: false,
      requiresAuth: true,
      errors: [SIGN_IN_REQUIRED_CODE, "BAD_CURSOR"],
      pages: [EVERY_PAGE],
      input: {
        timeframe: z.enum(["upcoming", "past", "all"]).default("upcoming").describe("all includes cancelled ones."),
        reservationType: z.enum(["FoodEstablishmentReservation"]).optional(),
        query: z.string().max(120).optional().describe("Filter by the restaurant's name."),
        ...commonListShape(),
      },
      output: reservationListShape(),
      examples: [{ input: { timeframe: "upcoming" }, output: { reservations: [RESERVATION] } }],
      handler: async (a, c) => {
        const email = await signedIn(c.callers);
        // "Upcoming" is what the site's own front page lists as a diner's next tables: confirmed, and still to come.
        const filter = a.timeframe === "upcoming" ? { when: "upcoming" as const, status: "confirmed" as const } : a.timeframe === "past" ? { when: "past" as const } : {};
        const query = a.query?.trim().toLowerCase();
        const named = <X extends { restaurantName: string }>(x: X): boolean => !query || x.restaurantName.toLowerCase().includes(query) || query.includes(x.restaurantName.toLowerCase());
        const reservations = (await c.tables.listReservations(c.workspaceId, email, filter)).filter(named);
        const waiting = a.timeframe === "past" || a.cursor !== undefined ? [] : (await c.tables.listWaitlist(c.workspaceId, email)).filter((entry) => entry.status === "waiting" && named(entry));
        return { ...listed("reservations", paginate(reservations.map(reservationOf), a)), ...(waiting.length > 0 ? { waitlistEntries: waiting.map(waitlistEntryOf) } : {}) };
      },
    })
    .register({
      name: "get_reservation",
      title: "Get reservation details",
      description: "Full details of one table reservation by its confirmation number: the name it is under, the table, what was paid, and, while it stands, until when cancelling is free and what cancelling now would give back and keep.",
      schemaOrg: { action: null, object: "Reservation" },
      effect: "read",
      hints: READS,
      consequential: false,
      untrustedContent: false,
      requiresAuth: true,
      errors: [SIGN_IN_REQUIRED_CODE, "NOT_FOUND"],
      pages: [EVERY_PAGE],
      input: { reservationId: z.string().min(1).describe("Reservation id, which is the confirmation number shown to the user.") },
      output: reservationDetailShape(),
      examples: [{ input: { reservationId: "TC-700001" }, output: { reservation: RESERVATION, underName: "Birgit Nakagawa", cancellationPolicy: CANCELLATION_POLICY, dateCreated: "2027-03-01T09:00:00Z" } }],
      handler: async (a, c) => reservationDetailOf((await c.tables.getReservation(c.workspaceId, await signedIn(c.callers), a.reservationId)) ?? notFound(`reservation ${a.reservationId}`)),
    });
  return registerCommonBookingTools(tools, d);
}
