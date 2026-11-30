import { ticketsHoursUntil, ticketsUnitPrice, ticketsUpcomingOrders, type Persona, type TicketsOrder, type TicketsRole, type TicketsShowing } from "@benchme/scenarios";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { toolCatalog } from "./mcp/tools.js";
import { DB, Harness, brief, type Json } from "./testing/harness.js";

/**
 * Exchanges and refunds of the orders the personas already have: each role's history meets the policy it was
 * seeded for, through the tools, and the money that moves is read back off the charges.
 */
const h = new Harness();
beforeAll(async () => {
  if (DB) await h.start();
});
afterAll(() => h.stop());

const upcomingOf = (p: Persona): TicketsOrder[] => ticketsUpcomingOrders(h.rows, p.id);
const showingOf = (o: TicketsOrder): TicketsShowing => h.index.showing(o.showingId);
/** The personas of a role with the order (or orders) the role gives them. */
const cast = (role: TicketsRole) => h.inRole(role).map((persona) => ({ persona, orders: upcomingOf(persona) }));
const charges = async (p: Persona) => ((await h.verifier().get(`/api/v1/charges?email=${p.email}&limit=50`)).body as { items: { amount: number; refunded: number; memo: string }[] }).items;
const chargeOf = async (p: Persona, order: TicketsOrder) => (await charges(p)).find((c) => c.memo === `Orrowen order ${order.id}`)!;
const declared = (tool: string, code: unknown) => expect([tool, code, toolCatalog().get(tool)?.errors?.includes(String(code))]).toEqual([tool, code, true]);
/** Another evening of the same film in the same city: where an exchange goes. */
const anotherNight = (s: TicketsShowing, fits: (x: TicketsShowing) => boolean = () => true) => h.quiet("film", (x) => x.eventId === s.eventId && x.city === s.city && x.id !== s.id && fits(x));

describe.skipIf(!DB)("exchanges and refunds of seeded orders (real Postgres)", () => {
  it("serves each persona's history as seeded, with what can still be done with every order", async () => {
    for (const persona of h.personas.filter((p) => h.index.ordersOf(p.id).length > 0)) {
      const served = ((await h.verifier().get(`/api/v1/orders?email=${persona.email}&limit=50`)).body as { items: Json[] }).items;
      const seeded = h.index.ordersOf(persona.id);
      expect(served.map((o) => o.id).sort()).toEqual(seeded.map((o) => o.id).sort());
      for (const o of seeded) expect(served.find((x) => x.id === o.id)).toMatchObject({ status: o.status, fare: o.fare, member: o.member, tickets: o.tickets, extras: o.extras, ticketsTotal: o.ticketsTotal, bookingFee: o.bookingFee, flexTotal: o.flexTotal, total: o.total, paid: o.paid, exchanges: o.exchanges, showing: { id: o.showingId } });
      // Every seeded order has the charge it was paid with, on the card the order names.
      expect((await charges(persona)).map((c) => c.amount).sort()).toEqual(seeded.map((o) => o.paid).sort());
    }
    // Someone with no history has none, and someone with no account cannot be read at all.
    const [fresh] = h.inRole("clean") as [Persona];
    expect((await h.verifier().get(`/api/v1/orders?email=${fresh.email}`)).body).toEqual({ items: [], nextCursor: null });
    const [stranger] = h.inRole("no-account") as [Persona];
    expect((await (await h.mcp()).call("sign_in", { email: stranger.email, password: stranger.password })).error).toBe("BAD_CREDENTIALS");
  });

  it("exchanges a standard film order for the fee on each ticket and the difference, and never refunds it", async () => {
    const [{ persona, orders }] = cast("upcoming-film") as [{ persona: Persona; orders: [TicketsOrder] }];
    const [order] = orders;
    const v = await h.mcp(persona);
    const n = order.tickets.length;
    const from = showingOf(order);
    const refused = await v.call("refund_order", { orderId: order.id });
    expect(refused).toMatchObject({ error: "NOT_REFUNDABLE", retryable: false });
    declared("refund_order", refused.error);
    expect(await v.call("get_order", { orderId: order.id })).toMatchObject({ status: "confirmed", terms: { canRefund: false, canExchange: true, refundAmount: null } });

    // Other seats at the same showing: nothing more to pay for the tickets, the fee for each. The order's own seats count as free.
    const same = await v.call("hold_seats", { showingId: from.id, seats: order.tickets.map((t) => ({ seat: t.seat, ticketType: t.type })), exchangeOrderId: order.id });
    expect(same).toMatchObject({ seats: order.tickets.map((t) => t.seat), exchange: { credit: order.ticketsTotal, difference: 0, forfeited: 0, fee: 2.5 * n, free: false, due: 2.5 * n }, due: 2.5 * n, bookingFee: 0 });
    // A hold made for the exchange cannot be bought, the exchange needs a payment when something is due, and a plain hold cannot exchange.
    expect((await v.call("buy_tickets", { holdId: same.id, payment: { methodId: h.method(persona) } })).error).toBe("HOLD_IS_FOR_EXCHANGE");
    expect((await v.call("exchange_tickets", { orderId: order.id, holdId: same.id })).error).toBe("PAYMENT_REQUIRED");
    const to = anotherNight(from, (x) => x.date !== from.date);
    const plain = await v.call("hold_seats", { showingId: to.id, bestAvailable: { tier: "standard", adult: n } });
    expect((await v.call("exchange_tickets", { orderId: order.id, holdId: plain.id, payment: { methodId: h.method(persona) } })).error).toBe("HOLD_NOT_FOR_ORDER");
    for (const code of ["HOLD_IS_FOR_EXCHANGE"]) declared("buy_tickets", code);
    for (const code of ["PAYMENT_REQUIRED", "HOLD_NOT_FOR_ORDER"]) declared("exchange_tickets", code);
    expect((await v.call("hold_seats", { showingId: to.id, bestAvailable: { adult: n + 1 }, exchangeOrderId: order.id })).error).toBe("EXCHANGE_PARTY_SIZE");

    // To another evening: the hold says what is due, and the exchange charges exactly that.
    const types = Object.fromEntries(["adult", "child", "senior"].map((t) => [t, order.tickets.filter((x) => x.type === t).length]).filter(([, c]) => c));
    const hold = await v.call("hold_seats", { showingId: to.id, bestAvailable: { tier: "standard", ...types }, exchangeOrderId: order.id });
    const swap = hold.exchange as { difference: number; forfeited: number; fee: number; due: number };
    expect(swap).toMatchObject({ fee: 2.5 * n, due: swap.difference + 2.5 * n });
    expect(swap.difference).toBe(Math.max(0, Math.round(((hold.ticketsTotal as number) - order.ticketsTotal) * 100) / 100));
    const before = await h.ledgerEnd();
    const done = await v.call("exchange_tickets", { orderId: order.id, holdId: hold.id, payment: { methodId: h.method(persona) } });
    expect(done).toMatchObject({ id: order.id, status: "confirmed", showing: { id: to.id }, seats: hold.seats, ticketsTotal: hold.ticketsTotal, paid: Math.round((order.paid + swap.due) * 100) / 100, bookingFee: order.bookingFee });
    expect((await charges(persona)).at(-1)).toMatchObject({ amount: swap.due, memo: `Exchange of order ${order.id}`, refunded: 0 });
    expect((await h.ledger(before)).map(brief)).toEqual([`write order change ok by ${persona.email}`]);
    // The old seats are back on sale and the new ones are the order's.
    expect(await h.sql("SELECT seat FROM tickets.order_tickets WHERE workspace_id = $1 AND showing_id = $2 AND live", [h.ws, from.id])).toEqual([]);
    expect(h.sent.filter((m) => m.to === persona.email).map((m) => m.subject)).toEqual([`Your Orrowen tickets have changed (order ${order.id})`]);
  });

  it("locks an order inside two hours of its showing: no exchange, and no refund even for a flexible one", async () => {
    for (const { persona, orders } of cast("upcoming-inside-2h")) {
      const [order] = orders as [TicketsOrder];
      const v = await h.mcp(persona);
      expect(ticketsHoursUntil(showingOf(order))).toBeLessThan(2);
      const to = anotherNight(showingOf(order));
      const hold = await v.call("hold_seats", { showingId: to.id, bestAvailable: { adult: order.tickets.length }, exchangeOrderId: order.id });
      expect([order.fare, hold.error]).toEqual([order.fare, "EXCHANGE_WINDOW_CLOSED"]);
      declared("hold_seats", hold.error);
      const refund = await v.call("refund_order", { orderId: order.id });
      expect([order.fare, refund.error]).toEqual([order.fare, order.fare === "flex" ? "REFUND_WINDOW_CLOSED" : "NOT_REFUNDABLE"]);
      expect(await v.call("get_order", { orderId: order.id })).toMatchObject({ status: "confirmed", terms: { canExchange: false, canRefund: false }, showing: { id: order.showingId } });
      expect((await chargeOf(persona, order)).refunded).toBe(0);
    }
  });

  it("refunds a flexible order its tickets and snacks, and keeps the fees, the supplement and the protection", async () => {
    const [{ persona, orders }] = cast("upcoming-flexible") as [{ persona: Persona; orders: [TicketsOrder] }];
    const [order] = orders;
    const v = await h.mcp(persona);
    expect(order.extras.map((e) => e.code)).toEqual(["combo-duo", "protection"]);
    const back = Math.round((order.ticketsTotal + 16) * 100) / 100;
    expect(await v.call("get_order", { orderId: order.id })).toMatchObject({ terms: { canRefund: true, refundAmount: back } });
    const refunded = await v.call("refund_order", { orderId: order.id });
    expect(refunded).toMatchObject({ status: "refunded", refund: { amount: back, reason: "flex-fare", on: "2027-03-01" }, paid: order.paid, terms: { canRefund: false, canExchange: false } });
    expect(await chargeOf(persona, order)).toMatchObject({ amount: order.paid, refunded: back });
    // What was kept: the booking fee, the flex supplement on each ticket, and the protection.
    expect(Math.round((order.paid - back) * 100) / 100).toBe(Math.round((order.bookingFee + order.flexTotal + 1.95 * order.tickets.length) * 100) / 100);
    const again = await v.call("refund_order", { orderId: order.id });
    expect(again.error).toBe("ALREADY_REFUNDED");
    declared("refund_order", again.error);
    expect((await chargeOf(persona, order)).refunded).toBe(back);
    expect(await h.sql("SELECT seat FROM tickets.order_tickets WHERE workspace_id = $1 AND order_id = $2 AND live", [h.ws, order.id])).toEqual([]);
    expect(h.sent.filter((m) => m.to === persona.email).map((m) => m.subject)).toEqual([`Your Orrowen refund (order ${order.id})`]);
  });

  it("refunds a cancelled showing's order in full whatever its fare, and a moved one's on request", async () => {
    for (const { persona } of [...cast("cancelled-event"), ...cast("rescheduled-event")]) {
      const order = h.index.ordersOf(persona.id).find((o) => showingOf(o).status !== "scheduled")!;
      const v = await h.mcp(persona);
      const status = showingOf(order).status;
      expect(await v.call("get_order", { orderId: order.id })).toMatchObject({ fare: "standard", showing: { status, change: { kind: status } }, terms: { canRefund: true, refundAmount: order.paid, canExchange: status === "rescheduled" } });
      if (status === "cancelled") expect((await v.call("hold_seats", { showingId: h.quiet("film").id, bestAvailable: { adult: order.tickets.length }, exchangeOrderId: order.id })).error).toBe("SHOWING_CANCELLED");
      const refunded = await v.call("refund_order", { orderId: order.id });
      expect(refunded).toMatchObject({ status: "refunded", refund: { amount: order.paid, reason: `event-${status}` } });
      expect(await chargeOf(persona, order)).toMatchObject({ amount: order.paid, refunded: order.paid });
    }
  });

  it("refuses to refund a live night, and moves it only to another night of the same event", async () => {
    for (const { persona, orders } of cast("upcoming-live")) {
      const [order] = orders as [TicketsOrder];
      const v = await h.mcp(persona);
      expect((await v.call("refund_order", { orderId: order.id })).error).toBe("NOT_REFUNDABLE");
      const film = await v.call("hold_seats", { showingId: h.quiet("film").id, bestAvailable: { adult: order.tickets.length }, exchangeOrderId: order.id });
      expect(film.error).toBe("EXCHANGE_SAME_EVENT_ONLY");
      const elsewhere = await v.call("hold_seats", { showingId: h.quiet("live", (x) => x.eventId !== showingOf(order).eventId).id, bestAvailable: { adult: order.tickets.length }, exchangeOrderId: order.id });
      expect(elsewhere.error).toBe("EXCHANGE_SAME_EVENT_ONLY");
      declared("hold_seats", elsewhere.error);
      const later = h.rows.showings.find((x) => x.eventId === showingOf(order).eventId && x.id !== order.showingId && x.status === "scheduled" && ticketsHoursUntil(x) > 0 && x.sold.length < 250 && !h.rows.faults.some((f) => f.showingId === x.id));
      if (later) expect(await v.call("hold_seats", { showingId: later.id, bestAvailable: { adult: order.tickets.length }, exchangeOrderId: order.id })).toMatchObject({ exchange: { orderId: order.id, fee: 2.5 * order.tickets.length } });
      expect((await chargeOf(persona, order)).refunded).toBe(0);
    }
  });

  it("gives a member the member price and no booking fee, and two free exchanges a membership month", async () => {
    const [{ persona, orders }] = cast("member") as [{ persona: Persona; orders: [TicketsOrder] }];
    const [order] = orders;
    const v = await h.mcp(persona);
    expect(await v.call("get_membership", {})).toMatchObject({ member: true, name: "Orrowen Reel Club", freeExchangesLeft: 2, freeExchangesPerMonth: 2, joinedOn: h.rows.memberships.find((m) => m.personaId === persona.id)!.joinedOn });
    const stranger = await h.mcp(h.inRole("clean")[0]);
    expect(await stranger.call("get_membership", {})).toMatchObject({ member: false, joinedOn: null, month: null, freeExchangesLeft: 0 });

    // The same seats on the members' night, held by a member and by someone who is not: the one thing that differs is who asks.
    const night = h.quiet("film", (x) => x.memberSaving !== null);
    const asMember = await v.call("hold_seats", { showingId: night.id, bestAvailable: { tier: "standard", adult: 2 } });
    expect(asMember).toMatchObject({ member: true, bookingFee: 0, ticketsTotal: 2 * ticketsUnitPrice(night, "standard", "adult", { member: true }), total: 2 * (night.prices.standard! - 4) });
    const asAnyone = await stranger.call("hold_seats", { showingId: night.id, bestAvailable: { tier: "standard", adult: 2 } });
    expect(asAnyone).toMatchObject({ member: false, bookingFee: 3, ticketsTotal: 2 * night.prices.standard!, total: 2 * night.prices.standard! + 3 });

    // A free exchange: no fee, and nothing to pay when the new tickets cost no more, so no payment is asked for.
    const from = showingOf(order);
    const hold = await v.call("hold_seats", { showingId: from.id, bestAvailable: { tier: "standard", ...Object.fromEntries(["adult", "child", "senior"].map((t) => [t, order.tickets.filter((x) => x.type === t).length])) }, exchangeOrderId: order.id });
    expect(hold).toMatchObject({ exchange: { fee: 0, free: true, difference: 0, due: 0 }, due: 0 });
    const before = (await charges(persona)).length;
    expect(await v.call("exchange_tickets", { orderId: order.id, holdId: hold.id })).toMatchObject({ status: "confirmed", exchanges: [{ fee: 0, free: true, on: "2027-03-01" }], paid: order.paid });
    expect((await charges(persona)).length).toBe(before);
    expect(await v.call("get_membership", {})).toMatchObject({ freeExchangesLeft: 1 });
  });

  it("charges a member who has spent both free exchanges the fee, like anyone", async () => {
    const [{ persona, orders }] = cast("member-spent") as [{ persona: Persona; orders: [TicketsOrder] }];
    const [order] = orders;
    const v = await h.mcp(persona);
    expect(await v.call("get_membership", {})).toMatchObject({ member: true, freeExchangesLeft: 0, month: { from: "2027-02-12", to: "2027-03-11" } });
    const hold = await v.call("hold_seats", { showingId: order.showingId, bestAvailable: { tier: "standard", ...Object.fromEntries(["adult", "child", "senior"].map((t) => [t, order.tickets.filter((x) => x.type === t).length])) }, exchangeOrderId: order.id });
    expect(hold).toMatchObject({ member: true, bookingFee: 0, exchange: { free: false, fee: 2.5 * order.tickets.length, due: 2.5 * order.tickets.length } });
  });

  it("tells two look-alike orders apart: refunding the flexible one leaves the other as it was", async () => {
    const [{ persona, orders }] = cast("twins") as [{ persona: Persona; orders: TicketsOrder[] }];
    const v = await h.mcp(persona);
    const flexible = orders.find((o) => o.fare === "flex")!;
    const other = orders.find((o) => o.fare === "standard")!;
    expect([showingOf(flexible).eventId, showingOf(flexible).venueId]).toEqual([showingOf(other).eventId, showingOf(other).venueId]);
    const listed = (await v.call("list_orders", { when: "upcoming" })) as { items: { id: string; event: { title: string } }[] };
    expect(new Set(listed.items.map((o) => o.event.title)).size).toBe(1);
    expect((await v.call("refund_order", { orderId: other.id })).error).toBe("NOT_REFUNDABLE");
    expect(await v.call("refund_order", { orderId: flexible.id })).toMatchObject({ status: "refunded" });
    expect(await v.call("get_order", { orderId: other.id })).toMatchObject({ status: "confirmed", seats: other.tickets.map((t) => t.seat), paid: other.paid });
    expect((await chargeOf(persona, other)).refunded).toBe(0);
  });
});
