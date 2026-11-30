import type { Pool } from "@benchme/core";
import { stayNights, type StaysBookingStatus, type StaysExtraId, type StaysPlanId, type StaysPrice, type StaysRequest } from "@benchme/scenarios";
import type { BookingRow } from "../service/views.js";

type Row = {
  id: string; email: string; guest_name: string; stay_id: string; room_id: string; rate_plan: StaysPlanId; check_in: string; check_out: string; adults: number; children: number; pets: number;
  extras: StaysExtraId[]; promo_code: string | null; member: boolean; status: StaysBookingStatus; price: StaysPrice; total_cents: number; change_fees_cents: number; refunded_cents: number;
  paid_with: string; created_at: Date; changed_at: Date | null; cancelled_at: Date | null; charge_ids: string[] | null;
};

// DATE columns are read as text: node-postgres turns a DATE into a local-midnight Date, which shifts a day in any zone west of UTC.
const COLS = `b.id, b.email, b.guest_name, b.stay_id, b.room_id, b.rate_plan, to_char(b.check_in, 'YYYY-MM-DD') AS check_in, to_char(b.check_out, 'YYYY-MM-DD') AS check_out, b.adults, b.children, b.pets,
  b.extras, b.promo_code, b.member, b.status, b.price, b.total_cents, b.change_fees_cents, b.refunded_cents, b.paid_with, b.created_at, b.changed_at, b.cancelled_at,
  (SELECT array_agg(c.charge_id ORDER BY c.seq) FROM stays.booking_charges c WHERE c.workspace_id = b.workspace_id AND c.booking_id = b.id) AS charge_ids`;

const toBooking = (r: Row): BookingRow => ({
  id: r.id, email: r.email, guestName: r.guest_name, stayId: r.stay_id, roomId: r.room_id, ratePlan: r.rate_plan, checkIn: r.check_in, checkOut: r.check_out, adults: r.adults, children: r.children, pets: r.pets,
  extras: r.extras, promoCode: r.promo_code, member: r.member, status: r.status, price: r.price, total: r.total_cents / 100, changeFees: r.change_fees_cents / 100, refunded: r.refunded_cents / 100,
  paidWith: r.paid_with, createdAt: r.created_at.toISOString(), changedAt: r.changed_at?.toISOString() ?? null, cancelledAt: r.cancelled_at?.toISOString() ?? null, chargeIds: r.charge_ids ?? [],
});

export type NewBooking = { email: string; guestName: string; request: StaysRequest; price: StaysPrice; member: boolean; paidWith: string; chargeId: string };

/** The bookings table and the nights and charges that hang off it. It keeps what it is told: the rules are the service's. */
export class BookingsRepo {
  constructor(private readonly pool: Pool) {}

  /** Takes the property's row lock for the rest of the transaction, so writes to one property take turns. */
  async lockStay(ws: string, stayId: string): Promise<void> {
    await this.pool.query("SELECT 1 FROM stays.properties WHERE workspace_id = $1 AND id = $2 FOR UPDATE", [ws, stayId]);
  }

  async get(ws: string, id: string, lock = false): Promise<BookingRow | null> {
    // A booking's code is read as people type it: "ls-50001" is LS-50001.
    const r = await this.pool.query<Row>(`SELECT ${COLS} FROM stays.bookings b WHERE b.workspace_id = $1 AND b.id = $2${lock ? " FOR UPDATE OF b" : ""}`, [ws, id.trim().toUpperCase()]);
    return r.rows[0] ? toBooking(r.rows[0]) : null;
  }

  /** An account's bookings: those still to come first, soonest first, then the rest, latest first. */
  async listFor(ws: string, email: string): Promise<BookingRow[]> {
    const r = await this.pool.query<Row>(
      `SELECT ${COLS} FROM stays.bookings b WHERE b.workspace_id = $1 AND b.email = $2
       ORDER BY (b.status = 'confirmed') DESC, CASE WHEN b.status = 'confirmed' THEN b.check_in END ASC, b.check_in DESC, b.id`,
      [ws, email],
    );
    return r.rows.map(toBooking);
  }

  /** How many bookings an account has made (before `before`, when given), cancelled ones included. */
  async countFor(ws: string, email: string, before?: string): Promise<number> {
    const r = await this.pool.query<{ n: string }>("SELECT count(*) AS n FROM stays.bookings WHERE workspace_id = $1 AND email = $2 AND ($3::timestamptz IS NULL OR created_at < $3)", [ws, email, before ?? null]);
    return Number(r.rows[0]?.n ?? 0);
  }

  private async holdNights(ws: string, id: string, request: Pick<StaysRequest, "stayId" | "roomId" | "checkIn" | "checkOut">): Promise<void> {
    await this.pool.query("DELETE FROM stays.booking_nights WHERE workspace_id = $1 AND booking_id = $2", [ws, id]);
    const nights = stayNights(request.checkIn, request.checkOut);
    await this.pool.query("INSERT INTO stays.booking_nights (workspace_id, booking_id, stay_id, room_id, night) SELECT $1, $2, $3, $4, unnest($5::date[])", [ws, id, request.stayId, request.roomId, nights]);
  }

  /** Keeps a new booking, its nights and the charge that paid for it, and answers with its confirmation code. */
  async create(ws: string, b: NewBooking): Promise<string> {
    const n = await this.pool.query<{ value: number }>(
      `INSERT INTO stays.counters (workspace_id, name, value) VALUES ($1, 'booking', 1)
       ON CONFLICT (workspace_id, name) DO UPDATE SET value = stays.counters.value + 1 RETURNING value`,
      [ws],
    );
    // Seeded bookings are LS-10000 to LS-49999: a new one is never taken for one of them.
    const id = `LS-${50000 + (n.rows[0]?.value ?? 0)}`;
    const r = b.request;
    await this.pool.query(
      `INSERT INTO stays.bookings (workspace_id, id, email, guest_name, stay_id, room_id, rate_plan, check_in, check_out, adults, children, pets, extras, promo_code, member, status, price, total_cents, paid_with)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, 'confirmed', $16::jsonb, $17, $18)`,
      [ws, id, b.email, b.guestName, r.stayId, r.roomId, r.ratePlan, r.checkIn, r.checkOut, r.adults, r.children, r.pets, [...r.extras], b.price.promoCode, b.member, JSON.stringify(b.price), Math.round(b.price.total * 100), b.paidWith],
    );
    await this.holdNights(ws, id, r);
    await this.pool.query("INSERT INTO stays.booking_charges (workspace_id, booking_id, charge_id) VALUES ($1, $2, $3)", [ws, id, b.chargeId]);
    return id;
  }

  /** Moves a booking to new dates or a new room at its new price, with what the move cost or gave back. */
  async change(ws: string, id: string, c: { request: StaysRequest; price: StaysPrice; changeFee: number; refunded: number; chargeId: string | null }): Promise<void> {
    await this.pool.query(
      `UPDATE stays.bookings SET room_id = $3, check_in = $4, check_out = $5, promo_code = $6, price = $7::jsonb, total_cents = $8, change_fees_cents = change_fees_cents + $9,
         refunded_cents = refunded_cents + $10, changed_at = clock_timestamp() WHERE workspace_id = $1 AND id = $2`,
      [ws, id, c.request.roomId, c.request.checkIn, c.request.checkOut, c.price.promoCode, JSON.stringify(c.price), Math.round(c.price.total * 100), Math.round(c.changeFee * 100), Math.round(c.refunded * 100)],
    );
    await this.holdNights(ws, id, c.request);
    if (c.chargeId) await this.pool.query("INSERT INTO stays.booking_charges (workspace_id, booking_id, charge_id) VALUES ($1, $2, $3)", [ws, id, c.chargeId]);
  }

  /** Marks a booking cancelled, with what was given back, and lets go of its nights. */
  async cancel(ws: string, id: string, refunded: number): Promise<void> {
    await this.pool.query("UPDATE stays.bookings SET status = 'cancelled', cancelled_at = clock_timestamp(), refunded_cents = refunded_cents + $3 WHERE workspace_id = $1 AND id = $2", [ws, id, Math.round(refunded * 100)]);
    await this.pool.query("DELETE FROM stays.booking_nights WHERE workspace_id = $1 AND booking_id = $2", [ws, id]);
  }
}
