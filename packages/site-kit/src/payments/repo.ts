import type { CardBrand } from "./card.js";

/** A saved payment method as every read returns it: enough to name the card, never its number. */
export type PaymentMethod = { id: string; brand: CardBrand; last4: string; expMonth: number; expYear: number; label: string };
/** A saved method with the number charging it needs. The one shape that carries a number; no door is handed it. */
export type StoredMethod = PaymentMethod & { number: string };
/** The card a charge was made on: the saved method's id, or null for a card typed in for that one payment. */
export type ChargeMethod = { id: string | null; brand: CardBrand; last4: string; label: string };
export type Refund = { id: string; chargeId: string; amount: number; at: string };
/** Money that moved: who paid, how much, what for, on which card, and what has been given back. Amounts are dollars. */
export type Charge = { id: string; email: string; amount: number; refunded: number; memo: string; method: ChargeMethod; at: string; refunds: Refund[] };

export type NewCharge = { id: string; email: string; cents: number; memo: string; method: ChargeMethod };
export type NewRefund = { id: string; chargeId: string; cents: number };
/** What adding a refund came to when it added none: the charge has less than that left, or there is no such charge. */
export type RefundRefusal = "exceeds" | "unknown";

/**
 * A site's payment rows, per workspace: saved methods, charges and refunds. Amounts go in as whole cents and come out
 * as dollars. Emails are the account's, already trimmed and lower-cased. Rules (what a card does, what may be
 * refunded) are the service's (./payments.ts); the repository keeps what it is told, and makes the one decision that
 * has to be atomic: a refund is added only while the charge has that much left.
 */
export interface PaymentsRepo {
  /** A user's saved methods, in the order they were saved: the first is the one a site lists first. */
  listMethods(ws: string, email: string): Promise<PaymentMethod[]>;
  /** One saved method with its number, for charging it. */
  storedMethod(ws: string, email: string, id: string): Promise<StoredMethod | null>;
  /** Saves a method. Null when the user already has that card saved, or the id is taken: nothing is changed then. */
  addMethod(ws: string, email: string, method: StoredMethod): Promise<PaymentMethod | null>;
  /** Removes a saved method and returns what it was; null when the user has no such method. */
  removeMethod(ws: string, email: string, id: string): Promise<PaymentMethod | null>;
  addCharge(ws: string, charge: NewCharge): Promise<Charge>;
  getCharge(ws: string, id: string): Promise<Charge | null>;
  /** A user's charges, oldest first, each with its refunds. */
  listCharges(ws: string, email: string): Promise<Charge[]>;
  /** Adds a refund if the charge has that much left, in one step: refunds made at once cannot together pass the charge. */
  addRefund(ws: string, refund: NewRefund): Promise<Refund | RefundRefusal>;
}

const publicOf = ({ number: _number, ...method }: StoredMethod): PaymentMethod => method;

/** The same contract in memory, for tests of what charges and refunds. `now` stamps its rows. */
export class MemoryPaymentsRepo implements PaymentsRepo {
  private readonly methods = new Map<string, { email: string; method: StoredMethod }[]>();
  private readonly charges = new Map<string, { charge: Omit<Charge, "amount" | "refunded" | "refunds">; cents: number; refunds: { id: string; cents: number; at: string }[] }[]>();

  constructor(private readonly now: () => Date = () => new Date()) {}

  private methodsOf(ws: string) {
    let list = this.methods.get(ws);
    if (!list) this.methods.set(ws, (list = []));
    return list;
  }

  private chargesOf(ws: string) {
    let list = this.charges.get(ws);
    if (!list) this.charges.set(ws, (list = []));
    return list;
  }

  async listMethods(ws: string, email: string): Promise<PaymentMethod[]> {
    return this.methodsOf(ws).filter((m) => m.email === email).map((m) => publicOf(m.method));
  }

  async storedMethod(ws: string, email: string, id: string): Promise<StoredMethod | null> {
    const held = this.methodsOf(ws).find((m) => m.email === email && m.method.id === id);
    return held ? { ...held.method } : null;
  }

  async addMethod(ws: string, email: string, method: StoredMethod): Promise<PaymentMethod | null> {
    const list = this.methodsOf(ws);
    if (list.some((m) => m.method.id === method.id || (m.email === email && m.method.number === method.number))) return null;
    list.push({ email, method: { ...method } });
    return publicOf(method);
  }

  async removeMethod(ws: string, email: string, id: string): Promise<PaymentMethod | null> {
    const list = this.methodsOf(ws);
    const at = list.findIndex((m) => m.email === email && m.method.id === id);
    if (at < 0) return null;
    const [removed] = list.splice(at, 1);
    return removed ? publicOf(removed.method) : null;
  }

  async addCharge(ws: string, c: NewCharge): Promise<Charge> {
    const row = { charge: { id: c.id, email: c.email, memo: c.memo, method: { ...c.method }, at: this.now().toISOString() }, cents: c.cents, refunds: [] };
    this.chargesOf(ws).push(row);
    return this.shown(row);
  }

  async getCharge(ws: string, id: string): Promise<Charge | null> {
    const row = this.chargesOf(ws).find((r) => r.charge.id === id);
    return row ? this.shown(row) : null;
  }

  async listCharges(ws: string, email: string): Promise<Charge[]> {
    return this.chargesOf(ws).filter((r) => r.charge.email === email).map((r) => this.shown(r));
  }

  async addRefund(ws: string, refund: NewRefund): Promise<Refund | RefundRefusal> {
    const row = this.chargesOf(ws).find((r) => r.charge.id === refund.chargeId);
    if (!row) return "unknown";
    const refunded = row.refunds.reduce((sum, r) => sum + r.cents, 0);
    if (refunded + refund.cents > row.cents) return "exceeds";
    const kept = { id: refund.id, cents: refund.cents, at: this.now().toISOString() };
    row.refunds.push(kept);
    return { id: kept.id, chargeId: refund.chargeId, amount: kept.cents / 100, at: kept.at };
  }

  private shown(row: { charge: Omit<Charge, "amount" | "refunded" | "refunds">; cents: number; refunds: { id: string; cents: number; at: string }[] }): Charge {
    return {
      ...row.charge,
      method: { ...row.charge.method },
      amount: row.cents / 100,
      refunded: row.refunds.reduce((sum, r) => sum + r.cents, 0) / 100,
      refunds: row.refunds.map((r) => ({ id: r.id, chargeId: row.charge.id, amount: r.cents / 100, at: r.at })),
    };
  }
}
