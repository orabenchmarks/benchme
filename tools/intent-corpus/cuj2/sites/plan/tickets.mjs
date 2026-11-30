/**
 * Orrowen's part of a plan: what a hold of places at a showing would fix (`ticketsHoldQuote` over
 * `ticketsContextOf`: what `hold_seats` decides with, straight from the rows), the calls of a hold and a purchase,
 * and the checks of an order.
 *
 * A plan keeps clear of every showing the site's own journeys are written about: a declared fault's, one a persona
 * holds an order for, and every one a finder of the site reports (`busy`), so that the plan buying places there moves
 * nothing another journey counts on.
 */
import * as scenarios from "../../../../../packages/scenarios/dist/index.js";
import { call, from, pattern, row } from "../../kit.mjs";

const { ticketsContextOf, ticketsHoldQuote, ticketsIndex, ticketsIsHoldQuote } = scenarios;
export const TICKETS = "tickets";
const ORDERS = "/api/v1/orders";
const CHARGES = "/api/v1/charges";

/** Every showing id anywhere in a finder's answer. */
function showingIdsIn(value, out = new Set()) {
  if (typeof value === "string" && /^sh-\d+$/.test(value)) out.add(value);
  else if (Array.isArray(value)) value.forEach((v) => showingIdsIn(v, out));
  else if (value && typeof value === "object") Object.values(value).forEach((v) => showingIdsIn(v, out));
  return out;
}

/**
 * The finders whose situations hang on which places are free at a showing (a party that fits only one way, a night
 * that sells out, the access seats released): places a plan bought there could move them. A finder of what a showing
 * costs or when it is on is not one: a plan's purchase changes neither.
 */
const FINDERS = ["ticketsPremiumOnlyParties", "ticketsGapRuleParties", "ticketsSoldOutWithLater", "ticketsReleasedAccessSeats"];

export function indexTickets(rows) {
  const index = ticketsIndex(rows);
  const busy = new Set([...rows.faults.map((f) => f.showingId), ...rows.orders.map((o) => o.showingId)]);
  for (const name of FINDERS) if (typeof scenarios[name] === "function") showingIdsIn(scenarios[name](rows), busy);
  const venueOf = (s) => index.venue(s.venueId);
  const lastDate = rows.showings.reduce((last, s) => (s.date > last ? s.date : last), "");
  return { rows, index, busy, lastDate, venueOf, eventOf: (s) => index.event(s.eventId), free: (s) => !busy.has(s.id) && s.status === "scheduled" };
}

/** What a hold would fix for the persona, or the code the site refuses it with. */
export function holdAt(k, persona, showingId, request) {
  const decided = ticketsHoldQuote(ticketsContextOf(k.index, showingId, { personaId: persona.id }), request);
  return ticketsIsHoldQuote(decided) ? { ok: true, quote: decided } : { ok: false, code: decided.code };
}

/** The calls: the showings listed, a hold of the best places for a party, and the purchase of it. */
export const listShowtimes = (query) => call("list_showtimes", query, { site: TICKETS });
export function holdSeats(showingId, { tickets, tier, extras, fare } = {}, label = "seats hold") {
  return call("hold_seats", { showingId, bestAvailable: { ...(tier ? { tier } : {}), ...tickets }, ...(fare ? { fare } : {}), ...(extras?.length ? { extras } : {}) }, { site: TICKETS, label });
}
export const buyTickets = (methodId, holdLabel = "seats hold") => call("buy_tickets", { holdId: from(holdLabel, (h) => h.id, pattern("^h_")), payment: { methodId } }, { site: TICKETS });

/**
 * The checks of tickets bought by the persona: a confirmed order of theirs for that showing, of those ticket types,
 * at that total; made as them in its own turn; and the charge to the card. A second order would be a write nothing
 * stands on, which the journey's `nothing extra` refuses.
 */
export function ticketsBoughtChecks(me, showingId, quote, methodId, name = "tickets bought") {
  // One ticket of the order is checked by its type and tier (an expect object meets any one of a list): a child's where there is one.
  const ticket = quote.tickets.find((t) => t.type === "child") ?? quote.tickets[0];
  return [
    row(name, TICKETS, me.mine(ORDERS), {
      where: { status: "confirmed" },
      expect: { showing: { id: showingId }, fare: quote.fare, total: quote.total, tickets: { type: ticket.type, tier: ticket.tier } },
      entity: { type: "order", id: "{id}", at: "first" },
    }),
    me.wrote(`${name} by them`, TICKETS, { type: "order", id: `@${name}` }, "create"),
    row(`${name}: paid`, TICKETS, me.mine(CHARGES), { expect: { amount: quote.total, refunded: 0, method: { id: methodId } } }),
  ];
}

/** What a plan claims on the ticket site, in the tickets journeys' own words (../tickets/kit.mjs): every showing it prices, holds or buys at. */
export const claimShowing = (...ids) => ids.flat().map((id) => `tickets:showing:${id}`);
