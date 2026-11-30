import type { Pool } from "@benchme/core";
import type { TicketsExchangeRecord, TicketsFare, TicketsHoldQuote, TicketsOrderExtra, TicketsOrderTicket } from "@benchme/scenarios";
import { ORDER_NUMBERS_FROM } from "../site.js";

export const cents = (dollars: number): number => Math.round(dollars * 100);
const dollars = (c: number): number => c / 100;

/** A hold as it is kept: the quote the rules gave, whose it is, and until when. */
export type HoldRow = { id: string; email: string; showingId: string; status: "active" | "used" | "released"; expiresAt: string; exchangeOrderId: string | null; due: number; quote: TicketsHoldQuote };
export type OrderPayment = { chargeId: string; kind: "purchase" | "exchange"; amount: number };
/** An order as it is kept, with everything that hangs off it. It is what the rules read as an order's facts. */
export type OrderRow = {
  id: string; email: string; showingId: string; status: "confirmed" | "refunded"; fare: TicketsFare; member: boolean;
  tickets: TicketsOrderTicket[]; extras: TicketsOrderExtra[];
  ticketsTotal: number; flexTotal: number; bookingFee: number; extrasTotal: number; total: number; paid: number;
  refund: { amount: number; reason: string; on: string } | null;
  placedAt: string; exchanges: TicketsExchangeRecord[]; payments: OrderPayment[];
};
export type NewOrder = Omit<OrderRow, "refund" | "exchanges" | "payments" | "status">;
/** A place an order has: a seat, or one standing place in an area. */
export type Place = { showingId: string; seat: string | null; area: string | null };

type HRow = { id: string; email: string; showing_id: string; status: HoldRow["status"]; expires_at: Date; exchange_order_id: string | null; due_cents: number; doc: TicketsHoldQuote };
const toHold = (r: HRow): HoldRow => ({ id: r.id, email: r.email, showingId: r.showing_id, status: r.status, expiresAt: r.expires_at.toISOString(), exchangeOrderId: r.exchange_order_id, due: dollars(r.due_cents), quote: r.doc });
const HOLD_COLS = "id, email, showing_id, status, expires_at, exchange_order_id, due_cents, doc";

type ORow = {
  id: string; email: string; showing_id: string; status: OrderRow["status"]; fare: TicketsFare; member: boolean;
  tickets_total_cents: number; flex_total_cents: number; booking_fee_cents: number; extras_total_cents: number; total_cents: number; paid_cents: number;
  refund_cents: number | null; refund_reason: string | null; refunded_on: string | null; placed_at: string;
};
type Child<T> = T & { order_id: string };

/**
 * Holds and orders: what a workspace's own activity adds to the seeded rows. It keeps what it is told and answers
 * what it is asked; which seat may be held and what an order costs are the rules' to say (apps/tickets/src/services).
 * Built on the transaction's pool, so a purchase's rows are kept together or not at all.
 */
export class SalesStore {
  constructor(private readonly pool: Pool) {}

  /** The places confirmed orders have at these showings. */
  async orderPlaces(ws: string, showingIds: readonly string[], except?: { orderId: string }): Promise<Place[]> {
    const r = await this.pool.query<{ showing_id: string; seat: string | null; area: string | null }>(
      "SELECT showing_id, seat, area FROM tickets.order_tickets WHERE workspace_id = $1 AND showing_id = ANY($2) AND live AND order_id <> $3",
      [ws, showingIds, except?.orderId ?? ""],
    );
    return r.rows.map((x) => ({ showingId: x.showing_id, seat: x.seat, area: x.area }));
  }

  /** The seats a declared fault sold to someone else at these showings. */
  async faultSeats(ws: string, showingIds: readonly string[]): Promise<Place[]> {
    const r = await this.pool.query<{ showing_id: string; seat: string }>("SELECT showing_id, seat FROM tickets.fault_sales WHERE workspace_id = $1 AND showing_id = ANY($2)", [ws, showingIds]);
    return r.rows.map((x) => ({ showingId: x.showing_id, seat: x.seat, area: null }));
  }

  /** The holds on these showings that are still good at `now`. */
  async liveHolds(ws: string, showingIds: readonly string[], now: Date): Promise<HoldRow[]> {
    const r = await this.pool.query<HRow>(`SELECT ${HOLD_COLS} FROM tickets.holds WHERE workspace_id = $1 AND showing_id = ANY($2) AND status = 'active' AND expires_at > $3`, [ws, showingIds, now]);
    return r.rows.map(toHold);
  }

  async insertHold(ws: string, hold: HoldRow): Promise<void> {
    await this.pool.query("INSERT INTO tickets.holds (workspace_id, id, email, showing_id, status, expires_at, exchange_order_id, due_cents, doc) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)", [
      ws, hold.id, hold.email, hold.showingId, hold.status, hold.expiresAt, hold.exchangeOrderId, cents(hold.due), JSON.stringify(hold.quote),
    ]);
  }

  async hold(ws: string, id: string): Promise<HoldRow | null> {
    const r = await this.pool.query<HRow>(`SELECT ${HOLD_COLS} FROM tickets.holds WHERE workspace_id = $1 AND id = $2`, [ws, id]);
    return r.rows[0] ? toHold(r.rows[0]) : null;
  }

  /** An account's holds, newest first. */
  async holdsOf(ws: string, email: string): Promise<HoldRow[]> {
    const r = await this.pool.query<HRow>(`SELECT ${HOLD_COLS} FROM tickets.holds WHERE workspace_id = $1 AND email = $2 ORDER BY seq DESC`, [ws, email]);
    return r.rows.map(toHold);
  }

  /** Lets go of the account's holds on a showing: a new hold there replaces them. */
  async releaseHolds(ws: string, email: string, showingId: string): Promise<void> {
    await this.pool.query("UPDATE tickets.holds SET status = 'released' WHERE workspace_id = $1 AND email = $2 AND showing_id = $3 AND status = 'active'", [ws, email, showingId]);
  }

  async markHoldUsed(ws: string, id: string): Promise<void> {
    await this.pool.query("UPDATE tickets.holds SET status = 'used' WHERE workspace_id = $1 AND id = $2", [ws, id]);
  }

  async nextOrderId(ws: string): Promise<string> {
    const r = await this.pool.query<{ value: number }>(
      "INSERT INTO tickets.counters (workspace_id, name, value) VALUES ($1, 'order', 1) ON CONFLICT (workspace_id, name) DO UPDATE SET value = tickets.counters.value + 1 RETURNING value",
      [ws],
    );
    return `OR-${ORDER_NUMBERS_FROM + (r.rows[0]?.value ?? 0)}`;
  }

  async insertOrder(ws: string, o: NewOrder): Promise<void> {
    await this.pool.query(
      `INSERT INTO tickets.orders (workspace_id, id, email, showing_id, status, fare, member, tickets_total_cents, flex_total_cents, booking_fee_cents, extras_total_cents, total_cents, paid_cents, placed_at)
       VALUES ($1, $2, $3, $4, 'confirmed', $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
      [ws, o.id, o.email, o.showingId, o.fare, o.member, cents(o.ticketsTotal), cents(o.flexTotal), cents(o.bookingFee), cents(o.extrasTotal), cents(o.total), cents(o.paid), o.placedAt],
    );
    await this.insertTickets(ws, o.id, o.showingId, o.tickets);
    for (const e of o.extras) {
      await this.pool.query("INSERT INTO tickets.order_extras (workspace_id, order_id, code, name, quantity, unit_cents, total_cents) VALUES ($1, $2, $3, $4, $5, $6, $7)", [ws, o.id, e.code, e.name, e.quantity, cents(e.unitPrice), cents(e.total)]);
    }
  }

  private async insertTickets(ws: string, orderId: string, showingId: string, tickets: readonly TicketsOrderTicket[]): Promise<void> {
    for (const [line, t] of tickets.entries()) {
      await this.pool.query("INSERT INTO tickets.order_tickets (workspace_id, order_id, showing_id, line, seat, area, tier, ticket_type, price_cents) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)", [ws, orderId, showingId, line, t.seat, t.area, t.tier, t.type, cents(t.price)]);
    }
  }

  /** An exchange made: the order's places and their worth are the new ones, and what was paid for it is added to what it has paid. */
  async moveOrder(ws: string, orderId: string, to: { showingId: string; tickets: readonly TicketsOrderTicket[]; ticketsTotal: number; total: number; paidMore: number }, record: TicketsExchangeRecord): Promise<void> {
    await this.pool.query("UPDATE tickets.order_tickets SET live = false, superseded = true WHERE workspace_id = $1 AND order_id = $2", [ws, orderId]);
    await this.insertTickets(ws, orderId, to.showingId, to.tickets);
    await this.pool.query("UPDATE tickets.orders SET showing_id = $3, tickets_total_cents = $4, total_cents = $5, paid_cents = paid_cents + $6 WHERE workspace_id = $1 AND id = $2", [ws, orderId, to.showingId, cents(to.ticketsTotal), cents(to.total), cents(to.paidMore)]);
    await this.pool.query("INSERT INTO tickets.exchanges (workspace_id, order_id, from_showing_id, to_showing_id, fee_cents, difference_cents, free, made_on) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)", [
      ws, orderId, record.fromShowingId, record.toShowingId, cents(record.fee), cents(record.difference), record.free, record.on,
    ]);
  }

  async addPayment(ws: string, orderId: string, p: OrderPayment): Promise<void> {
    await this.pool.query("INSERT INTO tickets.order_payments (workspace_id, order_id, charge_id, kind, amount_cents) VALUES ($1, $2, $3, $4, $5)", [ws, orderId, p.chargeId, p.kind, cents(p.amount)]);
  }

  /** Refunded: the order's places are free again. False when it was refunded already, which changes nothing. */
  async markRefunded(ws: string, orderId: string, refund: { amount: number; reason: string; on: string }): Promise<boolean> {
    const r = await this.pool.query("UPDATE tickets.orders SET status = 'refunded', refund_cents = $3, refund_reason = $4, refunded_on = $5 WHERE workspace_id = $1 AND id = $2 AND status = 'confirmed'", [ws, orderId, cents(refund.amount), refund.reason, refund.on]);
    if (!r.rowCount) return false;
    await this.pool.query("UPDATE tickets.order_tickets SET live = false WHERE workspace_id = $1 AND order_id = $2", [ws, orderId]);
    return true;
  }

  async order(ws: string, id: string): Promise<OrderRow | null> {
    return (await this.orders(ws, "id = $2", [id]))[0] ?? null;
  }

  /** An account's orders, in the order they were placed. */
  ordersOf(ws: string, email: string): Promise<OrderRow[]> {
    return this.orders(ws, "email = $2", [email]);
  }

  /** The days an account's free exchanges were made on, for counting what its membership month has left. */
  async freeExchangeDays(ws: string, email: string): Promise<string[]> {
    const r = await this.pool.query<{ made_on: string }>("SELECT x.made_on FROM tickets.exchanges x JOIN tickets.orders o ON o.workspace_id = x.workspace_id AND o.id = x.order_id WHERE x.workspace_id = $1 AND o.email = $2 AND x.free", [ws, email]);
    return r.rows.map((x) => x.made_on);
  }

  private async orders(ws: string, where: string, params: unknown[]): Promise<OrderRow[]> {
    const found = await this.pool.query<ORow>(`SELECT * FROM tickets.orders WHERE workspace_id = $1 AND ${where} ORDER BY seq`, [ws, ...params]);
    if (found.rows.length === 0) return [];
    const ids = found.rows.map((o) => o.id);
    const children = async <T extends object>(sql: string) => {
      const r = await this.pool.query<Child<T>>(sql, [ws, ids]);
      const by = new Map<string, T[]>();
      for (const row of r.rows) by.set(row.order_id, [...(by.get(row.order_id) ?? []), row]);
      return by;
    };
    const tickets = await children<{ seat: string | null; area: string | null; tier: string; ticket_type: TicketsOrderTicket["type"]; price_cents: number }>("SELECT order_id, seat, area, tier, ticket_type, price_cents FROM tickets.order_tickets WHERE workspace_id = $1 AND order_id = ANY($2) AND NOT superseded ORDER BY seq");
    const extras = await children<{ code: string; name: string; quantity: number; unit_cents: number; total_cents: number }>("SELECT order_id, code, name, quantity, unit_cents, total_cents FROM tickets.order_extras WHERE workspace_id = $1 AND order_id = ANY($2) ORDER BY code");
    const payments = await children<{ charge_id: string; kind: OrderPayment["kind"]; amount_cents: number }>("SELECT order_id, charge_id, kind, amount_cents FROM tickets.order_payments WHERE workspace_id = $1 AND order_id = ANY($2) ORDER BY seq");
    const exchanges = await children<{ from_showing_id: string; to_showing_id: string; fee_cents: number; difference_cents: number; free: boolean; made_on: string }>("SELECT order_id, from_showing_id, to_showing_id, fee_cents, difference_cents, free, made_on FROM tickets.exchanges WHERE workspace_id = $1 AND order_id = ANY($2) ORDER BY seq");
    return found.rows.map((o) => ({
      id: o.id, email: o.email, showingId: o.showing_id, status: o.status, fare: o.fare, member: o.member,
      tickets: (tickets.get(o.id) ?? []).map((t) => ({ seat: t.seat, area: t.area, tier: t.tier, type: t.ticket_type, price: dollars(t.price_cents) })),
      extras: (extras.get(o.id) ?? []).map((e) => ({ code: e.code, name: e.name, quantity: e.quantity, unitPrice: dollars(e.unit_cents), total: dollars(e.total_cents) })),
      ticketsTotal: dollars(o.tickets_total_cents), flexTotal: dollars(o.flex_total_cents), bookingFee: dollars(o.booking_fee_cents), extrasTotal: dollars(o.extras_total_cents), total: dollars(o.total_cents), paid: dollars(o.paid_cents),
      refund: o.refund_cents === null ? null : { amount: dollars(o.refund_cents), reason: o.refund_reason ?? "", on: o.refunded_on ?? "" },
      placedAt: o.placed_at,
      exchanges: (exchanges.get(o.id) ?? []).map((x) => ({ fromShowingId: x.from_showing_id, toShowingId: x.to_showing_id, fee: dollars(x.fee_cents), difference: dollars(x.difference_cents), free: x.free, on: x.made_on })),
      payments: (payments.get(o.id) ?? []).map((p) => ({ chargeId: p.charge_id, kind: p.kind, amount: dollars(p.amount_cents) })),
    }));
  }
}
