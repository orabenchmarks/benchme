import { CUJ2_NOW, CUJ2_TODAY, usd } from "../../cuj-v2/world.js";
import { TICKETS_POLICY, ticketsAddDays, ticketsHasStarted, ticketsHoursBefore, ticketsHoursUntil, ticketsProblem, type TicketsProblem } from "./policy.js";
import type { TicketsEvent, TicketsExtra, TicketsFare, TicketsOrderExtra, TicketsShowing } from "./types.js";

/** What the rules need to know of an order: a seeded row is one, and so is an order the site has just sold. */
export interface TicketsOrderFacts {
  status: "confirmed" | "refunded";
  fare: TicketsFare;
  tickets: readonly unknown[];
  extras: readonly TicketsOrderExtra[];
  ticketsTotal: number;
  flexTotal: number;
  bookingFee: number;
  /** Everything charged for the order so far: the purchase, and each exchange's difference and fee. */
  paid: number;
}

type ShowingFacts = Pick<TicketsShowing, "id" | "eventId" | "date" | "time" | "status">;
type EventFacts = Pick<TicketsEvent, "id" | "kind" | "title">;

/** Whether tickets can be held for a showing at all: it has not been cancelled and has not begun. */
export function ticketsOnSaleProblem(showing: ShowingFacts, now: string = CUJ2_NOW): TicketsProblem | null {
  if (showing.status === "cancelled") return ticketsProblem("SHOWING_CANCELLED", "that showing has been cancelled");
  return ticketsHasStarted(showing, now) ? ticketsProblem("SHOWING_STARTED", "that showing has already started") : null;
}

export interface TicketsExchangeFacts {
  order: TicketsOrderFacts;
  from: ShowingFacts;
  fromEvent: EventFacts;
  to: ShowingFacts;
  toEvent: EventFacts;
  /** How many places the new hold takes. */
  places: number;
  now?: string;
}

type ExchangeCheck = { code: string; check: (f: TicketsExchangeFacts & { now: string }) => string | null };

/** What an exchange must pass, in order: one entry per rule of the exchange policy. */
export const TICKETS_EXCHANGE_CHECKS: readonly ExchangeCheck[] = [
  { code: "ORDER_REFUNDED", check: (f) => (f.order.status === "refunded" ? "that order has been refunded" : null) },
  { code: "SHOWING_CANCELLED", check: (f) => (f.from.status === "cancelled" ? "that showing was cancelled: the order can be refunded in full instead" : null) },
  {
    code: "EXCHANGE_WINDOW_CLOSED",
    check: (f) => (ticketsHoursUntil(f.from, f.now) < TICKETS_POLICY.exchangeCutoffHours ? `tickets can be exchanged up to ${TICKETS_POLICY.exchangeCutoffHours} hours before the start, and that time has passed` : null),
  },
  {
    code: "EXCHANGE_SAME_EVENT_ONLY",
    check: (f) => {
      if (f.to.eventId === f.from.eventId) return null;
      if (f.fromEvent.kind !== "film") return `tickets for ${f.fromEvent.title} can move only to another date of the same event`;
      return f.toEvent.kind !== "film" ? "film tickets can be exchanged for another film showing, not for a live event" : null;
    },
  },
  { code: "EXCHANGE_PARTY_SIZE", check: (f) => (f.places !== f.order.tickets.length ? `an exchange keeps the number of tickets: this order has ${f.order.tickets.length}` : null) },
];

/** Why this order cannot be exchanged into that showing, or null when it can. */
export function ticketsExchangeProblem(facts: TicketsExchangeFacts): TicketsProblem | null {
  const f = { ...facts, now: facts.now ?? CUJ2_NOW };
  for (const rule of TICKETS_EXCHANGE_CHECKS) {
    const message = rule.check(f);
    if (message) return ticketsProblem(rule.code, message);
  }
  return null;
}

/** What an exchange costs: the old tickets count against the new, a difference is paid and never paid back, and a fee is charged unless it is one of a member's free exchanges. */
export interface TicketsExchangeQuote {
  /** What the tickets being given up are worth. */
  credit: number;
  newTickets: number;
  /** New above old, to pay; 0 when the new tickets cost the same or less. */
  difference: number;
  /** Old above new, which is not refunded. */
  forfeited: number;
  fee: number;
  /** True when a member's free exchange covers the fee. */
  free: boolean;
  /** To pay now: the difference and the fee. */
  due: number;
}

export function ticketsExchangeQuote(order: Pick<TicketsOrderFacts, "ticketsTotal" | "tickets">, newTickets: number, freeExchangesLeft: number): TicketsExchangeQuote {
  const credit = order.ticketsTotal;
  const difference = usd(Math.max(0, newTickets - credit));
  const free = freeExchangesLeft > 0;
  const fee = free ? 0 : usd(TICKETS_POLICY.exchangeFeePerTicket * order.tickets.length);
  return { credit, newTickets, difference, forfeited: usd(Math.max(0, credit - newTickets)), fee, free, due: usd(difference + fee) };
}

/** The membership month `today` is in: it runs from the day of the month the member joined on. */
export function ticketsMembershipMonth(joinedOn: string, today: string = CUJ2_TODAY): { from: string; to: string } {
  const day = joinedOn.slice(8, 10);
  const starting = (year: number, month: number) => new Date(Date.UTC(year, month, Number(day))).toISOString().slice(0, 10);
  const [y, m] = [Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1];
  const from = today.slice(8, 10) >= day ? starting(y, m) : starting(y, m - 1);
  const next = starting(Number(from.slice(0, 4)), Number(from.slice(5, 7)));
  return { from, to: ticketsAddDays(next, -1) };
}

/** How many free exchanges a member has left this membership month; 0 for someone who is not a member. */
export function ticketsFreeExchangesLeft(joinedOn: string | null, freeExchangeDays: readonly string[], today: string = CUJ2_TODAY): number {
  if (!joinedOn) return 0;
  const month = ticketsMembershipMonth(joinedOn, today);
  const used = freeExchangeDays.filter((d) => d >= month.from && d <= month.to).length;
  return Math.max(0, TICKETS_POLICY.membership.freeExchangesPerMonth - used);
}

export interface TicketsRefundFacts {
  order: TicketsOrderFacts;
  showing: ShowingFacts;
  extras: readonly TicketsExtra[];
  now?: string;
}
export interface TicketsRefundDecision {
  /** Which condition of the policy allows it. */
  reason: string;
  amount: number;
  /** What is not given back, itemised. */
  kept: { what: string; amount: number }[];
}
type Facts = TicketsRefundFacts & { now: string };

/** One condition of the refund policy: null when it does not concern the order, a refusal when it does and says no, else what it gives back. */
export interface TicketsRefundCondition {
  code: string;
  decide(f: Facts): TicketsRefundDecision | TicketsProblem | null;
}

const everything = (reason: string, f: Facts): TicketsRefundDecision => ({ reason, amount: f.order.paid, kept: [] });

function flexRefund(f: Facts): TicketsRefundDecision {
  const refundable = f.order.extras.filter((e) => f.extras.find((x) => x.code === e.code)?.refundable ?? false);
  const amount = usd(Math.min(f.order.paid, f.order.ticketsTotal + refundable.reduce((sum, e) => sum + e.total, 0)));
  const kept = [
    { what: "booking fee", amount: f.order.bookingFee },
    { what: "flex supplement", amount: f.order.flexTotal },
    ...f.order.extras.filter((e) => !refundable.includes(e)).map((e) => ({ what: e.name, amount: e.total })),
  ].filter((k) => k.amount > 0);
  // Whatever else was paid went on exchanges: their fees, and differences later given up.
  const rest = usd(f.order.paid - amount - kept.reduce((sum, k) => sum + k.amount, 0));
  return { reason: "flex-fare", amount, kept: rest > 0 ? [...kept, { what: "exchange fees and differences", amount: rest }] : kept };
}

/**
 * The refund policy, first condition that concerns the order decides. A registry: a condition added here is a way to
 * be refunded (or a reason not to be) nowhere else.
 */
export const TICKETS_REFUND_CONDITIONS: readonly TicketsRefundCondition[] = [
  { code: "already-refunded", decide: (f) => (f.order.status === "refunded" ? ticketsProblem("ALREADY_REFUNDED", "that order has already been refunded") : null) },
  { code: "event-cancelled", decide: (f) => (f.showing.status === "cancelled" ? everything("event-cancelled", f) : null) },
  { code: "event-passed", decide: (f) => (ticketsHasStarted(f.showing, f.now) ? ticketsProblem("EVENT_PASSED", "that showing has already started") : null) },
  { code: "event-rescheduled", decide: (f) => (f.showing.status === "rescheduled" ? everything("event-rescheduled", f) : null) },
  {
    code: "flex-fare",
    decide: (f) => {
      if (f.order.fare !== "flex") return null;
      if (ticketsHoursUntil(f.showing, f.now) < TICKETS_POLICY.flexRefundCutoffHours) return ticketsProblem("REFUND_WINDOW_CLOSED", `flexible tickets can be refunded up to ${TICKETS_POLICY.flexRefundCutoffHours} hours before the start, and that time has passed`);
      return flexRefund(f);
    },
  },
];

export const ticketsIsRefund = (decision: TicketsRefundDecision | TicketsProblem): decision is TicketsRefundDecision => "amount" in decision;

/** What refunding the order gives back and why, or why it cannot be refunded. */
export function ticketsRefundDecision(facts: TicketsRefundFacts): TicketsRefundDecision | TicketsProblem {
  const f = { ...facts, now: facts.now ?? CUJ2_NOW };
  for (const condition of TICKETS_REFUND_CONDITIONS) {
    const decided = condition.decide(f);
    if (decided) return decided;
  }
  return ticketsProblem("NOT_REFUNDABLE", "these tickets are not refundable: only flexible tickets, and tickets for a showing that was cancelled or moved, can be refunded");
}

/** What can still be done with an order, as its page states it: the deadlines are the policy's, read off the showing. */
export interface TicketsOrderTerms {
  canExchange: boolean;
  /** The last moment an exchange can be made; null when the order cannot be exchanged at all. */
  exchangeableUntil: string | null;
  canRefund: boolean;
  /** The last moment a flexible order can be refunded; null for an order with no such deadline. */
  refundableUntil: string | null;
  /** What a refund made now would give back; null when none can be made. */
  refundAmount: number | null;
}

export function ticketsOrderTerms(facts: TicketsRefundFacts): TicketsOrderTerms {
  const now = facts.now ?? CUJ2_NOW;
  const live = facts.order.status === "confirmed" && facts.showing.status !== "cancelled";
  const exchangeableUntil = live ? ticketsHoursBefore(facts.showing, TICKETS_POLICY.exchangeCutoffHours) : null;
  const decision = ticketsRefundDecision(facts);
  return {
    canExchange: live && ticketsHoursUntil(facts.showing, now) >= TICKETS_POLICY.exchangeCutoffHours,
    exchangeableUntil,
    canRefund: ticketsIsRefund(decision),
    refundableUntil: live && facts.order.fare === "flex" ? ticketsHoursBefore(facts.showing, TICKETS_POLICY.flexRefundCutoffHours) : null,
    refundAmount: ticketsIsRefund(decision) ? decision.amount : null,
  };
}
