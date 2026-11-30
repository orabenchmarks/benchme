import {
  TICKETS_POLICY,
  ticketsFreeExchangesLeft,
  ticketsHasStarted,
  ticketsMembershipMonth,
  ticketsOrderTerms,
  type TicketsEvent,
  type TicketsExchangeQuote,
  type TicketsExchangeRecord,
  type TicketsExtra,
  type TicketsFare,
  type TicketsHoldQuote,
  type TicketsOrderExtra,
  type TicketsOrderTerms,
  type TicketsOrderTicket,
  type TicketsShowing,
  type TicketsShowingChange,
  type TicketsTicketType,
  type TicketsVenue,
} from "@benchme/scenarios";
import type { ChargeWith } from "@benchme/site-kit";
import type { HoldRow, OrderPayment, OrderRow } from "../db/sales-store.js";
import { screenOf } from "./showing-states.js";

/** What a buyer asks to hold, as every door takes it. */
export interface HoldInput {
  showingId: string;
  seats?: { seat: string; ticketType: TicketsTicketType }[] | undefined;
  bestAvailable?: ({ tier?: string | undefined } & Partial<Record<TicketsTicketType, number>>) | undefined;
  wheelchairUsers?: number | undefined;
  fare?: TicketsFare | undefined;
  extras?: { code: string; quantity?: number | undefined }[] | undefined;
  /** The order this hold is to exchange: its tickets count against the new ones. */
  exchangeOrderId?: string | undefined;
}

type Where = { showingId: string; eventId: string; title: string; venue: { id: string; name: string; city: string }; screen: string; date: string; time: string; doorsTime: string };

export const HOLD_STATUSES = ["active", "expired", "used", "released"] as const;
/** A hold: the places, their itemised price, what is due, the terms, and until when it is good. */
export interface HoldView extends Where {
  id: string;
  status: (typeof HOLD_STATUSES)[number];
  expiresAt: string;
  seats: string[];
  area: string | null;
  tickets: TicketsOrderTicket[];
  extras: TicketsOrderExtra[];
  fare: TicketsFare;
  member: boolean;
  ticketsTotal: number;
  flexTotal: number;
  bookingFee: number;
  extrasTotal: number;
  total: number;
  /** The exchange's sums and the order it is for, when the hold is for one. */
  exchange: (TicketsExchangeQuote & { orderId: string }) | null;
  /** What paying for the hold charges. */
  due: number;
  terms: TicketsHoldQuote["terms"];
}

export interface OrderView {
  id: string;
  email: string;
  status: "confirmed" | "refunded";
  placedAt: string;
  event: { id: string; title: string; kind: TicketsEvent["kind"]; ageRule: string };
  showing: { id: string; date: string; time: string; doorsTime: string; format: TicketsShowing["format"]; status: TicketsShowing["status"]; change: TicketsShowingChange | null; venue: { id: string; name: string; city: string }; screen: string };
  /** Whether the showing has yet to start. */
  upcoming: boolean;
  fare: TicketsFare;
  member: boolean;
  seats: string[];
  tickets: TicketsOrderTicket[];
  extras: TicketsOrderExtra[];
  ticketsTotal: number;
  flexTotal: number;
  bookingFee: number;
  extrasTotal: number;
  total: number;
  /** Everything charged for the order: the purchase and each exchange. */
  paid: number;
  payments: OrderPayment[];
  exchanges: TicketsExchangeRecord[];
  refund: { amount: number; reason: string; on: string } | null;
  terms: TicketsOrderTerms;
}

export interface MembershipView {
  member: boolean;
  name: string;
  monthly: number;
  joinedOn: string | null;
  /** The membership month today is in; null for someone who is not a member. */
  month: { from: string; to: string } | null;
  freeExchangesPerMonth: number;
  freeExchangesLeft: number;
}

export type OrderFilter = { when?: "upcoming" | "past" | "all" | undefined; status?: "confirmed" | "refunded" | undefined };

/**
 * Holds and orders: what a signed-in account does at the box office. Every method takes the workspace and then the
 * account's email, which a door takes from the session and from nowhere else. Ledgered by the site
 * (../db/ledger.ts), so every hold and write asks for a sign-in and is recorded through every door.
 */
export interface BoxOffice {
  holdSeats(ws: string, email: string, input: HoldInput): Promise<HoldView>;
  getHold(ws: string, email: string, id: string): Promise<HoldView | null>;
  listHolds(ws: string, email: string): Promise<HoldView[]>;
  buyTickets(ws: string, email: string, holdId: string, payment: ChargeWith): Promise<OrderView>;
  listOrders(ws: string, email: string, filter: OrderFilter): Promise<OrderView[]>;
  getOrder(ws: string, email: string, id: string): Promise<OrderView | null>;
  exchangeTickets(ws: string, email: string, orderId: string, holdId: string, payment: ChargeWith | null): Promise<OrderView>;
  refundOrder(ws: string, email: string, orderId: string): Promise<OrderView>;
  getMembership(ws: string, email: string): Promise<MembershipView>;
}

/** What a view is drawn from besides the row itself. */
export type Around = { showing: TicketsShowing; event: TicketsEvent; venue: TicketsVenue };

const where = ({ showing, event, venue }: Around): Where => ({
  showingId: showing.id, eventId: event.id, title: event.title, venue: { id: venue.id, name: venue.name, city: venue.city }, screen: screenOf(venue, showing).name, date: showing.date, time: showing.time, doorsTime: showing.doorsTime,
});

export function holdView(hold: HoldRow, around: Around, wall: Date): HoldView {
  const q = hold.quote;
  return {
    id: hold.id,
    status: hold.status === "active" && Date.parse(hold.expiresAt) <= wall.getTime() ? "expired" : hold.status,
    expiresAt: hold.expiresAt,
    ...where(around),
    seats: q.seats, area: q.area, tickets: q.tickets, extras: q.extras, fare: q.fare, member: q.member,
    ticketsTotal: q.ticketsTotal, flexTotal: q.flexTotal, bookingFee: q.bookingFee, extrasTotal: q.extrasTotal, total: q.total,
    exchange: q.exchange && hold.exchangeOrderId ? { ...q.exchange, orderId: hold.exchangeOrderId } : null,
    due: hold.due,
    terms: q.terms,
  };
}

export function orderView(order: OrderRow, around: Around, extras: readonly TicketsExtra[], clock: string): OrderView {
  const { showing, event, venue } = around;
  return {
    id: order.id, email: order.email, status: order.status, placedAt: order.placedAt,
    event: { id: event.id, title: event.title, kind: event.kind, ageRule: event.ageRule },
    showing: { id: showing.id, date: showing.date, time: showing.time, doorsTime: showing.doorsTime, format: showing.format, status: showing.status, change: showing.change, venue: { id: venue.id, name: venue.name, city: venue.city }, screen: screenOf(venue, showing).name },
    upcoming: !ticketsHasStarted(showing, clock),
    fare: order.fare, member: order.member,
    seats: order.tickets.flatMap((t) => t.seat ?? []),
    tickets: order.tickets, extras: order.extras,
    ticketsTotal: order.ticketsTotal, flexTotal: order.flexTotal, bookingFee: order.bookingFee, extrasTotal: order.extrasTotal, total: order.total,
    paid: order.paid, payments: order.payments, exchanges: order.exchanges, refund: order.refund,
    terms: ticketsOrderTerms({ order, showing, extras, now: clock }),
  };
}

export function membershipView(joinedOn: string | null, freeExchangeDays: readonly string[], today: string): MembershipView {
  const m = TICKETS_POLICY.membership;
  return {
    member: joinedOn !== null, name: m.name, monthly: m.monthly, joinedOn,
    month: joinedOn ? ticketsMembershipMonth(joinedOn, today) : null,
    freeExchangesPerMonth: m.freeExchangesPerMonth,
    freeExchangesLeft: ticketsFreeExchangesLeft(joinedOn, freeExchangeDays, today),
  };
}
