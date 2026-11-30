import { withTx, type Pool } from "@benchme/core";
import { checked } from "../ledger/schema.js";
import { cardLabel, type CardBrand } from "./card.js";
import type { Charge, NewCharge, NewRefund, PaymentMethod, PaymentsRepo, Refund, RefundRefusal, StoredMethod } from "./repo.js";

type MRow = { id: string; brand: CardBrand; card_number: string; exp_month: number; exp_year: number };
type CRow = { id: string; email: string; amount_cents: number; refunded_cents: number; memo: string; method_id: string | null; brand: CardBrand; last4: string; at: Date };
type RRow = { id: string; charge_id: string; amount_cents: number; at: Date };

const toStored = (r: MRow): StoredMethod => {
  const last4 = r.card_number.slice(-4);
  return { id: r.id, brand: r.brand, last4, expMonth: r.exp_month, expYear: r.exp_year, label: cardLabel(r.brand, last4), number: r.card_number };
};
const toMethod = (r: MRow): PaymentMethod => {
  const { number: _number, ...method } = toStored(r);
  return method;
};
const toRefund = (r: RRow): Refund => ({ id: r.id, chargeId: r.charge_id, amount: r.amount_cents / 100, at: r.at.toISOString() });
const toCharge = (r: CRow, refunds: RRow[]): Charge => ({
  id: r.id,
  email: r.email,
  amount: r.amount_cents / 100,
  refunded: r.refunded_cents / 100,
  memo: r.memo,
  method: { id: r.method_id, brand: r.brand, last4: r.last4, label: cardLabel(r.brand, r.last4) },
  at: r.at.toISOString(),
  refunds: refunds.filter((x) => x.charge_id === r.id).map(toRefund),
});

const METHOD_COLS = "id, brand, card_number, exp_month, exp_year";
const CHARGE_COLS = "id, email, amount_cents, refunded_cents, memo, method_id, brand, last4, at";

/**
 * The payment tables under a site's own schema (./schema.ts). Build it with the pool the site's repositories use
 * (`transactions(pool).pool`), so a charge made inside a site's write is committed with that write, or not at all.
 */
export class PgPaymentsRepo implements PaymentsRepo {
  private readonly s: string;
  constructor(
    private readonly pool: Pool,
    schema: string,
  ) {
    this.s = checked(schema);
  }

  async listMethods(ws: string, email: string): Promise<PaymentMethod[]> {
    const r = await this.pool.query<MRow>(`SELECT ${METHOD_COLS} FROM ${this.s}.payment_methods WHERE workspace_id = $1 AND email = $2 ORDER BY seq`, [ws, email]);
    return r.rows.map(toMethod);
  }

  async storedMethod(ws: string, email: string, id: string): Promise<StoredMethod | null> {
    const r = await this.pool.query<MRow>(`SELECT ${METHOD_COLS} FROM ${this.s}.payment_methods WHERE workspace_id = $1 AND email = $2 AND id = $3`, [ws, email, id]);
    return r.rows[0] ? toStored(r.rows[0]) : null;
  }

  async addMethod(ws: string, email: string, m: StoredMethod): Promise<PaymentMethod | null> {
    const r = await this.pool.query<MRow>(
      `INSERT INTO ${this.s}.payment_methods (workspace_id, id, email, brand, card_number, exp_month, exp_year) VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT DO NOTHING RETURNING ${METHOD_COLS}`,
      [ws, m.id, email, m.brand, m.number, m.expMonth, m.expYear],
    );
    return r.rows[0] ? toMethod(r.rows[0]) : null;
  }

  async removeMethod(ws: string, email: string, id: string): Promise<PaymentMethod | null> {
    const r = await this.pool.query<MRow>(`DELETE FROM ${this.s}.payment_methods WHERE workspace_id = $1 AND email = $2 AND id = $3 RETURNING ${METHOD_COLS}`, [ws, email, id]);
    return r.rows[0] ? toMethod(r.rows[0]) : null;
  }

  async addCharge(ws: string, c: NewCharge): Promise<Charge> {
    const r = await this.pool.query<CRow>(
      `INSERT INTO ${this.s}.charges (workspace_id, id, email, amount_cents, memo, method_id, brand, last4) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING ${CHARGE_COLS}`,
      [ws, c.id, c.email, c.cents, c.memo, c.method.id, c.method.brand, c.method.last4],
    );
    return toCharge(r.rows[0] as CRow, []);
  }

  async getCharge(ws: string, id: string): Promise<Charge | null> {
    const r = await this.pool.query<CRow>(`SELECT ${CHARGE_COLS} FROM ${this.s}.charges WHERE workspace_id = $1 AND id = $2`, [ws, id]);
    return r.rows[0] ? toCharge(r.rows[0], await this.refundsOf(ws, [id])) : null;
  }

  async listCharges(ws: string, email: string): Promise<Charge[]> {
    const r = await this.pool.query<CRow>(`SELECT ${CHARGE_COLS} FROM ${this.s}.charges WHERE workspace_id = $1 AND email = $2 ORDER BY seq`, [ws, email]);
    const refunds = await this.refundsOf(ws, r.rows.map((c) => c.id));
    return r.rows.map((c) => toCharge(c, refunds));
  }

  async addRefund(ws: string, refund: NewRefund): Promise<Refund | RefundRefusal> {
    // The guard and the change are one statement, under the charge's row lock: two refunds made at once cannot both
    // see the same amount left. The refund's own row is kept with it, or neither is (a savepoint inside a site's write).
    return withTx(this.pool, async (c) => {
      const kept = await c.query(
        `UPDATE ${this.s}.charges SET refunded_cents = refunded_cents + $3 WHERE workspace_id = $1 AND id = $2 AND refunded_cents + $3 <= amount_cents`,
        [ws, refund.chargeId, refund.cents],
      );
      if (!kept.rowCount) {
        const there = await c.query(`SELECT 1 FROM ${this.s}.charges WHERE workspace_id = $1 AND id = $2`, [ws, refund.chargeId]);
        return there.rowCount ? "exceeds" : "unknown";
      }
      const r = await c.query<RRow>(
        `INSERT INTO ${this.s}.refunds (workspace_id, id, charge_id, amount_cents) VALUES ($1, $2, $3, $4) RETURNING id, charge_id, amount_cents, at`,
        [ws, refund.id, refund.chargeId, refund.cents],
      );
      return toRefund(r.rows[0] as RRow);
    });
  }

  private async refundsOf(ws: string, chargeIds: readonly string[]): Promise<RRow[]> {
    if (chargeIds.length === 0) return [];
    const r = await this.pool.query<RRow>(`SELECT id, charge_id, amount_cents, at FROM ${this.s}.refunds WHERE workspace_id = $1 AND charge_id = ANY($2) ORDER BY seq`, [ws, chargeIds]);
    return r.rows;
  }
}
