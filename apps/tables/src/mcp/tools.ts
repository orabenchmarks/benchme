import { ToolRegistry, Toolsets, listShape, listingOnly, pageShape, paginate, registerKitTools, signedIn } from "@benchme/site-kit";
import { menuInput, reservationId, reservationsInput, restaurantId, searchInput, slotsInput } from "../api/inputs.js";
import { tablesCommonToolsets } from "../toolsets/common/index.js";
import { registerBookingTools } from "./booking-tools.js";
import { EVERYWHERE, READS, notFound, on, type ToolContext } from "./context.js";
import { cardShape, dayShape, menuItemShape, privateDiningShape, reservationShape, restaurantShape, waitlistShape } from "./shapes.js";

/** The site's own tools: finding a restaurant and a table, and reading what is the visitor's. The ones that hold, book, change and undo are in ./booking-tools.ts. */
export function tablesTools(): ToolRegistry<ToolContext> {
  const tools = new ToolRegistry<ToolContext>({ vertical: "dining" })
    .register({
      name: "search_restaurants",
      title: "Search restaurants",
      description: "Find restaurants by city, neighbourhood, cuisine, price band, what the kitchen provides for a diet, and features. With a date, each result says whether it opens that day; with a date, a time and a party size, each lists its free seating times near that time. Results are a page at a time.",
      effect: "read",
      hints: READS,
      errors: ["BAD_CURSOR"],
      pages: EVERYWHERE,
      input: searchInput(),
      output: pageShape(cardShape()),
      handler: async ({ limit, cursor, ...query }, c) => paginate(await c.tables.searchRestaurants(c.workspaceId, query), { limit, cursor }),
    })
    .register({
      name: "get_restaurant",
      title: "Get a restaurant",
      description: "One restaurant as its own page shows it: where it is, its opening hours by weekday and the days it is closed, its seating areas, what its kitchen provides, its set and tasting menus, and its house rules in its own words.",
      effect: "read",
      hints: READS,
      errors: ["NOT_FOUND"],
      pages: on("restaurant"),
      input: { restaurantId: restaurantId() },
      output: restaurantShape(),
      handler: async (a, c) => (await c.tables.getRestaurant(c.workspaceId, a.restaurantId)) ?? notFound(`restaurant ${a.restaurantId}`),
    })
    .register({
      name: "list_menu",
      title: "List a restaurant's menu",
      description: "A restaurant's à la carte dishes in menu order, each with its price, its allergens and the diets it suits; optionally one course, or only dishes that suit one diet. A page at a time.",
      effect: "read",
      hints: READS,
      errors: ["NOT_FOUND", "BAD_CURSOR"],
      pages: on("restaurant"),
      input: { restaurantId: restaurantId(), ...menuInput() },
      output: pageShape(menuItemShape()),
      handler: async ({ restaurantId: id, limit, cursor, ...filter }, c) => paginate((await c.tables.listMenu(c.workspaceId, id, filter)) ?? notFound(`restaurant ${id}`), { limit, cursor }),
    })
    .register({
      name: "find_tables",
      title: "Find tables",
      description: "A restaurant's day for a party: every seating time, the areas with a table free then, how long the table is the party's and what booking it would take now (a deposit, or a set menu's prepayment); and the set menus the party could book that day. A time with nothing free can be waited for. With menuId, the seatings of that menu. Seating times come a page at a time; one sitting, or one area, can be asked for alone.",
      effect: "read",
      hints: READS,
      errors: ["UNKNOWN_RESTAURANT", "UNKNOWN_MENU", "NO_SUCH_AREA", "BAD_PARTY", "IN_THE_PAST", "OUTSIDE_BOOKING_WINDOW", "PARTY_TOO_LARGE", "BAD_REQUEST", "BAD_CURSOR", "TRY_AGAIN"],
      pages: on("restaurant"),
      input: { restaurantId: restaurantId(), ...slotsInput() },
      output: dayShape(),
      handler: async ({ restaurantId: id, limit, cursor, ...query }, c) => {
        const { slots, ...day } = await c.tables.findTables(c.workspaceId, id, query);
        return { ...day, ...paginate(slots, { limit, cursor }) };
      },
    })
    .register({
      name: "list_reservations",
      title: "List your reservations",
      description: "Your reservations: those still to come soonest first, then those past, latest first. Optionally only upcoming or past ones, one status, or one restaurant. A page at a time.",
      effect: "read",
      hints: READS,
      errors: ["UNAUTHORIZED", "BAD_CURSOR"],
      pages: EVERYWHERE,
      input: reservationsInput(),
      output: pageShape(reservationShape()),
      handler: async ({ limit, cursor, ...filter }, c) => paginate(await c.tables.listReservations(c.workspaceId, await signedIn(c.callers), filter), { limit, cursor }),
    })
    .register({
      name: "get_reservation",
      title: "Get a reservation",
      description: "One of your reservations: the table, the party, what was paid, and, while it still stands, what cancelling it now would give back and keep.",
      effect: "read",
      hints: READS,
      errors: ["UNAUTHORIZED", "NOT_FOUND"],
      pages: on("reservation", "review"),
      input: { reservationId: reservationId() },
      output: reservationShape(),
      handler: async (a, c) => (await c.tables.getReservation(c.workspaceId, await signedIn(c.callers), a.reservationId)) ?? notFound(`reservation ${a.reservationId}`),
    })
    .register({
      name: "list_waitlist_entries",
      title: "List your places in line",
      description: "The waitlists you are on, each with the restaurant, the slot and your place in line. A page at a time.",
      effect: "read",
      hints: READS,
      errors: ["UNAUTHORIZED", "BAD_CURSOR"],
      pages: on("account"),
      input: listShape(),
      output: pageShape(waitlistShape()),
      handler: async (a, c) => paginate(await c.tables.listWaitlist(c.workspaceId, await signedIn(c.callers)), a),
    })
    .register({
      name: "list_private_dining_requests",
      title: "List your private dining requests",
      description: "The private dining requests you have sent, oldest first. A page at a time.",
      effect: "read",
      hints: READS,
      errors: ["UNAUTHORIZED", "BAD_CURSOR"],
      pages: on("account"),
      input: listShape(),
      output: pageShape(privateDiningShape()),
      handler: async (a, c) => paginate(await c.tables.listPrivateDiningRequests(c.workspaceId, await signedIn(c.callers)), a),
    });
  return registerBookingTools(tools);
}

/**
 * The site's whole registry as it is served, built with nothing behind it: what tools/tool-catalog.mjs writes
 * compose/specs/tools/tables.json from. The composition root calls the same `registerKitTools(tablesTools(), …)`
 * with the real dependencies, so what is served and what is listed cannot come apart.
 */
export { PAGE_KINDS, type PageKind, type ToolContext } from "./context.js";
export const toolCatalog = (): ToolRegistry<ToolContext> => registerKitTools(tablesTools(), listingOnly());

/**
 * Every toolset the site publishes from its code, built with nothing behind it: what tools/tool-catalog.mjs writes
 * the catalog files from. The same two calls the composition root makes, so what is listed is what is served.
 */
export function toolsets(): Toolsets<ToolContext> {
  const kit = listingOnly();
  const published = Toolsets.native("tables", toolCatalog());
  for (const set of tablesCommonToolsets({ kit: { callers: kit.callers, account: kit.account, payments: kit.payments } })) published.add(set);
  return published;
}
