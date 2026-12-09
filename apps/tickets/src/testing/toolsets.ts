import type { Persona, TicketsShowing } from "@benchme/scenarios";
import { TICKETS_COMMON_TOOLSET } from "../toolsets/common/index.js";
import { offerIdOf } from "../toolsets/common/offer-id.js";
import { brief, type Harness, type Jar, type Json } from "./harness.js";

/**
 * What the tests of Orrowen's `common` toolsets share: the set's tools in the order it lists them, what the site's own
 * set calls each, and the ways a test uses the site through them, all on one harness.
 */
export const KIT = ["get_account", "list_payment_methods", "remove_payment_method"];
export const TOOLS = ["search_events", "get_event", "get_ticket_offers", "begin_checkout", "reserve_tickets", "list_reservations", "get_reservation", "update_reservation", "cancel_reservation", ...KIT];
/** What the site's own set calls each thing a tool of the catalog's sets does: written here, the placement of one is held to the other's. */
export const OWN_NAME: Record<string, string> = {
  search_events: "search_events", get_event: "get_event", get_ticket_offers: "get_seat_map", begin_checkout: "hold_seats", reserve_tickets: "buy_tickets", list_reservations: "list_orders",
  get_reservation: "get_order", update_reservation: "exchange_tickets", cancel_reservation: "refund_order", get_account: "get_account", list_payment_methods: "list_payment_methods", remove_payment_method: "remove_payment_method",
};
export type Answer = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** The offer of a showing's standard section for a party of `quantity`, as a search or the showing's ticket offers answer it. */
export const standard = (s: TicketsShowing, quantity = 2): string => offerIdOf({ showingId: s.id, section: "standard", quantity });

/** An order without what names its buyer, its seats and its ids: what two buyers of the same tickets must both have. */
export const shape = (o: Answer) => ({
  showing: o.showing.id,
  status: o.status,
  fare: o.fare,
  member: o.member,
  tickets: o.tickets.map((t: Answer) => [t.tier, t.type, t.price]),
  extras: o.extras.map((x: Answer) => [x.code, x.quantity, x.total]),
  sums: [o.ticketsTotal, o.flexTotal, o.bookingFee, o.extrasTotal, o.total, o.paid],
  payments: o.payments.map((x: Answer) => [x.kind, x.amount]),
  refund: o.refund?.amount ?? null,
});

/** The ways a test uses the site, on `h`: as a browser of a workspace minted with a toolset, through the site's own tools, and as the verifier reads it. */
export function visits(h: Harness) {
  return {
    /** The personas with no history whose first saved card behaves so, in id order. */
    clean: (first = "ok"): Persona[] => h.inRole("clean").filter((p) => p.cards[0]?.behaviour === first),
    /** A quiet 2D film any ticket type is sold for, at a cinema that sells the duo combo; with `like`, another showing of the same film in the same city. */
    film: (like?: TicketsShowing): TicketsShowing =>
      h.quiet("film", (s) => s.format === "2d" && ["U", "PG"].includes(h.index.event(s.eventId).ageRule) && h.index.venue(s.venueId).extras.includes("combo-duo") && (!like || (s.eventId === like.eventId && s.city === like.city && s.id !== like.id))),
    /** A browser of a workspace minted with the toolset, signed in on the site's own sign-in page, and a call through a page's tools. */
    browser: async (persona?: Persona, toolset: string | undefined = TICKETS_COMMON_TOOLSET): Promise<{ jar: Jar; call: (name: string, args?: Json, page?: string) => Promise<Answer> }> => {
      const jar = h.jar(toolset);
      if (persona) await jar.signIn(persona);
      return { jar, call: async (name, args = {}, page = "/") => (await jar.bridge(page)).call(name, args) };
    },
    /** The site's own tools, as the same person: a direct MCP client signed in with the sign-in tool. */
    own: async (persona: Persona) => (await h.mcp(persona)).call as (name: string, args?: Json) => Promise<Answer>,
    /** What the ledger kept after `seq` of holds and writes: each by whom and through which door. */
    since: async (seq: number) => (await h.ledger(seq)).filter((e) => e.kind === "write").map((e) => `${brief(e)} via ${e.door}`),
    observed: async (path: string, p: Persona): Promise<Answer> => (await h.verifier().get(`${path}${path.includes("?") ? "&" : "?"}email=${encodeURIComponent(p.email)}`)).body,
    orderOf: async (p: Persona, id: string): Promise<Answer> => (await h.verifier().get(`/api/v1/orders/${id}?email=${encodeURIComponent(p.email)}`)).body,
    /** A persona's charges, oldest first: what each charged, what of it was refunded, and the saved method it went on. */
    chargesOf: async (p: Persona) => ((await h.verifier().get(`/api/v1/charges?limit=50&email=${encodeURIComponent(p.email)}`)).body.items as Answer[]).map((c) => [c.amount, c.refunded, c.method.id]),
  };
}
