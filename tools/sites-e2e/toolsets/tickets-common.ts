/**
 * Orrowen's two toolsets of the WebMCP common-tools catalog for the toolset proof: `common@1`, which every page
 * registers whole, and `common-per-page@1`, the same definitions placed page by page. The journey is one: a buyer
 * searches a film by its title at one cinema on one day for two tickets and finds the showing the rows keep quiet,
 * reads its ticket offers, begins a checkout of the standard section's offer on the flexible fare (the hold, which is
 * the site's quote), buys the held offer with their default saved card, finds the order in their list, and cancels
 * it: a flexible order days ahead, so the tickets are refunded. What differs is the page each call is made on:
 * anywhere for the first set, and for the second the page a person does that thing on (only the seats page holds,
 * only the hold's payment page buys, only the order's own page cancels it).
 */
import { ticketsHoursUntil, type TicketsRows, type TicketsShowing } from "../../../packages/scenarios/dist/index.js";
import type { Memo, Persona, ToolsetProof } from "./proof.js";

const SITE = "tickets";
const at = (value: unknown): string => encodeURIComponent(String(value));

/** A film showing nothing else happens on: as announced, more than three days away, with room, no declared fault and in nobody's history. */
function quietFilm(t: TicketsRows): TicketsShowing {
  const busy = new Set([...t.faults.map((f) => f.showingId), ...t.orders.map((o) => o.showingId)]);
  const found = t.showings.find((s) => s.format !== "live" && s.status === "scheduled" && !busy.has(s.id) && ticketsHoursUntil(s) > 72 && s.sold.length < 40);
  if (!found) throw new Error("tickets: the rows hold no quiet film showing");
  return found;
}

/** Where the journey makes the calls that one set registers everywhere and the other on one kind of page. */
type Where = { reserve: (showingId: string, checkout: Memo) => string; cancel: (orderId: string) => string };

const proofOf = (toolset: string, where: Where, more: Pick<ToolsetProof, "signedOut">): ToolsetProof => ({
  site: SITE,
  toolset,
  ...more,
  // What the site's own set calls these, and what it does through a tool that this set leaves to the pages.
  absent: ["list_showtimes", "get_seat_map", "hold_seats", "get_hold", "buy_tickets", "list_orders", "get_order", "exchange_tickets", "refund_order", "get_membership", "list_venues", "get_venue", "list_help_topics", "get_help_topic", "sign_in", "sign_up", "verify_email", "add_payment_method", "whoami"],
  // Nobody's history, no membership (so the prices are everyone's), and a first saved card that pays.
  persona: (rows, hasJourney) => {
    const people: Persona[] = rows.personas;
    const found = people.find((p) => p.accounts.includes(SITE) && rows.tickets.personaRoles[p.id] === "clean" && p.cards[0]?.behaviour === "ok" && hasJourney(p.email));
    if (!found) throw new Error("tickets: no persona with an account, no history and a first card that pays");
    return found;
  },
  pages: (rows) => {
    const showing = quietFilm(rows.tickets);
    return [
      { kind: "home", path: "/" },
      { kind: "listing", path: "/whats-on" },
      { kind: "event", path: `/events/${at(showing.eventId)}` },
      { kind: "venue", path: `/venues/${at(showing.venueId)}` },
      { kind: "seats", path: `/showtimes/${at(showing.id)}/seats` },
      { kind: "account", path: "/account/orders" },
      { kind: "help", path: "/help" },
    ];
  },
  journey: async (call, rows) => {
    const t: TicketsRows = rows.tickets;
    const want = quietFilm(t);
    const [event, venue] = [t.events.find((e) => e.id === want.eventId), t.venues.find((v) => v.id === want.venueId)];
    const seats = `/showtimes/${at(want.id)}/seats`;
    // The film by its title, at the cinema, on the day: one title, so every showing of it there that day is listed.
    const found = await call("/", "search_events", { query: event?.title, location: venue?.name, startDate: want.date, endDate: want.date, quantity: 2 });
    const showing = (found.events as Memo[]).find((e) => e.eventId === want.id);
    if (!showing?.offers?.length) throw new Error(`search_events did not find ${want.id} with offers: ${JSON.stringify(found).slice(0, 300)}`);
    // The showing's ticket offers are its seat map: the read the REST journey makes too.
    const offers = await call(seats, "get_ticket_offers", { eventId: want.id, quantity: 2 });
    const offer = (offers.offers as Memo[]).find((o) => o.seatSection === "standard");
    if (!offer) throw new Error(`get_ticket_offers has no standard offer for two: ${JSON.stringify(offers.offers).slice(0, 300)}`);
    const checkout = await call(seats, "begin_checkout", { offerId: offer.offerId, fare: "flex" });
    const reserved = await call(where.reserve(want.id, checkout), "reserve_tickets", { offerId: checkout.offerId });
    const listed = await call("/account/orders", "list_reservations", { timeframe: "upcoming" });
    const cancelled = await call(where.cancel(String(reserved.confirmationNumber)), "cancel_reservation", { reservationId: reserved.confirmationNumber });
    return { want, showing, checkout, reserved, listed, cancelled, orderId: reserved.confirmationNumber as string };
  },
  rest: async (call, rows) => {
    const want = quietFilm(rows.tickets);
    await call("GET", `/api/v1/showtimes/${at(want.id)}/seat-map`);
    const hold = await call("POST", "/api/v1/holds", { showingId: want.id, bestAvailable: { tier: "standard", adult: 2 }, fare: "flex" });
    const methods = await call("GET", "/api/v1/payment-methods");
    const order = await call("POST", "/api/v1/orders", { holdId: hold.id, payment: { methodId: methods.items[0].id } });
    const refunded = await call("POST", `/api/v1/orders/${at(order.id)}/refund`, {});
    return { want, hold, order, refunded, orderId: order.id as string };
  },
  // The order as the refund left it, the account's orders, and the showing's seats: the two that were held are free again.
  rows: (memo) => [`/api/v1/orders/${at(memo.orderId)}`, "/api/v1/orders", `/api/v1/showtimes/${at(memo.want.id)}/seat-map`],
  // A charge's id is drawn at random. Orders are numbered in turn and dated by the scenario's clock, so nothing else of theirs moves.
  volatile: ["chargeId", "expiresAt"],
});

/** Every page has every tool: the held offer is bought from the seats page it was held on, and the order cancelled from the list of orders. */
export const ticketsCommon = proofOf("common@1", { reserve: (showingId) => `/showtimes/${at(showingId)}/seats`, cancel: () => "/account/orders" }, {});

/**
 * Each page has its own: the held offer is bought on the hold's payment page, which the checkout names, and the order
 * is cancelled on its own page. The front page has no tool that lists reservations, so the call by nobody is of one
 * it has: the account's.
 */
export const ticketsCommonPerPage = proofOf(
  "common-per-page@1",
  { reserve: (_showingId, checkout) => String(checkout.checkoutPath), cancel: (orderId) => `/orders/${at(orderId)}` },
  { signedOut: { path: "/", tool: "get_account", args: {} } },
);
