import { randomBytes } from "node:crypto";
import { DomainError } from "../domain-error.js";
import { cardLabel, last4Of, readCard, type CardBrand, type CardInput } from "./card.js";
import { CardOutcomes, expiredByDate, type CardFacts } from "./outcomes.js";
import type { Charge, ChargeMethod, PaymentMethod, PaymentsRepo, StoredMethod } from "./repo.js";

/** The reason codes a charge can be refused with. A commit tool that takes a payment lists these among its `errors`. */
export const CHARGE_ERRORS = ["CARD_DECLINED", "CARD_EXPIRED", "INSUFFICIENT_FUNDS", "UNKNOWN_PAYMENT_METHOD", "BAD_CARD"] as const;
export const REFUND_ERRORS = ["UNKNOWN_CHARGE", "REFUND_EXCEEDS_CHARGE"] as const;

/** What to pay with: a saved method of the payer's, or a card typed in for this one payment (it is not saved). */
export type ChargeWith = { id: string } | { card: CardInput };
export type ChargeInput = { ws: string; email: string; method: ChargeWith; amount: number; memo: string };
export type ChargeReceipt = { id: string; amount: number };
export type RefundInput = { ws: string; chargeId: string; amount: number };
export type RefundReceipt = { id: string; chargeId: string; amount: number };

export type IdPrefix = "pm" | "ch" | "rf";
export type PaymentsDeps = {
  repo: PaymentsRepo;
  /** The scenario's today ("YYYY-MM-DD"): what a card's expiry is read against. Never the wall clock. */
  today: string;
  /** What charging a card does; default the test-card table (./outcomes.ts). */
  outcomes?: CardOutcomes;
  /** Ids for new rows; default random. */
  newId?: (prefix: IdPrefix) => string;
};

export const normalizeEmail = (email: string): string => email.trim().toLowerCase();
export const randomId = (prefix: IdPrefix): string => `${prefix}_${randomBytes(8).toString("hex")}`;

/** Dollars as whole cents, or null when it is not an amount of money: not a number, not positive, or finer than a cent. */
export function centsOf(amount: number): number | null {
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) return null;
  const cents = Math.round(amount * 100);
  return Math.abs(amount * 100 - cents) < 1e-6 ? cents : null;
}

const amountOf = (amount: number): number => {
  const cents = centsOf(amount);
  if (cents === null) throw new DomainError("BAD_AMOUNT", "an amount is dollars and cents, more than zero", 422);
  return cents;
};

/**
 * Money, for a site's own rules: `charge` inside the write that sells something, `refund` inside the one that takes
 * it back. Neither is a door of its own, and neither is ledgered here: the site's write is what the ledger records,
 * and a refused charge refuses that write (its reason code is the charge's). Built on the pool the site's repositories
 * use (`transactions(pool).pool`), a charge is committed with the booking it paid for, or not at all.
 *
 * What a card does is decided by its number and its expiry (`CardOutcomes`), never by who pays or how much.
 */
export class Payments {
  private readonly outcomes: CardOutcomes;
  private readonly newId: (prefix: IdPrefix) => string;
  constructor(private readonly d: PaymentsDeps) {
    this.outcomes = d.outcomes ?? new CardOutcomes();
    this.newId = d.newId ?? randomId;
  }

  /** Charges `amount` dollars to a saved method or a typed card, or refuses with one of CHARGE_ERRORS. A refused charge keeps no row. */
  async charge(input: ChargeInput): Promise<ChargeReceipt> {
    const cents = amountOf(input.amount);
    const email = normalizeEmail(input.email);
    const card = await this.cardFor(input.ws, email, input.method);
    const refusal = this.outcomes.decide(card.facts, this.d.today);
    if (refusal) throw new DomainError(refusal.code, refusal.message, 402);
    const charge = await this.d.repo.addCharge(input.ws, { id: this.newId("ch"), email, cents, memo: input.memo, method: card.method });
    return { id: charge.id, amount: charge.amount };
  }

  /** Gives back `amount` dollars of a charge: all of it or part, and in total never more than was charged. */
  async refund(input: RefundInput): Promise<RefundReceipt> {
    const cents = amountOf(input.amount);
    const kept = await this.d.repo.addRefund(input.ws, { id: this.newId("rf"), chargeId: input.chargeId, cents });
    if (kept === "unknown") throw new DomainError("UNKNOWN_CHARGE", `no charge ${input.chargeId}`, 404);
    if (kept === "exceeds") throw new DomainError("REFUND_EXCEEDS_CHARGE", "a refund cannot be more than what is left of the charge", 422);
    return { id: kept.id, chargeId: kept.chargeId, amount: kept.amount };
  }

  /** One charge with its refunds, for a site's own rules (what is left to refund on a booking). */
  getCharge(ws: string, id: string): Promise<Charge | null> {
    return this.d.repo.getCharge(ws, id);
  }

  private async cardFor(ws: string, email: string, method: ChargeWith): Promise<{ facts: CardFacts; method: ChargeMethod }> {
    if ("id" in method) {
      const saved = await this.d.repo.storedMethod(ws, email, method.id);
      // Another person's method is no method of theirs: the answer is the same as for one that does not exist.
      if (!saved) throw new DomainError("UNKNOWN_PAYMENT_METHOD", `no saved payment method ${method.id}`, 404);
      return { facts: saved, method: { id: saved.id, brand: saved.brand, last4: saved.last4, label: saved.label } };
    }
    const card = readCard(method.card);
    const last4 = last4Of(card.number);
    return { facts: card, method: { id: null, brand: card.brand, last4, label: cardLabel(card.brand, last4) } };
  }
}

/** A saved method's row, from a card that has been read (`readCard`) and the id it is saved under. */
export function storedMethodOf(id: string, card: { number: string; expMonth: number; expYear: number; brand: CardBrand }): StoredMethod {
  const last4 = last4Of(card.number);
  return { id, brand: card.brand, last4, expMonth: card.expMonth, expYear: card.expYear, label: cardLabel(card.brand, last4), number: card.number };
}

/**
 * What a signed-in person sees and does with their payments on a site: their saved methods and their charges. Every
 * method takes the workspace and then the account's email, which a door takes from the session and from nowhere
 * else. Ledgered by the site (`PAYMENTS_LEDGER`), so adding or removing a method asks for a sign-in and is recorded
 * through every door.
 */
export interface PaymentAccount {
  listMethods(ws: string, email: string): Promise<PaymentMethod[]>;
  getMethod(ws: string, email: string, id: string): Promise<PaymentMethod | null>;
  addMethod(ws: string, email: string, card: CardInput): Promise<PaymentMethod>;
  removeMethod(ws: string, email: string, id: string): Promise<PaymentMethod>;
  listCharges(ws: string, email: string): Promise<Charge[]>;
  getCharge(ws: string, email: string, id: string): Promise<Charge | null>;
}

/**
 * The account a change is made to. Nobody's is a bug in the site, not a refusal: the ledgered rules refuse a write by
 * nobody before it gets here (`doors.ledgered(…, PAYMENTS_LEDGER)`), so an empty email means they were left out.
 */
function accountOf(email: string): string {
  const owner = normalizeEmail(email);
  if (!owner) throw new Error("a payment method is changed on an account: wrap PaymentAccounts with doors.ledgered(…, PAYMENTS_LEDGER), which refuses a write by nobody");
  return owner;
}

export const PAYMENT_METHOD_ERRORS = ["BAD_CARD", "CARD_EXPIRED", "PAYMENT_METHOD_EXISTS", "UNKNOWN_PAYMENT_METHOD"] as const;

export class PaymentAccounts implements PaymentAccount {
  private readonly newId: (prefix: IdPrefix) => string;
  constructor(private readonly d: Pick<PaymentsDeps, "repo" | "today" | "newId">) {
    this.newId = d.newId ?? randomId;
  }

  listMethods(ws: string, email: string): Promise<PaymentMethod[]> {
    return this.d.repo.listMethods(ws, normalizeEmail(email));
  }

  async getMethod(ws: string, email: string, id: string): Promise<PaymentMethod | null> {
    return (await this.listMethods(ws, email)).find((m) => m.id === id) ?? null;
  }

  /**
   * Saves a card. A card that is out of date is not saved (CARD_EXPIRED); a card that will be declined when charged
   * is, since a site learns that only by charging it. The same card twice is refused (PAYMENT_METHOD_EXISTS).
   */
  async addMethod(ws: string, email: string, input: CardInput): Promise<PaymentMethod> {
    const owner = accountOf(email);
    const card = readCard(input);
    const outdated = expiredByDate.refusal(card, this.d.today);
    if (outdated) throw new DomainError(outdated.code, outdated.message, 422);
    const saved = await this.d.repo.addMethod(ws, owner, storedMethodOf(this.newId("pm"), card));
    if (!saved) throw new DomainError("PAYMENT_METHOD_EXISTS", `that card is already saved (${cardLabel(card.brand, last4Of(card.number))})`, 409);
    return saved;
  }

  async removeMethod(ws: string, email: string, id: string): Promise<PaymentMethod> {
    const removed = await this.d.repo.removeMethod(ws, accountOf(email), id);
    if (!removed) throw new DomainError("UNKNOWN_PAYMENT_METHOD", `no saved payment method ${id}`, 404);
    return removed;
  }

  listCharges(ws: string, email: string): Promise<Charge[]> {
    return this.d.repo.listCharges(ws, normalizeEmail(email));
  }

  /** One of the account's own charges; another account's reads as one that does not exist. */
  async getCharge(ws: string, email: string, id: string): Promise<Charge | null> {
    const charge = await this.d.repo.getCharge(ws, id);
    return charge && charge.email === normalizeEmail(email) ? charge : null;
  }
}
