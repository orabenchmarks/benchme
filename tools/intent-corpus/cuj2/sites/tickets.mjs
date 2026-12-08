/**
 * Orrowen's journeys (cuj-v2, entertainment): the template module of the site `tickets`. The templates are in
 * ./tickets/, by what they end in: an answer (look-up, find-fit, price), a new order (transact, ask-first, recover),
 * an open-ended choice, something done to an order a persona already has (change, undo, say-no), the account, and
 * the conversations. What each is written from is in apps/tickets/docs/situations.md; the rules every key comes from
 * are packages/scenarios/src/sites2/tickets.
 *
 * The order matters: a persona is one journey's on the site, taken in this order, so within a role the templates
 * that need the scarcest personas come first (a first card that fails, an expired card, a member whose film can go
 * to premium, an order with a cheaper showing to move to).
 */
import { toolCatalog } from "../../../../apps/tickets/dist/mcp/tools.js";
import { call, defineSite, toolsFromRegistry } from "../kit.mjs";
import { replaceExpiredCard, signUpWithCard } from "./tickets/account.mjs";
import { captionedOnce, childrenAndRating, familyPrice, filmFacts, memberCheapest, movedNight } from "./tickets/answers.mjs";
import { askThenBuy, cardFails, fourTogether, namedShowing, nightSellsOut, wheelchairCompanion } from "./tickets/buying.mjs";
import { comedyWeek, kidsMorning } from "./tickets/choosing.mjs";
import common from "./tickets/common.mjs";
import { flexChangeRefund, twoOfTheSame } from "./tickets/conversations.mjs";
import { SITE, indexTickets } from "./tickets/kit.mjs";
import { askThenMove, cancelledShow, flexRefund, memberPremium, moveFilm, ratedForAdults, tooLateToChange } from "./tickets/orders.mjs";

const at = (value) => encodeURIComponent(String(value ?? ""));

/**
 * The page a person is on to make a call, for the proof's pass through the pages' WebMCP bridge: by the tool, the
 * page of its kind that the call's own arguments name (apps/tickets/src/mcp, PAGE_KINDS; each page registers exactly
 * its kind's tools). The site-wide tools (searching, the help list, the account's) are made from the home page.
 */
const PAGE_OF = {
  get_event: (a) => `/events/${at(a.eventId)}`,
  list_showtimes: (a) => (a.eventId ? `/events/${at(a.eventId)}` : a.venueId ? `/venues/${at(a.venueId)}` : `/whats-on${a.city ? `?city=${at(a.city)}` : ""}`),
  list_venues: () => "/venues",
  get_venue: (a) => `/venues/${at(a.venueId)}`,
  get_seat_map: (a) => `/showtimes/${at(a.showingId)}/seats`,
  get_help_topic: (a) => `/help/${at(a.slug)}`,
  hold_seats: (a) => `/showtimes/${at(a.showingId)}/seats`,
  get_hold: (a) => `/holds/${at(a.holdId)}`,
  buy_tickets: (a) => `/holds/${at(a.holdId)}/pay`,
  exchange_tickets: (a) => `/holds/${at(a.holdId)}/pay`,
  list_orders: () => "/account/orders",
  get_order: (a) => `/orders/${at(a.orderId)}`,
  refund_order: (a) => `/orders/${at(a.orderId)}`,
  get_membership: () => "/account/membership",
};
function pageFor(c, { args } = {}) {
  const page = PAGE_OF[c.functionName];
  return page ? page(args ?? (c.args && typeof c.args === "object" ? c.args : {})) : "/";
}

export default defineSite({
  id: SITE,
  site: SITE,
  tools: toolsFromRegistry(toolCatalog(), { site: SITE }),
  index: indexTickets,
  pageFor,
  // Its reference solutions in the other toolsets the site publishes (../toolsets.mjs).
  toolsets: [common],
  // One more write nobody asked for, to show the guards bite: a card saved to the account. The kit's tool takes the card's fields as they are.
  probe: () => call("add_payment_method", { number: "4242424242424242", expMonth: 12, expYear: 2030, cvc: "123" }),
  templates: [
    // clean: the scarce first cards first
    cardFails,
    replaceExpiredCard,
    // no-account: answers, and a sign-up
    filmFacts,
    movedNight,
    captionedOnce,
    childrenAndRating,
    familyPrice,
    signUpWithCard,
    // member: the one whose film can go to premium first
    memberPremium,
    memberCheapest,
    // clean: new orders
    namedShowing,
    fourTogether,
    wheelchairCompanion,
    comedyWeek,
    kidsMorning,
    nightSellsOut,
    ratedForAdults,
    flexChangeRefund,
    // past
    askThenBuy,
    // upcoming-film: the one with a cheaper showing to move to first
    askThenMove,
    moveFilm,
    // the other histories
    flexRefund,
    cancelledShow,
    tooLateToChange,
    twoOfTheSame,
  ],
});
