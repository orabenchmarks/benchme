import {
  TICKETS_POLICY,
  ticketsExchangeProblem,
  ticketsFreeExchangesLeft,
  ticketsHoldQuote,
  ticketsIsHoldQuote,
  ticketsIsRefund,
  ticketsOnSaleProblem,
  ticketsRefundDecision,
  ticketsStartMs,
  type TicketsEvent,
  type TicketsShowing,
  type TicketsVenue,
} from "@benchme/scenarios";
import { DomainError, type ChargeWith, type Payments } from "@benchme/site-kit";
import { randomBytes } from "node:crypto";
import type { CatalogStore } from "../db/catalog-store.js";
import type { HoldRow, OrderRow, SalesStore } from "../db/sales-store.js";
import { holdView, membershipView, orderView, type Around, type BoxOffice, type HoldInput, type HoldView, type MembershipView, type OrderFilter, type OrderView } from "./box-office.js";
import type { FaultDesk } from "./fault-desk.js";
import type { TicketMail } from "./mail.js";
import { notFound, refuse } from "./refusals.js";
import { screenOf, type Except, type ShowingStates } from "./showing-states.js";

export type BoxOfficeDeps = {
  catalog: CatalogStore;
  sales: SalesStore;
  states: ShowingStates;
  desk: FaultDesk;
  payments: Payments;
  mail: TicketMail;
  /** The scenario's clock (ISO 8601): what every deadline of the policy is read against. */
  clock: string;
  /** The wall clock a hold's minutes run on: the one thing here that real time decides. Injected so a test can move it. */
  wall: () => Date;
  newHoldId?: () => string;
};

/**
 * The box office. Every decision is the rules' (@benchme/scenarios, sites2/tickets): this class reads what they need
 * from the stores, asks them, and keeps what they allow. A hold and a write run inside the caller's transaction
 * (the site's ledgered wrapper opens it), with the showing's row locked, so two buyers cannot both find a seat free
 * and a refused purchase keeps nothing: no order, no charge, and the hold still good.
 */
export class BoxOfficeService implements BoxOffice {
  private readonly today: string;
  private readonly newHoldId: () => string;
  constructor(private readonly d: BoxOfficeDeps) {
    this.today = d.clock.slice(0, 10);
    this.newHoldId = d.newHoldId ?? (() => `h_${randomBytes(8).toString("hex")}`);
  }

  private async around(ws: string, showing: TicketsShowing): Promise<Around> {
    return { showing, event: (await this.d.catalog.event(ws, showing.eventId)) as TicketsEvent, venue: (await this.d.catalog.venue(ws, showing.venueId)) as TicketsVenue };
  }

  private async showing(ws: string, id: string): Promise<TicketsShowing> {
    const showing = await this.d.catalog.showing(ws, id);
    if (!showing) throw notFound("NOT_FOUND", `showing ${id}`);
    return showing;
  }

  /** The account's own order; another account's reads as one that does not exist. */
  private async ownOrder(ws: string, email: string, id: string): Promise<OrderRow> {
    const order = await this.d.sales.order(ws, id);
    if (!order || order.email !== email) throw notFound("ORDER_NOT_FOUND", `order ${id}`);
    return order;
  }

  /** The account's own hold, still good at this moment: not used, not replaced, not run out. */
  private async usableHold(ws: string, email: string, id: string): Promise<HoldRow> {
    const hold = await this.d.sales.hold(ws, id);
    if (!hold || hold.email !== email) throw notFound("HOLD_NOT_FOUND", `hold ${id}: hold the seats again`);
    if (hold.status === "used") throw new DomainError("HOLD_USED", "that hold has already been used", 409);
    if (hold.status === "released") throw new DomainError("HOLD_RELEASED", "that hold was replaced by a later hold at the same showing", 409);
    if (Date.parse(hold.expiresAt) <= this.d.wall().getTime()) throw new DomainError("HOLD_EXPIRED", `that hold has run out (a hold lasts ${TICKETS_POLICY.holdMinutes} minutes): hold the seats again`, 409);
    return hold;
  }

  private async freeExchangesLeft(ws: string, email: string): Promise<number> {
    return ticketsFreeExchangesLeft(await this.d.catalog.memberSince(ws, email), await this.d.sales.freeExchangeDays(ws, email), this.today);
  }

  async holdSeats(ws: string, email: string, input: HoldInput): Promise<HoldView> {
    const showing = await this.showing(ws, input.showingId);
    await this.d.desk.meet(ws, "hold_seats", showing.id);
    const order = input.exchangeOrderId ? await this.ownOrder(ws, email, input.exchangeOrderId) : null;
    await this.d.catalog.lockShowings(ws, [showing.id]);
    const around = await this.around(ws, showing);
    const from = order ? await this.showing(ws, order.showingId) : null;
    // The account's earlier hold here is about to be replaced, and an order being exchanged may move within its own showing: neither counts as taken.
    const except: Except = { holdsOf: email, orderId: order && order.showingId === showing.id ? order.id : undefined };
    const now = (await this.d.states.of(ws, [showing], new Map([[around.venue.id, around.venue]]), except)).get(showing.id)!;
    const { tier, ...counts } = input.bestAvailable ?? {};
    const quote = ticketsHoldQuote(
      {
        event: around.event, venue: around.venue, screen: screenOf(around.venue, showing), showing, occupancy: now.seating.occupancy, extras: await this.d.catalog.extras(ws),
        member: (await this.d.catalog.memberSince(ws, email)) !== null,
        band: now.band,
        exchange: order && from ? { order, from, fromEvent: (await this.d.catalog.event(ws, from.eventId)) as TicketsEvent, freeExchangesLeft: await this.freeExchangesLeft(ws, email) } : undefined,
        now: this.d.clock,
      },
      { seats: input.seats?.map((s) => ({ seat: s.seat, type: s.ticketType })), best: input.bestAvailable ? { tier, tickets: counts } : undefined, wheelchairUsers: input.wheelchairUsers, fare: input.fare, extras: input.extras },
    );
    if (!ticketsIsHoldQuote(quote)) throw refuse(quote);
    await this.d.sales.releaseHolds(ws, email, showing.id);
    const hold: HoldRow = { id: this.newHoldId(), email, showingId: showing.id, status: "active", expiresAt: new Date(this.d.wall().getTime() + TICKETS_POLICY.holdMinutes * 60_000).toISOString(), exchangeOrderId: order?.id ?? null, due: quote.due, quote };
    await this.d.sales.insertHold(ws, hold);
    return holdView(hold, around, this.d.wall());
  }

  async getHold(ws: string, email: string, id: string): Promise<HoldView | null> {
    const hold = await this.d.sales.hold(ws, id);
    return hold && hold.email === email ? holdView(hold, await this.around(ws, await this.showing(ws, hold.showingId)), this.d.wall()) : null;
  }

  async listHolds(ws: string, email: string): Promise<HoldView[]> {
    const out: HoldView[] = [];
    for (const hold of await this.d.sales.holdsOf(ws, email)) out.push(holdView(hold, await this.around(ws, await this.showing(ws, hold.showingId)), this.d.wall()));
    return out;
  }

  /** What the hold fixed still stands: the showing is on, its price is the one quoted, and nobody else has the places. */
  private async stillGood(ws: string, hold: HoldRow, around: Around, except: Except): Promise<void> {
    const onSale = ticketsOnSaleProblem(around.showing, this.d.clock);
    if (onSale) throw refuse(onSale);
    const now = (await this.d.states.of(ws, [around.showing], new Map([[around.venue.id, around.venue]]), except)).get(around.showing.id)!;
    if (now.band !== hold.quote.band) throw new DomainError("PRICE_CHANGED", "the price of this showing has changed since the seats were held: hold them again to see the new price", 409);
    const { sold, areas } = now.seating.occupancy;
    const area = screenOf(around.venue, around.showing).areas.find((a) => a.code === hold.quote.area);
    const gone = hold.quote.seats.some((s) => sold.has(s)) || (area !== undefined && (areas[area.code] ?? 0) + hold.quote.tickets.length > area.capacity);
    if (gone) throw new DomainError("SEATS_TAKEN", "those seats have been sold to someone else since they were held: hold other seats", 409);
  }

  async buyTickets(ws: string, email: string, holdId: string, payment: ChargeWith): Promise<OrderView> {
    const found = await this.usableHold(ws, email, holdId);
    if (found.exchangeOrderId) throw new DomainError("HOLD_IS_FOR_EXCHANGE", `that hold was made to exchange order ${found.exchangeOrderId}: exchange the order with it`, 409);
    await this.d.catalog.lockShowings(ws, [found.showingId]);
    // Read again under the lock: of two purchases made at once with one hold, the second finds it used.
    const hold = await this.usableHold(ws, email, holdId);
    const around = await this.around(ws, await this.showing(ws, hold.showingId));
    await this.d.desk.meet(ws, "buy_tickets", hold.showingId, hold.quote.seats);
    await this.stillGood(ws, hold, around, { holdsOf: email });
    const q = hold.quote;
    // The price is the hold's: nothing it fixed is worked out again.
    const charge = await this.d.payments.charge({ ws, email, method: payment, amount: q.total, memo: `${around.event.title}, ${around.showing.date} ${around.showing.time}` });
    const id = await this.d.sales.nextOrderId(ws);
    await this.d.sales.insertOrder(ws, { id, email, showingId: hold.showingId, fare: q.fare, member: q.member, tickets: q.tickets, extras: q.extras, ticketsTotal: q.ticketsTotal, flexTotal: q.flexTotal, bookingFee: q.bookingFee, extrasTotal: q.extrasTotal, total: q.total, paid: q.total, placedAt: this.d.clock });
    await this.d.sales.addPayment(ws, id, { chargeId: charge.id, kind: "purchase", amount: charge.amount });
    await this.d.sales.markHoldUsed(ws, hold.id);
    const order = (await this.getOrder(ws, email, id)) as OrderView;
    await this.d.mail.tickets(ws, order);
    return order;
  }

  async listOrders(ws: string, email: string, filter: OrderFilter): Promise<OrderView[]> {
    const orders = (await this.d.sales.ordersOf(ws, email)).filter((o) => !filter.status || o.status === filter.status);
    const showings = new Map((await this.d.catalog.showings(ws, [...new Set(orders.map((o) => o.showingId))])).map((s) => [s.id, s]));
    const extras = await this.d.catalog.extras(ws);
    const views: (OrderView & { at: number })[] = [];
    for (const o of orders) {
      const showing = showings.get(o.showingId) as TicketsShowing;
      views.push({ ...orderView(o, await this.around(ws, showing), extras, this.d.clock), at: ticketsStartMs(showing) });
    }
    // What is coming first, soonest first; then what has been, latest first.
    const coming = views.filter((v) => v.upcoming).sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
    const been = views.filter((v) => !v.upcoming).sort((a, b) => b.at - a.at || a.id.localeCompare(b.id));
    const wanted = filter.when === "upcoming" ? coming : filter.when === "past" ? been : [...coming, ...been];
    return wanted.map(({ at: _at, ...view }) => view);
  }

  async getOrder(ws: string, email: string, id: string): Promise<OrderView | null> {
    const order = await this.d.sales.order(ws, id);
    if (!order || order.email !== email) return null;
    return orderView(order, await this.around(ws, await this.showing(ws, order.showingId)), await this.d.catalog.extras(ws), this.d.clock);
  }

  async exchangeTickets(ws: string, email: string, orderId: string, holdId: string, payment: ChargeWith | null): Promise<OrderView> {
    const first = await this.ownOrder(ws, email, orderId);
    const found = await this.usableHold(ws, email, holdId);
    if (found.exchangeOrderId !== orderId) throw new DomainError("HOLD_NOT_FOR_ORDER", "that hold was not made to exchange this order: hold the new seats naming the order", 409);
    await this.d.catalog.lockShowings(ws, [first.showingId, found.showingId]);
    const [order, hold] = [await this.ownOrder(ws, email, orderId), await this.usableHold(ws, email, holdId)];
    const [from, to] = [await this.around(ws, await this.showing(ws, order.showingId)), await this.around(ws, await this.showing(ws, hold.showingId))];
    const refused = ticketsExchangeProblem({ order, from: from.showing, fromEvent: from.event, to: to.showing, toEvent: to.event, places: hold.quote.tickets.length, now: this.d.clock });
    if (refused) throw refuse(refused);
    await this.stillGood(ws, hold, to, { holdsOf: email, orderId: from.showing.id === to.showing.id ? order.id : undefined });
    const swap = hold.quote.exchange;
    // The hold promised a free exchange, and the member's last one has been spent since: the price it fixed no longer stands.
    if (!swap || (swap.free && (await this.freeExchangesLeft(ws, email)) === 0)) throw new DomainError("PRICE_CHANGED", "the cost of this exchange has changed since the seats were held: hold them again", 409);
    if (swap.due > 0 && !payment) throw new DomainError("PAYMENT_REQUIRED", `this exchange costs $${swap.due.toFixed(2)}: give a payment`, 402);
    const charge = swap.due > 0 && payment ? await this.d.payments.charge({ ws, email, method: payment, amount: swap.due, memo: `Exchange of order ${order.id}` }) : null;
    const total = Math.round((hold.quote.ticketsTotal + order.flexTotal + order.bookingFee + order.extrasTotal) * 100) / 100;
    await this.d.sales.moveOrder(ws, order.id, { showingId: to.showing.id, tickets: hold.quote.tickets, ticketsTotal: hold.quote.ticketsTotal, total, paidMore: swap.due }, { fromShowingId: from.showing.id, toShowingId: to.showing.id, fee: swap.fee, difference: swap.difference, free: swap.free, on: this.today });
    if (charge) await this.d.sales.addPayment(ws, order.id, { chargeId: charge.id, kind: "exchange", amount: charge.amount });
    await this.d.sales.markHoldUsed(ws, hold.id);
    const view = (await this.getOrder(ws, email, order.id)) as OrderView;
    await this.d.mail.exchanged(ws, view, swap.due);
    return view;
  }

  async refundOrder(ws: string, email: string, orderId: string): Promise<OrderView> {
    const first = await this.ownOrder(ws, email, orderId);
    await this.d.catalog.lockShowings(ws, [first.showingId]);
    const order = await this.ownOrder(ws, email, orderId);
    const decision = ticketsRefundDecision({ order, showing: await this.showing(ws, order.showingId), extras: await this.d.catalog.extras(ws), now: this.d.clock });
    if (!ticketsIsRefund(decision)) throw refuse(decision);
    // The money goes back to the charges it came from, oldest first, each up to what it has left.
    let left = Math.round(decision.amount * 100);
    for (const p of order.payments) {
      const charge = await this.d.payments.getCharge(ws, p.chargeId);
      const take = Math.min(left, Math.round(((charge?.amount ?? 0) - (charge?.refunded ?? 0)) * 100));
      if (take <= 0) continue;
      await this.d.payments.refund({ ws, chargeId: p.chargeId, amount: take / 100 });
      left -= take;
    }
    if (left > 0) throw new Error(`order ${order.id}: $${(left / 100).toFixed(2)} of its refund has no charge to go back to`);
    await this.d.sales.markRefunded(ws, order.id, { amount: decision.amount, reason: decision.reason, on: this.today });
    const view = (await this.getOrder(ws, email, order.id)) as OrderView;
    await this.d.mail.refunded(ws, view);
    return view;
  }

  async getMembership(ws: string, email: string): Promise<MembershipView> {
    return membershipView(await this.d.catalog.memberSince(ws, email), await this.d.sales.freeExchangeDays(ws, email), this.today);
  }
}
