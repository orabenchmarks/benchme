import { CHARGE_ERRORS, DomainError, EVERY_PAGE, NO_PAYMENT_METHOD_CODE, SIGN_IN_REQUIRED_CODE, chargeWith, commonListShape, listed, listedShape, paginate, paymentMethodFor, priceOf, priceSpecificationShape, signedIn, writerOf, type CommonKitToolsDeps, type ToolHints, type ToolRegistry } from "@benchme/site-kit";
import { z } from "zod";
import type { ToolContext } from "../../mcp/tools.js";
import type { HoldView, OrderFilter } from "../../services/box-office.js";
import { FAULT_ERRORS } from "../../services/fault-desk.js";
import { EXCHANGE_RULE_ERRORS, HOLD_RULE_ERRORS, HOLD_USE_ERRORS, REFUND_RULE_ERRORS } from "../../services/refusals.js";
import { EXAMPLE_OFFER } from "./browse-tools.js";
import { checkoutOf, countsOf, holdInputOf, namesPlaces, reservationDetailOf, reservationOf, type PartyArgs } from "./map.js";
import { alreadyHeld, readOfferId, type Offer } from "./offer-id.js";
import { addOnsShape, checkoutShape, eventReservationShape, partyShape, reservationDetailShape } from "./shapes.js";

export type OrderToolsDeps = { kit: Pick<CommonKitToolsDeps, "callers" | "payments"> };

const READS: ToolHints = { readOnly: true, destructive: false, idempotent: true };
const WRITES: ToolHints = { readOnly: false, destructive: false, idempotent: false };
const UNDOES: ToolHints = { readOnly: false, destructive: true, idempotent: false };
/** Every code once, in the order first given. */
const codes = (...lists: readonly (readonly string[])[]): string[] => [...new Set(lists.flat())];
const OFFER_ERRORS = ["UNKNOWN_OFFER", "OFFER_ALREADY_HELD"] as const;

const TIMEFRAMES = ["upcoming", "past", "all"] as const;
/** The catalog's timeframes as the site's own filter of an account's orders: what is still to come is what can still be used. */
const ORDERS_OF: Record<(typeof TIMEFRAMES)[number], OrderFilter> = { upcoming: { when: "upcoming", status: "confirmed" }, past: { when: "past" }, all: { when: "all" } };

const reservationId = () => z.string().min(1).describe("Reservation id, which is the order number shown to the user.");
const offerId = () => z.string().min(1).describe("An offer of search_events or get_ticket_offers, or a held one of begin_checkout (the id in its payment page's address).");
const paymentMethodId = (when = "") => z.string().min(1).optional().describe(`A saved method from list_payment_methods; left out, the default.${when}`);

const TICKETS = [{ ticketType: "adult", seat: "G7", seatSection: "standard", price: 14 }, { ticketType: "adult", seat: "G8", seatSection: "standard", price: 14 }];
const ITEMISED = { tickets: TICKETS, priceBreakdown: [{ name: "Tickets", price: 28 }, { name: "Booking fee", price: 3 }], fare: "standard", memberPrice: false };
const EXAMPLE_CHECKOUT = { offerId: "h_9ab8d3d57232f0cb", reservationStatus: "ReservationHold", eventId: "sh-01055", name: "Thunderhead Lane", startDate: "2027-03-04T09:40", venueName: "Orrowen Old Quay", ...ITEMISED, totalPrice: 31, priceCurrency: "USD", amountDue: 31, validUntil: "2027-03-01T09:08:00.000Z", exchangeableUntil: "2027-03-04T07:40:00Z", checkoutPath: "/holds/h_9ab8d3d57232f0cb/pay" };
const EXAMPLE_RESERVATION = { reservationId: "OR-70001", reservationType: "EventReservation", reservationStatus: "ReservationConfirmed", name: "Thunderhead Lane", startTime: "2027-03-04T09:40", totalPrice: 31, priceCurrency: "USD", cancellable: false, eventId: "sh-01055", eventStatus: "EventScheduled", venueName: "Orrowen Old Quay", addressLocality: "Velmora", seats: ["G7", "G8"], numTickets: 2, fare: "standard", modifiable: true, exchangeableUntil: "2027-03-04T07:40:00Z" };

/**
 * The catalog's tools of the box office: begin a checkout, reserve, the account's reservations, change one, cancel
 * one. Each acts as whoever is signed in. One consequential call buys: an offer that is not held yet is held and
 * bought in the same call, in the site's own two steps (a hold, then the order made of it), so the ledger holds what
 * it holds for the site's own tools. A purchase or an exchange is paid with a saved method, the default unless named.
 */
export function registerOrderTools(tools: ToolRegistry<ToolContext>, d: OrderToolsDeps): ToolRegistry<ToolContext> {
  /** A hold made now of an offer and the party a call names. An exchange keeps the order's own tickets unless the call names others: they are read off the order, by the one who is signed in. */
  const hold = async (c: ToolContext, email: string, offer: Offer, a: PartyArgs, orderId?: string): Promise<HoldView> => {
    const own = orderId === undefined || a.ticketTypes !== undefined || email === "" ? null : await c.boxOffice.getOrder(c.workspaceId, email, orderId);
    return c.boxOffice.holdSeats(c.workspaceId, email, holdInputOf(offer, a, orderId === undefined ? undefined : { orderId, own: own ? countsOf(own.tickets) : null }));
  };

  return tools
    .register({
      name: "begin_checkout",
      title: "Hold tickets and price them",
      description: "Hold an offer's places for the signed-in user for a short while and fix the exact price of the party: ticket types, named seats, the fare and extras. Use when the user asks what it would cost or wants particular seats, or before paying on the site's pages. With reservationId the places are held as an exchange of that reservation, and the answer says what the exchange costs. Nothing is charged.",
      schemaOrg: { action: null, object: "EventReservation" },
      nounRationale: "begin_checkout is the catalog's name for starting a purchase without committing it; here a checkout is a hold, an EventReservation in ReservationHold.",
      effect: "quote",
      hints: WRITES,
      consequential: false,
      untrustedContent: false,
      requiresAuth: true,
      errors: codes([SIGN_IN_REQUIRED_CODE], OFFER_ERRORS, ["NOT_FOUND", "ORDER_NOT_FOUND"], HOLD_RULE_ERRORS, EXCHANGE_RULE_ERRORS, ["TRY_AGAIN"]),
      pages: [EVERY_PAGE],
      input: { offerId: z.string().min(1).describe("An offer of search_events or get_ticket_offers."), ...partyShape(), ...addOnsShape(), reservationId: z.string().min(1).optional().describe("One of the user's reservations, to hold these places as an exchange of it: for its own tickets unless ticketTypes is given.") },
      output: checkoutShape(),
      examples: [{ input: { offerId: EXAMPLE_OFFER }, output: EXAMPLE_CHECKOUT }],
      handler: async (a, c) => {
        const read = readOfferId(a.offerId);
        if ("holdId" in read) throw alreadyHeld("That offer is held already, or is none: begin a checkout with an offer of search_events or get_ticket_offers.");
        return checkoutOf(await hold(c, await writerOf(c.callers), read.offer, a, a.reservationId));
      },
    })
    .register({
      name: "reserve_tickets",
      title: "Buy tickets",
      description: "Buy an offer of search_events or get_ticket_offers, or a held one of begin_checkout, for the signed-in user with a saved payment method (the default unless paymentMethodId names another). An offer not held yet is bought as adult tickets in the best seats together unless the call says otherwise. Only call when the user explicitly asked to buy. Returns the confirmed reservation.",
      schemaOrg: { action: "ReserveAction", object: "EventReservation" },
      nounRationale: "The purchase creates an EventReservation holding the Tickets.",
      effect: "commit",
      hints: WRITES,
      consequential: true,
      untrustedContent: false,
      requiresAuth: true,
      errors: codes([SIGN_IN_REQUIRED_CODE], OFFER_ERRORS, ["NOT_FOUND"], HOLD_RULE_ERRORS, HOLD_USE_ERRORS, ["HOLD_IS_FOR_EXCHANGE", "SHOWING_CANCELLED", "SHOWING_STARTED"], FAULT_ERRORS, CHARGE_ERRORS, [NO_PAYMENT_METHOD_CODE]),
      pages: [EVERY_PAGE],
      input: { offerId: offerId(), ...partyShape(), ...addOnsShape(), paymentMethodId: paymentMethodId() },
      output: { reservation: z.object(eventReservationShape()), confirmationNumber: z.string(), ticketDelivery: z.string() },
      examples: [{ input: { offerId: EXAMPLE_OFFER }, output: { reservation: EXAMPLE_RESERVATION, confirmationNumber: "OR-70001", ticketDelivery: "E-tickets mailed to mireille.vasquez@inbox.example." } }],
      handler: async (a, c) => {
        const read = readOfferId(a.offerId);
        if ("holdId" in read && namesPlaces(a)) throw alreadyHeld("A held offer already fixes its tickets, seats, fare and extras. Leave them out, or begin a checkout again with them.");
        const email = await writerOf(c.callers);
        const payment = chargeWith(await paymentMethodFor(d.kit, c.workspaceId, a.paymentMethodId));
        // An offer that is not held yet is held now and bought at the price the hold fixes: the site's two steps, in one call.
        const holdId = "holdId" in read ? read.holdId : (await hold(c, email, read.offer, a)).id;
        const order = await c.boxOffice.buyTickets(c.workspaceId, email, holdId, payment);
        return { reservation: reservationOf(order), confirmationNumber: order.id, ticketDelivery: `E-tickets mailed to ${order.email}.` };
      },
    })
    .register({
      name: "list_reservations",
      title: "List my reservations",
      description: "List the signed-in user's ticket orders, those still to come soonest first. Each item includes its status, showing, seats and price, whether the showing was cancelled or moved, whether it can still be exchanged or refunded and what a refund made now would give back, so update_reservation or cancel_reservation can be called directly.",
      schemaOrg: { action: null, object: "Reservation" },
      effect: "read",
      hints: READS,
      consequential: false,
      untrustedContent: false,
      requiresAuth: true,
      errors: [SIGN_IN_REQUIRED_CODE, "BAD_CURSOR"],
      pages: [EVERY_PAGE],
      input: {
        timeframe: z.enum(TIMEFRAMES).default("upcoming").describe("upcoming is confirmed orders for showings still to come; all includes refunded ones."),
        reservationType: z.enum(["EventReservation"]).optional(),
        query: z.string().max(120).optional().describe("Filter by the film's or show's name, the venue or the city."),
        ...commonListShape(),
      },
      output: listedShape("reservations", eventReservationShape()),
      examples: [{ input: { timeframe: "upcoming" }, output: { reservations: [EXAMPLE_RESERVATION] } }],
      handler: async (a, c) => {
        const all = await c.boxOffice.listOrders(c.workspaceId, await signedIn(c.callers), ORDERS_OF[a.timeframe]);
        const query = a.query?.trim().toLowerCase();
        const matching = query ? all.filter((o) => `${o.id} ${o.event.title} ${o.showing.venue.name} ${o.showing.venue.city}`.toLowerCase().includes(query) || query.includes(o.event.title.toLowerCase())) : all;
        return listed("reservations", paginate(matching.map(reservationOf), a));
      },
    })
    .register({
      name: "get_reservation",
      title: "Get reservation details",
      description: "Full details of one ticket order by its order number: each ticket with its seat, type and price, extras, the price line by line and everything charged, its exchanges and its refund, why its showing was cancelled or moved, door time, and what can still be done with it and until when.",
      schemaOrg: { action: null, object: "Reservation" },
      effect: "read",
      hints: READS,
      consequential: false,
      untrustedContent: false,
      requiresAuth: true,
      errors: [SIGN_IN_REQUIRED_CODE, "NOT_FOUND"],
      pages: [EVERY_PAGE],
      input: { reservationId: reservationId() },
      output: reservationDetailShape(),
      examples: [{ input: { reservationId: "OR-70001" }, output: { reservation: EXAMPLE_RESERVATION, ...ITEMISED, totalPaid: 31, doorTime: "2027-03-04T09:25", screen: "Vista", cancellationPolicy: "It cannot be refunded now. It can be exchanged until 2027-03-04T07:40:00Z.", instructions: "Doors open at 09:25 at Orrowen Old Quay, Vista. The e-tickets were mailed to mireille.vasquez@inbox.example." } }],
      handler: async (a, c) => {
        const order = await c.boxOffice.getOrder(c.workspaceId, await signedIn(c.callers), a.reservationId);
        if (!order) throw new DomainError("NOT_FOUND", `no order ${a.reservationId}`, 404);
        return reservationDetailOf(order);
      },
    })
    .register({
      name: "update_reservation",
      title: "Exchange tickets",
      description: "Move one of the user's ticket orders to an offer's places, for the same tickets: another showing, or other seats at the same one (reservationId from list_reservations). For other ticket types or named seats, pass the offer begin_checkout held with this reservationId. Returns the updated reservation and what was charged to a saved payment method. Only call when the user asked to make the change.",
      schemaOrg: { action: "UpdateAction", object: "EventReservation" },
      effect: "change",
      hints: WRITES,
      consequential: true,
      untrustedContent: false,
      requiresAuth: true,
      errors: codes([SIGN_IN_REQUIRED_CODE], OFFER_ERRORS, ["NOT_FOUND", "ORDER_NOT_FOUND"], HOLD_RULE_ERRORS, EXCHANGE_RULE_ERRORS, HOLD_USE_ERRORS, ["HOLD_NOT_FOR_ORDER", "SHOWING_STARTED", "PRICE_CHANGED", "SEATS_TAKEN", "PAYMENT_REQUIRED", "TRY_AGAIN"], CHARGE_ERRORS, [NO_PAYMENT_METHOD_CODE]),
      pages: [EVERY_PAGE],
      input: { reservationId: reservationId(), offerId: offerId(), paymentMethodId: paymentMethodId(" Charged only when the exchange costs something.") },
      output: { reservation: z.object(eventReservationShape()), priceDifference: z.object(priceSpecificationShape()).describe("What the exchange charged: the difference to dearer tickets and the fee. Nothing is paid back for cheaper ones."), changeFee: z.number() },
      examples: [{ input: { reservationId: "OR-70001", offerId: "of_c2gtMDEwNTd8c3RhbmRhcmR8Mg" }, output: { reservation: { ...EXAMPLE_RESERVATION, startTime: "2027-03-04T15:50", eventId: "sh-01057", exchangeableUntil: "2027-03-04T13:50:00Z" }, priceDifference: { price: 5, priceCurrency: "USD" }, changeFee: 5 } }],
      handler: async (a, c) => {
        const read = readOfferId(a.offerId);
        const email = await writerOf(c.callers);
        // What the exchange costs is the hold's to say: one made now of the offer, or the held offer's own, read back.
        const swap = "holdId" in read ? (email === "" ? null : await c.boxOffice.getHold(c.workspaceId, email, read.holdId)) : await hold(c, email, read.offer, {}, a.reservationId);
        const due = swap?.due ?? 0;
        const order = await c.boxOffice.exchangeTickets(c.workspaceId, email, a.reservationId, "holdId" in read ? read.holdId : (swap as HoldView).id, due > 0 ? chargeWith(await paymentMethodFor(d.kit, c.workspaceId, a.paymentMethodId)) : null);
        return { reservation: reservationOf(order), priceDifference: priceOf(due), changeFee: swap?.exchange?.fee ?? 0 };
      },
    })
    .register({
      name: "cancel_reservation",
      title: "Cancel reservation",
      description: "Cancel one of the user's ticket orders for a refund, where the site's refund policy allows it (list_reservations says whether, and what would come back). Returns the new status, what is refunded to the card it was paid with and what is kept. The tickets stop admitting anyone and cannot be restored. Only call when the user asked to cancel.",
      schemaOrg: { action: "CancelAction", object: "Reservation" },
      effect: "undo",
      hints: UNDOES,
      consequential: true,
      untrustedContent: false,
      requiresAuth: true,
      errors: codes([SIGN_IN_REQUIRED_CODE, "ORDER_NOT_FOUND"], REFUND_RULE_ERRORS),
      pages: [EVERY_PAGE],
      input: { reservationId: reservationId() },
      output: { reservationId: z.string(), reservationStatus: z.enum(["ReservationCancelled"]), refund: z.object(priceSpecificationShape()), penalty: z.object(priceSpecificationShape()).describe("What was kept."), refundReason: z.string().describe("The condition of the refund policy that allowed it.") },
      examples: [{ input: { reservationId: "OR-70002" }, output: { reservationId: "OR-70002", reservationStatus: "ReservationCancelled", refund: { price: 28, priceCurrency: "USD" }, penalty: { price: 7, priceCurrency: "USD" }, refundReason: "flex-fare" } }],
      handler: async (a, c) => {
        const order = await c.boxOffice.refundOrder(c.workspaceId, await writerOf(c.callers), a.reservationId);
        const refunded = order.refund?.amount ?? 0;
        return { reservationId: order.id, reservationStatus: "ReservationCancelled" as const, refund: priceOf(refunded), penalty: priceOf(Math.round((order.paid - refunded) * 100) / 100), refundReason: order.refund?.reason ?? "" };
      },
    });
}
