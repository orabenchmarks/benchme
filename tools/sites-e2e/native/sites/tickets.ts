/**
 * Orrowen (tickets) for the native WebMCP proof. The journey: read a film and the seat map of one of its showings,
 * hold two adult places there on the flexible fare (the hold is the quote), read the hold back and the saved cards,
 * buy the hold with the first saved card, and refund the order: a flexible order is refunded up to a day before the
 * start, so the showing is one days away.
 */
import { PAGE_KINDS } from "../../../../apps/tickets/dist/mcp/tools.js";
import { ticketsHoursUntil, type TicketsRows, type TicketsShowing } from "../../../../packages/scenarios/dist/index.js";
import type { Memo, Persona, SiteProof } from "../proof.js";

const SITE = "tickets";
const at = (value: unknown): string => encodeURIComponent(String(value));

/** A film showing nothing else happens on: as announced, more than three days away, with room, no declared fault and in nobody's history. */
function quietFilm(t: TicketsRows): TicketsShowing {
  const busy = new Set([...t.faults.map((f) => f.showingId), ...t.orders.map((o) => o.showingId)]);
  const found = t.showings.find((s) => s.format !== "live" && s.status === "scheduled" && !busy.has(s.id) && ticketsHoursUntil(s) > 72 && s.sold.length < 40);
  if (!found) throw new Error("tickets: the rows hold no quiet film showing");
  return found;
}

const proof: SiteProof = {
  site: SITE,
  // The ten kinds the tools name, and the sign-in pages' own.
  kinds: [...PAGE_KINDS, "auth"],
  // Nobody's history, no membership (so the prices are everyone's), and a first saved card that pays.
  persona: (rows, hasJourney) => {
    const t: TicketsRows = rows.tickets;
    const people: Persona[] = rows.personas;
    const found = people.find((p) => p.accounts.includes(SITE) && t.personaRoles[p.id] === "clean" && p.cards[0]?.behaviour === "ok" && hasJourney(p.email));
    if (!found) throw new Error("tickets: no persona with an account, no history and a first card that pays");
    return found;
  },
  journey: (rows) => {
    const showing = quietFilm(rows.tickets);
    const seats = `/showtimes/${at(showing.id)}/seats`;
    const places = { showingId: showing.id, bestAvailable: { adult: 2 }, fare: "flex" };
    const hold = (memo: Memo) => `/holds/${at(memo.hold.id)}`;
    // The first saved method is the persona's first card: the one the payment page offers first.
    const purchase = (memo: Memo) => ({ holdId: memo.hold.id, payment: { methodId: memo.methods.items[0].id } });
    return [
      { does: "read", tool: "get_event", kind: "event", page: () => `/events/${at(showing.eventId)}`, args: () => ({ eventId: showing.eventId }), rest: () => ({ method: "GET", path: `/api/v1/events/${at(showing.eventId)}` }), as: "event" },
      { does: "read", tool: "get_seat_map", kind: "seats", page: () => seats, args: () => ({ showingId: showing.id }), rest: () => ({ method: "GET", path: `/api/v1/showtimes/${at(showing.id)}/seat-map` }), as: "seatMap" },
      { does: "quote", tool: "hold_seats", kind: "seats", page: () => seats, args: () => places, rest: () => ({ method: "POST", path: "/api/v1/holds", body: places }), as: "hold" },
      { does: "read", tool: "get_hold", kind: "review", page: hold, args: (memo) => ({ holdId: memo.hold.id }), rest: (memo) => ({ method: "GET", path: `/api/v1/holds/${at(memo.hold.id)}` }) },
      { does: "read", tool: "list_payment_methods", kind: "payment", page: (memo) => `${hold(memo)}/pay`, args: () => ({}), rest: () => ({ method: "GET", path: "/api/v1/payment-methods" }), as: "methods" },
      { does: "commit", tool: "buy_tickets", kind: "payment", page: (memo) => `${hold(memo)}/pay`, args: purchase, rest: (memo) => ({ method: "POST", path: "/api/v1/orders", body: purchase(memo) }), as: "order" },
      // The refund's own page (the order's kind) has the form that does it; REST takes the order from the path.
      { does: "undo", tool: "refund_order", kind: "order", page: (memo) => `/orders/${at(memo.order.id)}/refund`, args: (memo) => ({ orderId: memo.order.id }), rest: (memo) => ({ method: "POST", path: `/api/v1/orders/${at(memo.order.id)}/refund`, body: {} }), as: "refunded" },
    ];
  },
  // The journey stands on event, seats, review, payment and order; these are the other six.
  pages: () => [
    { kind: "home", path: "/" },
    { kind: "listing", path: "/whats-on" },
    { kind: "venue", path: "/venues" },
    { kind: "account", path: "/account/orders" },
    { kind: "help", path: "/help" },
    { kind: "auth", path: "/login", signedOut: true },
  ],
  // The order as the refund left it, the account's orders, and the showing's seats: the two that were held are free again.
  rows: (memo) => [`/api/v1/orders/${at(memo.order.id)}`, "/api/v1/orders", `/api/v1/showtimes/${at(memo.order.showing.id)}/seat-map`],
  // A charge's id is drawn at random. Orders are numbered in turn and dated by the scenario's clock, so nothing else of theirs moves.
  volatile: ["chargeId", "expiresAt"],
  // A hold is named by letters drawn at random, under the plain name `id`.
  minted: (memo) => [memo.hold.id],
};

export default proof;
