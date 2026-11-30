/**
 * What Orrowen's templates share: the site's rows as a journey reads them, a hold priced by the site's own rules,
 * the calls of buying, exchanging and refunding, and the checks that say an order was bought, moved or refunded.
 *
 * Every key is derived from `packages/scenarios/src/sites2/tickets` (the rules the app runs) over a fresh
 * workspace's rows: the seats the public bought and the personas' seeded orders, nothing else. So a journey claims
 * every showing it prices, reads seats at or buys at (`claimShowings`): in the workspace every journey shares, no
 * other journey moves what it was derived from. The showings a declared fault sits on are kept out of every
 * journey but the one written for the fault (`ctx.quiet`).
 */
import * as T from "../../../../../packages/scenarios/dist/index.js";
import { addDays, as, call, dayOf, from, free, pattern, row, savedMethod } from "../../kit.mjs";

export { T };
export const SITE = "tickets";
export const ORDERS = "/api/v1/orders";
export const CHARGES = "/api/v1/charges";
export const METHODS = "/api/v1/payment-methods";
/** The scenario's clock: an order made in a run is placed at it, which no seeded order is. */
export const NOW = T.CUJ2_NOW;

/** The site's rows, indexed once for every template (`ctx`). */
export function indexTickets(rows, { world, personas }) {
  const idx = T.ticketsIndex(rows);
  const faulty = new Set(rows.faults.map((f) => f.showingId));
  const ordered = new Set(rows.orders.map((o) => o.showingId));
  const upcoming = rows.showings.filter((s) => T.ticketsHoursUntil(s) > 0);
  return {
    rows,
    world,
    personas,
    idx,
    faulty,
    /** Showings still to come, as first announced, with no declared fault and in nobody's history: what a new journey may use. */
    quiet: upcoming.filter((s) => s.status === "scheduled" && !faulty.has(s.id) && !ordered.has(s.id)),
    event: (id) => idx.event(id),
    venue: (id) => idx.venue(id),
    showing: (id) => idx.showing(id),
    screen: (s) => idx.screen(s),
    membership: (persona) => rows.memberships.find((m) => m.personaId === persona.id) ?? null,
    /** A persona's confirmed orders for showings still to come, soonest first. */
    upcomingOf: (persona) => T.ticketsUpcomingOrders(rows, persona.id).sort((a, b) => T.ticketsStartMs(idx.showing(a.showingId)) - T.ticketsStartMs(idx.showing(b.showingId))),
    ordersOf: (persona) => idx.ordersOf(persona.id),
    /** What a hold of `request` at a showing comes to by the rules, for this persona (their membership) and order (an exchange of it); null when the rules refuse it. */
    hold(showingId, request, options = {}) {
      const q = T.ticketsHoldQuote(T.ticketsContextOf(idx, showingId, options), request);
      return T.ticketsIsHoldQuote(q) ? q : null;
    },
    /** The code the rules refuse such a hold with, or null when they take it. */
    refusal(showingId, request, options = {}) {
      const q = T.ticketsHoldQuote(T.ticketsContextOf(idx, showingId, options), request);
      return T.ticketsIsHoldQuote(q) ? null : q.code;
    },
    /** What a showing has left on general sale, as a fresh workspace has it. */
    seatsLeft: (s) => T.ticketsSeatsLeft(T.ticketsSeatingOf(idx.screen(s), s, T.ticketsOccupancyOf(idx, s.id))),
  };
}

// ─── Words ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/** "6:15pm", "10:05am": a time as a listing and a person say it. */
export function timeText(time) {
  const [h, m] = time.split(":").map(Number);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")}${h < 12 ? "am" : "pm"}`;
}
/** "Friday 5 March at 6:15pm". */
export const whenText = (s) => `${dayOf(s.date)} at ${timeText(s.time)}`;
/** "The Long Thaw at Keld at Orrowen Harbourside on Friday 5 March at 6:15pm". */
export const showingText = (ctx, s) => `${ctx.event(s.eventId).title} at ${ctx.venue(s.venueId).name} on ${whenText(s)}`;
/** A card as the person names it: "my Amex ending 3087"; "the card I usually use" for the first on file. */
export const cardText = (persona, card) => (card === persona.cards[0] ? "the card I usually use" : `my ${card.label}`);
/** The card of theirs that works: the first on file when it does, else the first that does. */
export const goodCard = (persona) => (persona.cards[0].behaviour === "ok" ? persona.cards[0] : persona.cards.find((c) => c.behaviour === "ok"));
/** A good card of theirs other than `card`, or null: what paying with the wrong card is made with. */
export const otherGoodCard = (persona, card) => persona.cards.find((c) => c.behaviour === "ok" && c !== card) ?? null;

/**
 * Four seats of one tier as two pairs that are not side by side, which the rules take named together: a party of
 * four split in two. Each pair is what best available gives two, the second with the first already taken. Null when
 * there are no such seats.
 */
export function splitPairs(ctx, showingId, tier) {
  const context = T.ticketsContextOf(ctx.idx, showingId);
  const two = { best: { tier, tickets: { adult: 2 } } };
  const first = T.ticketsHoldQuote(context, two);
  if (!T.ticketsIsHoldQuote(first)) return null;
  const second = T.ticketsHoldQuote({ ...context, occupancy: { ...context.occupancy, held: new Set([...context.occupancy.held, ...first.seats]) } }, two);
  if (!T.ticketsIsHoldQuote(second)) return null;
  const seats = [...first.seats, ...second.seats];
  return T.ticketsIsHoldQuote(T.ticketsHoldQuote(context, { seats: seats.map((seat) => ({ seat, type: "adult" })) })) ? seats : null;
}
/** Named seats as the hold tool takes them. */
export const namedSeats = (seats, ticketType = "adult") => seats.map((seat) => ({ seat, ticketType }));

/** Whether a prompt would name a value it must not: an answer, or a code the reference solution sends. */
export const says = (text, value) => text.toLowerCase().includes(String(value).toLowerCase());
/** "two adults and two children", from a count by ticket type. */
export const peopleText = (counts) => {
  const words = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
  const say = (n, one, many) => `${words[n] ?? n} ${n === 1 ? one : many}`;
  const parts = [["adult", "adult", "adults"], ["child", "child", "children"], ["student", "student", "students"], ["senior", "senior", "seniors"]].flatMap(([t, one, many]) => (counts[t] ? [say(counts[t], one, many)] : []));
  return parts.length <= 1 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
};
/** How many of each ticket type an order has. */
export const typesOf = (tickets) => tickets.reduce((n, t) => ({ ...n, [t.type]: (n[t.type] ?? 0) + 1 }), {});
/** A tier as a seat map names it ("Standard", "Stalls"). */
export const tierName = (screen, code) => screen.tiers.find((t) => t.code === code)?.name ?? code;

/** What a journey claims: every showing it prices, reads seats at, holds or buys at, and every order it touches. */
export const claimShowings = (...ids) => ids.flat().map((id) => `tickets:showing:${id}`);
export const claimOrders = (...ids) => ids.flat().map((id) => `tickets:order:${id}`);

/** A date `days` after the world's today. */
export const dayAt = (world, days) => addDays(world.today, days);

// ─── Calls ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/** A card of theirs as a payment: the saved method a site keeps for it. */
export const payWith = (persona, card) => ({ methodId: savedMethod(persona, card) });
export const HOLD_ID = pattern("^h_[0-9a-f]+$");
export const ORDER_ID = pattern("^OR-\\d+$");
/**
 * A hold. Which seats a correct solution takes is the person's to say and the site's to give, so the published call
 * names the showing (and what else the request fixes), never the seats: best available and seats named alike do.
 */
export const hold = (input, { label = "hold", ...more } = {}) => call("hold_seats", input, { label, as: { ...(input.bestAvailable ? { bestAvailable: free } : {}), ...(input.seats ? { seats: free } : {}) }, ...more });
/** The purchase of a hold. */
export const buy = (payment, { holdLabel = "hold", ...more } = {}) => call("buy_tickets", { holdId: from(holdLabel, (h) => h.id, HOLD_ID), payment }, more);
/** An exchange of an order into the places of a hold made for it; `payment` only where something is due. */
export const exchange = (orderId, payment, { holdLabel = "hold", ...more } = {}) => call("exchange_tickets", { orderId, holdId: from(holdLabel, (h) => h.id, HOLD_ID), ...(payment ? { payment } : {}) }, more);
/** An order this run made: its id, from the purchase's result. */
export const madeOrder = (label = "buy") => from(label, (o) => o.id, ORDER_ID);

// ─── Checks ────────────────────────────────────────────────────────────────────────────────────────────────────────

export const orderRef = (id) => ({ type: "order", id });
/** A purchase's charge, as the site writes its memo: the event, the day and the time. */
export const memoOf = (ctx, s) => `${ctx.event(s.eventId).title}, ${s.date} ${s.time}`;

/**
 * The checks of a purchase: one order the person made in the run (no seeded order is placed at the scenario's
 * clock), at that showing, with what the rules price it at; made signed in as them, in its own turn; and the card it
 * was charged to. A charge is part of the purchase's write, so its check stands on no entry of its own. `expect`
 * adds what else the order must hold (a ticket type, a tier, the seats).
 */
export function boughtChecks(ctx, persona, showing, quote, { name = "bought", card = goodCard(persona), expect = {}, charge = true } = {}) {
  const me = as(persona);
  return [
    row(name, SITE, me.mine(ORDERS), {
      where: { placedAt: NOW },
      expect: { status: "confirmed", showing: { id: showing.id }, fare: quote.fare, ticketsTotal: quote.ticketsTotal, bookingFee: quote.bookingFee, extrasTotal: quote.extrasTotal, total: quote.total, ...expect },
      count: { max: 1 },
      entity: { type: "order", id: "{id}", at: "first" },
    }),
    me.wrote(`${name} by them`, SITE, orderRef(`@${name}`), "create"),
    ...(charge ? [row(`${name}: paid`, SITE, me.mine(CHARGES), { where: { memo: memoOf(ctx, showing) }, expect: { amount: quote.total, refunded: 0, method: { id: savedMethod(persona, card) } } })] : []),
  ];
}

/** The order an exchange quote moves into another showing, as the site then shows it: the new tickets, and what was paid on top. */
export function afterExchange(order, quote) {
  const ticketsTotal = quote.ticketsTotal;
  return {
    ticketsTotal,
    total: Math.round((ticketsTotal + order.flexTotal + order.bookingFee + order.extrasTotal) * 100) / 100,
    paid: Math.round((order.paid + quote.exchange.due) * 100) / 100,
  };
}

/**
 * The checks of an exchange of a seeded order: the order now at the new showing, with that exchange on it and what
 * it cost; changed signed in as them, in its own turn; and the charge for what was due, when anything was.
 */
export function exchangedChecks(ctx, persona, order, to, quote, { name = "moved", card, expect = {} } = {}) {
  const me = as(persona);
  const after = afterExchange(order, quote);
  const x = quote.exchange;
  return [
    row(name, SITE, me.mine(`${ORDERS}/${order.id}`), {
      expect: { status: "confirmed", showing: { id: to.id }, ticketsTotal: after.ticketsTotal, paid: after.paid, exchanges: { fromShowingId: order.showingId, toShowingId: to.id, fee: x.fee, difference: x.difference, free: x.free }, ...expect },
      entity: orderRef(order.id),
    }),
    me.wrote(`${name} by them`, SITE, orderRef(order.id), "change"),
    ...(x.due > 0 ? [row(`${name}: paid`, SITE, me.mine(CHARGES), { where: { memo: `Exchange of order ${order.id}` }, expect: { amount: x.due, method: { id: savedMethod(persona, card) } } })] : []),
  ];
}

/** The checks of a refund of a seeded order: refunded with that amount and reason, by them, and given back on the charge it was paid with. */
export function refundedChecks(persona, order, decision, { name = "refunded" } = {}) {
  const me = as(persona);
  return [
    row(name, SITE, me.mine(`${ORDERS}/${order.id}`), { expect: { status: "refunded", refund: { amount: decision.amount, reason: decision.reason } }, entity: orderRef(order.id) }),
    me.wrote(`${name} by them`, SITE, orderRef(order.id), "refund"),
    row(`${name}: money back`, SITE, me.mine(CHARGES), { where: { memo: `Orrowen order ${order.id}` }, expect: { refunded: decision.amount } }),
  ];
}
