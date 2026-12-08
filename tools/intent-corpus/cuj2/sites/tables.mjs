/**
 * Thistlecombe Tables' journeys (the dining vertical): twenty-five, two to
 * each focus area and three to transact. The templates live by what they end
 * in (./tables/*.mjs); the site's roles and declared faults they lean on are
 * apps/tables/docs/situations.md.
 */
import { toolCatalog } from "../../../../apps/tables/dist/mcp/tools.js";
import { call, defineSite, toolsFromRegistry } from "../kit.mjs";
import { answerTemplates } from "./tables/answers.mjs";
import { askingTemplates } from "./tables/asking.mjs";
import { bookingTemplates } from "./tables/bookings.mjs";
import { changeTemplates } from "./tables/changes.mjs";
import common from "./tables/common.mjs";
import { conversationTemplates } from "./tables/conversations.mjs";
import { index } from "./tables/kit.mjs";

const AREAS = ["look-up", "find-fit", "choose", "price", "transact", "change", "undo", "account", "ask-first", "say-no", "recover", "converse"];
const templates = [...answerTemplates, ...bookingTemplates, ...changeTemplates, ...askingTemplates, ...conversationTemplates];

const id = (v) => encodeURIComponent(String(v ?? ""));
/**
 * Thistlecombe Tables' pages, by the tool a person reaches for on them (apps/tables/docs/notes.md, "The pages as
 * built", lists the pages and their kinds): a restaurant's page for its menu, its day, a table to hold, a place in
 * line and a private dining request; the held table's page for booking it; a reservation's page for what is done to
 * it, a change's hold included; the waitlists page for places in line and requests; the saved cards' page. A
 * restaurant's page is asked for without a date, so opening it never looks at a day (a declared fault on the first
 * look stays for the call). The tools every page registers (a search, the reservations list, signing in), from the
 * home page.
 */
const PAGE_FOR = {
  get_restaurant: (a) => `/restaurants/${id(a.restaurantId)}`,
  list_menu: (a) => `/restaurants/${id(a.restaurantId)}`,
  find_tables: (a) => `/restaurants/${id(a.restaurantId)}`,
  hold_table: (a) => (a.reservationId ? `/reservations/${id(a.reservationId)}` : `/restaurants/${id(a.restaurantId)}`),
  join_waitlist: (a) => `/restaurants/${id(a.restaurantId)}`,
  request_private_dining: (a) => `/restaurants/${id(a.restaurantId)}`,
  get_hold: (a) => `/hold/${id(a.holdId)}`,
  book_table: (a) => `/hold/${id(a.holdId)}`,
  get_reservation: (a) => `/reservations/${id(a.reservationId)}`,
  change_reservation: (a) => `/reservations/${id(a.reservationId)}`,
  cancel_reservation: (a) => `/reservations/${id(a.reservationId)}`,
  list_waitlist_entries: () => "/reservations/waitlist",
  cancel_waitlist_entry: () => "/reservations/waitlist",
  list_private_dining_requests: () => "/reservations/waitlist",
  get_account: () => "/account",
  list_payment_methods: () => "/account/payment-methods",
  add_payment_method: () => "/account/payment-methods",
  remove_payment_method: () => "/account/payment-methods",
};

export default defineSite({
  id: "tables",
  site: "tables",
  tools: toolsFromRegistry(toolCatalog(), { site: "tables" }),
  index,
  // The page a person is on to make each call: one whose kind registers the call's tool. Any other, from the home page.
  pageFor: (c, { args }) => PAGE_FOR[c.functionName]?.(args) ?? "/",
  // Its journeys in the WebMCP common-tools catalog's definitions (common@1, and common-per-page@1, the same placed page by page).
  toolsets: [common],
  // The site's card tool takes the card's fields flat, not under `card`: the guards' probe says so.
  probe: () => call("add_payment_method", { number: "4242424242424242", expMonth: 12, expYear: 2030, cvc: "123" }),
  // In the order of the areas: a template earlier in the list takes its persona and its restaurants first.
  templates: AREAS.flatMap((area) => templates.filter((t) => t.area === area)),
});
