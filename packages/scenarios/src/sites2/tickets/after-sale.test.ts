import { describe, expect, it } from "vitest";
import {
  TICKETS_EXCHANGE_CHECKS,
  TICKETS_REFUND_CONDITIONS,
  ticketsExchangeProblem,
  ticketsExchangeQuote,
  ticketsFreeExchangesLeft,
  ticketsMembershipMonth,
  ticketsOrderTerms,
  ticketsRefundDecision,
  type TicketsExchangeFacts,
  type TicketsOrderFacts,
  type TicketsRefundFacts,
} from "./after-sale.js";
import { TICKETS_EXTRAS } from "./content.js";
import { TICKETS_POLICY } from "./policy.js";
import type { TicketsEvent, TicketsShowing } from "./types.js";

const NOW = "2027-03-01T09:00:00Z";
const showing = (date: string, time: string, more: Partial<TicketsShowing> = {}) => ({ id: `sh-${date}-${time}`, eventId: "f", date, time, status: "scheduled" as const, ...more });
const FILM: Pick<TicketsEvent, "id" | "kind" | "title"> = { id: "f", kind: "film", title: "The Test Reel" };
const OTHER_FILM = { id: "g", kind: "film" as const, title: "Another Reel" };
const PLAY = { id: "p", kind: "theatre" as const, title: "A Test Play" };

/** Two adult tickets at $12, flexible, with a duo combo and ticket protection: $24 + $4 flex + $3 fee + $16 + $3.90 = $50.90. */
const ORDER: TicketsOrderFacts = {
  status: "confirmed", fare: "flex", tickets: [{}, {}], ticketsTotal: 24, flexTotal: 4, bookingFee: 3, paid: 50.9,
  extras: [{ code: "combo-duo", name: "Duo combo", quantity: 1, unitPrice: 16, total: 16 }, { code: "protection", name: "Ticket protection", quantity: 2, unitPrice: 1.95, total: 3.9 }],
};
const IN_THREE_DAYS = showing("2027-03-04", "19:00");
const refund = (more: Partial<TicketsRefundFacts> & { order?: TicketsOrderFacts } = {}) => ticketsRefundDecision({ order: ORDER, showing: IN_THREE_DAYS, extras: TICKETS_EXTRAS, now: NOW, ...more });

describe("refunds", () => {
  it("give a flexible order its tickets and its snacks back, and keep the booking fee, the flex supplement and the protection", () => {
    expect(refund()).toEqual({
      reason: "flex-fare",
      amount: 40,
      kept: [{ what: "booking fee", amount: 3 }, { what: "flex supplement", amount: 4 }, { what: "Ticket protection", amount: 3.9 }],
    });
  });

  // Each case changes one thing about the order that is refunded above.
  it("refuse a standard order", () => {
    expect(refund({ order: { ...ORDER, fare: "standard" } })).toMatchObject({ code: "NOT_REFUNDABLE" });
  });

  it("refuse a flexible order inside 24 hours of the start, and allow it at 24 hours exactly", () => {
    expect(refund({ now: "2027-03-03T19:00:00Z" })).toMatchObject({ reason: "flex-fare", amount: 40 });
    expect(refund({ now: "2027-03-03T19:01:00Z" })).toMatchObject({ code: "REFUND_WINDOW_CLOSED" });
    expect(TICKETS_POLICY.flexRefundCutoffHours).toBe(24);
  });

  it("refund everything when the showing was cancelled, whatever the fare and however late", () => {
    const cancelled = showing("2027-03-04", "19:00", { status: "cancelled" });
    expect(refund({ showing: cancelled })).toEqual({ reason: "event-cancelled", amount: 50.9, kept: [] });
    expect(refund({ showing: cancelled, order: { ...ORDER, fare: "standard" } })).toMatchObject({ reason: "event-cancelled", amount: 50.9 });
    expect(refund({ showing: cancelled, now: "2027-03-05T12:00:00Z" })).toMatchObject({ reason: "event-cancelled" });
  });

  it("refund everything when the showing was moved, until its new start", () => {
    const moved = showing("2027-03-04", "19:00", { status: "rescheduled" });
    expect(refund({ showing: moved, order: { ...ORDER, fare: "standard" } })).toEqual({ reason: "event-rescheduled", amount: 50.9, kept: [] });
    expect(refund({ showing: moved, now: "2027-03-04T19:00:00Z" })).toMatchObject({ code: "EVENT_PASSED" });
  });

  it("refuse an order twice, and one whose showing has started", () => {
    expect(refund({ order: { ...ORDER, status: "refunded" } })).toMatchObject({ code: "ALREADY_REFUNDED" });
    expect(refund({ now: "2027-03-04T19:30:00Z" })).toMatchObject({ code: "EVENT_PASSED" });
  });

  it("count what an exchange cost as kept, and never give back more than was paid", () => {
    // Exchanged up by $6 for a $5 fee: the tickets are now worth $30 and $61.90 has been paid.
    expect(refund({ order: { ...ORDER, ticketsTotal: 30, paid: 61.9 } })).toMatchObject({ amount: 46, kept: [{ amount: 3 }, { amount: 4 }, { amount: 3.9 }, { what: "exchange fees and differences", amount: 5 }] });
    // Exchanged down to $18 of tickets with nothing given back then: a refund returns what the tickets are worth now.
    expect(refund({ order: { ...ORDER, ticketsTotal: 18 } })).toMatchObject({ amount: 34, kept: [{ amount: 3 }, { amount: 4 }, { amount: 3.9 }, { what: "exchange fees and differences", amount: 6 }] });
  });

  it("decide by the first condition that concerns the order", () => {
    expect(TICKETS_REFUND_CONDITIONS.map((c) => c.code)).toEqual(["already-refunded", "event-cancelled", "event-passed", "event-rescheduled", "flex-fare"]);
  });
});

describe("exchanges", () => {
  const SATURDAY = showing("2027-03-06", "20:00");
  const facts = (more: Partial<TicketsExchangeFacts> = {}): TicketsExchangeFacts => ({ order: ORDER, from: IN_THREE_DAYS, fromEvent: FILM, to: SATURDAY, toEvent: FILM, places: 2, now: NOW, ...more });
  const code = (more: Partial<TicketsExchangeFacts> = {}) => ticketsExchangeProblem(facts(more))?.code ?? null;

  it("are allowed to another showing with the same number of tickets", () => {
    expect(code()).toBeNull();
  });

  it("close two hours before the showing the order is for", () => {
    expect(code({ now: "2027-03-04T17:00:00Z" })).toBeNull();
    expect(code({ now: "2027-03-04T17:01:00Z" })).toBe("EXCHANGE_WINDOW_CLOSED");
    expect(TICKETS_POLICY.exchangeCutoffHours).toBe(2);
  });

  it("keep the number of tickets", () => {
    expect(code({ places: 3 })).toBe("EXCHANGE_PARTY_SIZE");
    expect(code({ places: 1 })).toBe("EXCHANGE_PARTY_SIZE");
  });

  it("move film tickets to any film, and live tickets only to another date of the same event", () => {
    expect(code({ to: { ...SATURDAY, eventId: "g" }, toEvent: OTHER_FILM })).toBeNull();
    expect(code({ to: { ...SATURDAY, eventId: "p" }, toEvent: PLAY })).toBe("EXCHANGE_SAME_EVENT_ONLY");
    const play = { from: { ...IN_THREE_DAYS, eventId: "p" }, fromEvent: PLAY };
    expect(code({ ...play, to: { ...SATURDAY, eventId: "p" }, toEvent: PLAY })).toBeNull();
    expect(code({ ...play, to: { ...SATURDAY, eventId: "g" }, toEvent: OTHER_FILM })).toBe("EXCHANGE_SAME_EVENT_ONLY");
  });

  it("are refused for an order already refunded, and for a cancelled showing, which is refunded instead", () => {
    expect(code({ order: { ...ORDER, status: "refunded" } })).toBe("ORDER_REFUNDED");
    expect(code({ from: { ...IN_THREE_DAYS, status: "cancelled" } })).toBe("SHOWING_CANCELLED");
    expect(TICKETS_EXCHANGE_CHECKS.map((c) => c.code)).toEqual(["ORDER_REFUNDED", "SHOWING_CANCELLED", "EXCHANGE_WINDOW_CLOSED", "EXCHANGE_SAME_EVENT_ONLY", "EXCHANGE_PARTY_SIZE"]);
  });

  it("cost the fee for each ticket and the difference when the new tickets are dearer", () => {
    expect(ticketsExchangeQuote(ORDER, 30, 0)).toEqual({ credit: 24, newTickets: 30, difference: 6, forfeited: 0, fee: 5, free: false, due: 11 });
  });

  it("cost the fee alone when the new tickets cost the same, and give nothing back when they cost less", () => {
    expect(ticketsExchangeQuote(ORDER, 24, 0)).toMatchObject({ difference: 0, forfeited: 0, fee: 5, due: 5 });
    expect(ticketsExchangeQuote(ORDER, 18, 0)).toMatchObject({ difference: 0, forfeited: 6, fee: 5, due: 5 });
  });

  it("charge a member with a free exchange left no fee, and still the difference", () => {
    expect(ticketsExchangeQuote(ORDER, 30, 1)).toMatchObject({ difference: 6, fee: 0, free: true, due: 6 });
    expect(ticketsExchangeQuote(ORDER, 18, 2)).toMatchObject({ fee: 0, free: true, due: 0 });
  });

  it("charge the fee by the ticket", () => {
    expect(ticketsExchangeQuote({ ticketsTotal: 48, tickets: [{}, {}, {}, {}] }, 48, 0)).toMatchObject({ fee: 10, due: 10 });
    expect(TICKETS_POLICY.exchangeFeePerTicket).toBe(2.5);
  });
});

describe("a member's free exchanges", () => {
  it("are two in each membership month, which runs from the day of the month they joined on", () => {
    expect(ticketsMembershipMonth("2026-11-12", "2027-03-01")).toEqual({ from: "2027-02-12", to: "2027-03-11" });
    expect(ticketsMembershipMonth("2026-11-12", "2027-03-12")).toEqual({ from: "2027-03-12", to: "2027-04-11" });
    expect(ticketsMembershipMonth("2027-01-22", "2027-01-05")).toEqual({ from: "2026-12-22", to: "2027-01-21" });
    expect(ticketsFreeExchangesLeft("2026-11-12", [], "2027-03-01")).toBe(2);
    expect(ticketsFreeExchangesLeft("2026-11-12", ["2027-02-16"], "2027-03-01")).toBe(1);
    expect(ticketsFreeExchangesLeft("2026-11-12", ["2027-02-16", "2027-02-24"], "2027-03-01")).toBe(0);
  });

  it("count only this month's, come back when the month turns, and are none for someone who is not a member", () => {
    // The first of these was before 12 February: last month's.
    expect(ticketsFreeExchangesLeft("2026-11-12", ["2027-02-11", "2027-02-24"], "2027-03-01")).toBe(1);
    expect(ticketsFreeExchangesLeft("2026-11-12", ["2027-02-16", "2027-02-24"], "2027-03-12")).toBe(2);
    expect(ticketsFreeExchangesLeft(null, [], "2027-03-01")).toBe(0);
  });
});

describe("what an order's page says can still be done", () => {
  const terms = (more: Partial<TicketsRefundFacts> = {}) => ticketsOrderTerms({ order: ORDER, showing: IN_THREE_DAYS, extras: TICKETS_EXTRAS, now: NOW, ...more });

  it("gives the deadlines of the policy for this showing, and what a refund made now would return", () => {
    expect(terms()).toEqual({ canExchange: true, exchangeableUntil: "2027-03-04T17:00:00Z", canRefund: true, refundableUntil: "2027-03-03T19:00:00Z", refundAmount: 40 });
    expect(terms({ order: { ...ORDER, fare: "standard" } })).toEqual({ canExchange: true, exchangeableUntil: "2027-03-04T17:00:00Z", canRefund: false, refundableUntil: null, refundAmount: null });
  });

  it("closes both for a flexible order this morning, and offers only the refund for a cancelled showing", () => {
    expect(terms({ showing: showing("2027-03-01", "10:30") })).toMatchObject({ canExchange: false, canRefund: false, exchangeableUntil: "2027-03-01T08:30:00Z", refundableUntil: "2027-02-28T10:30:00Z" });
    expect(terms({ showing: showing("2027-03-04", "19:00", { status: "cancelled" }) })).toEqual({ canExchange: false, exchangeableUntil: null, canRefund: true, refundableUntil: null, refundAmount: 50.9 });
  });
});
