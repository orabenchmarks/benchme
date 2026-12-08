/**
 * Larchmere Stays (apps/stays): its 25 journeys of cuj-v2, written against the site's rows and rules
 * (packages/scenarios/src/sites2/stays) and the roles it gives its personas (apps/stays/docs/situations.md). The
 * templates are in ./stays/, by what they end in; the order below is the order personas are taken in, the strictest
 * needs first, so a template that can take anyone does not take the one persona a stricter one can use.
 *
 * Tools are the site's own registry (what tools/tool-catalog.mjs reads), so every reference call is parsed against
 * the tool's zod input. `pageFor` names the page a person is on to make each call, for the proof's WebMCP pass: a
 * stay's own page to look at and price it, the payment page of a quote to book it, a booking's page to change or
 * cancel it.
 */
import { toolCatalog } from "../../../../apps/stays/dist/mcp/tools.js";
import { call, defineSite, toolsFromRegistry } from "../kit.mjs";
import { answerTemplates } from "./stays/answers.mjs";
import { bookingTemplates } from "./stays/bookings.mjs";
import common from "./stays/common.mjs";
import { converseTemplates } from "./stays/converse.mjs";
import { SITE, indexStays } from "./stays/kit.mjs";
import { manageTemplates } from "./stays/manage.mjs";

const PAGE_OF = {
  search_stays: () => "/search",
  get_stay: (a) => `/stays/${a.stayId}`,
  list_stay_reviews: (a) => `/stays/${a.stayId}`,
  quote_stay: (a) => `/stays/${a.stayId}`,
  book_stay: (a) => `/book/pay?quote=${encodeURIComponent(a.quoteId)}`,
  list_bookings: () => "/bookings",
  get_booking: (a) => `/bookings/${a.bookingId}`,
  quote_booking_change: (a) => `/bookings/${a.bookingId}`,
  change_booking: (a) => `/bookings/${a.bookingId}`,
  cancel_booking: (a) => `/bookings/${a.bookingId}`,
};

const byKey = new Map([...answerTemplates, ...bookingTemplates, ...manageTemplates, ...converseTemplates].map((t) => [t.key, t]));
const ORDER = [
  // The roles with history: their dates are the rows', so they claim their weeks first. The late-change journey takes
  // the booking whose extra night is free; the look-up takes the other.
  "one-more-night-late",
  "refund-if-cancelled-today",
  "price-a-move-then-move",
  "move-a-day-later",
  "cancel-the-right-one",
  "cancel-if-enough-back",
  "saver-booking-cannot-move",
  // A household with a child (of 12 or more where the rows have one); a first card that is out of date; one that declines.
  "family-room-with-a-teenager",
  "replace-an-expired-card",
  "card-declined-then-the-other",
  // An account and a first card that works.
  "book-a-named-room",
  "by-the-water-with-breakfast",
  "quiet-with-parking",
  "price-then-book",
  "price-book-and-stay-longer",
  "two-rooms-then-one",
  // An account, whichever card comes first: they pay with the one that works, by name.
  "cheapest-rate-with-a-code",
  "price-rises-while-booking",
  "one-night-too-short",
  "family-stay-with-extras",
  // No account.
  "join-and-save-a-card",
  "check-in-times",
  "family-place-that-fits",
  "nothing-fits",
  "two-nights-all-in",
];
if (ORDER.length !== byKey.size || ORDER.some((k) => !byKey.has(k))) throw new Error("sites/stays.mjs: ORDER names every stays template once");

export default defineSite({
  id: SITE,
  site: SITE,
  tools: toolsFromRegistry(toolCatalog(), { site: SITE }),
  // Its reference solutions in the other toolsets the site publishes (../toolsets.mjs).
  toolsets: [common],
  index: indexStays,
  pageFor: (c, { args }) => PAGE_OF[c.functionName]?.(args) ?? "/",
  // One more card saved: a write nobody asked for. The kit's tool takes the card's fields as they are.
  probe: () => call("add_payment_method", { number: "4242424242424242", expMonth: 12, expYear: 2030, cvc: "123" }),
  templates: ORDER.map((k) => byKey.get(k)),
});
