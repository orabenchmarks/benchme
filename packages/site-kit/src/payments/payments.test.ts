import { createPool, migrate, newWorkspaceId, transactions, type Pool } from "@benchme/core";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DomainError } from "../domain-error.js";
import { brandOf, cardLabel, luhnValid, normalizeCardNumber, readCard, type CardInput } from "./card.js";
import { CARD_OUTCOME_RULES, CardOutcomes, TEST_CARD_NUMBERS, byNumber } from "./outcomes.js";
import { CHARGE_ERRORS, PaymentAccounts, Payments, centsOf } from "./payments.js";
import { PgPaymentsRepo } from "./pg-repo.js";
import { MemoryPaymentsRepo, type PaymentsRepo } from "./repo.js";
import { PAYMENT_MIGRATIONS, paymentsSql } from "./schema.js";

const DB = process.env.DATABASE_URL;
const SCHEMA = "sitekit_payments_test";
const TODAY = "2027-03-01";
const GOOD: CardInput = { number: "4242 4242 4242 4242", expMonth: 4, expYear: 2029, cvc: "123" };
const MASTERCARD: CardInput = { number: "5555555555554444", expMonth: 1, expYear: 2030, cvc: "321" };
const AMEX: CardInput = { number: "378282246310005", expMonth: 12, expYear: 2028, cvc: "1234" };
const MAREN = "maren.okafor@inbox.example";
const BRAM = "bram.voss@inbox.example";

/** What a refusal is, read off whatever was thrown. */
const refused = async (run: Promise<unknown>): Promise<{ code: string; status: number } | "not refused"> => {
  try {
    await run;
    return "not refused";
  } catch (err) {
    if (!(err instanceof DomainError)) throw err;
    return { code: err.code, status: err.status };
  }
};

describe("a card as typed", () => {
  it("is read with its spaces and dashes dropped, and its brand off its number", () => {
    expect(readCard(GOOD)).toEqual({ number: "4242424242424242", expMonth: 4, expYear: 2029, cvc: "123", brand: "visa" });
    expect(readCard({ ...GOOD, number: "4242-4242-4242-4242" }).number).toBe("4242424242424242");
    expect(readCard(MASTERCARD).brand).toBe("mastercard");
    expect(readCard(AMEX).brand).toBe("amex");
    expect(normalizeCardNumber(" 4000 0000-0000 0002 ")).toBe("4000000000000002");
    expect([brandOf("4242424242424242"), brandOf("5555555555554444"), brandOf("378282246310005"), brandOf("6011111111111117")]).toEqual(["visa", "mastercard", "amex", null]);
    expect(cardLabel("visa", "4242")).toBe("Visa ending 4242");
  });

  it("passes the Luhn check for each number of the outcome table, and fails it with one digit changed", () => {
    for (const number of Object.values(TEST_CARD_NUMBERS)) expect([number, luhnValid(number)]).toEqual([number, true]);
    expect(luhnValid("4242424242424241")).toBe(false);
    expect(luhnValid("4242")).toBe(false);
    expect(luhnValid("4242 4242 4242 4242")).toBe(false);
  });

  // One field wrong per case, the rest GOOD's: each alone is BAD_CARD.
  it.each([
    ["a number that fails the Luhn check", { number: "4242424242424241" }],
    ["a number that is not digits", { number: "4242-4242-4242-424x" }],
    ["a number too short to be a card's", { number: "4242" }],
    ["a valid number of a brand the site does not take", { number: "6011111111111117" }],
    ["a month that is not one", { expMonth: 13 }],
    ["a year that is not four digits", { expYear: 29 }],
    ["a security code of the wrong length", { cvc: "12" }],
    ["a security code that is not digits", { cvc: "12a" }],
  ] as const)("refuses %s as BAD_CARD", (_what, wrong) => {
    expect(() => readCard(GOOD)).not.toThrow();
    expect(() => readCard({ ...GOOD, ...wrong })).toThrowError(expect.objectContaining({ code: "BAD_CARD", status: 422 }));
  });

  it("holds an Amex card to four digits of security code and the others to three", () => {
    expect(() => readCard({ ...AMEX, cvc: "123" })).toThrowError(expect.objectContaining({ code: "BAD_CARD" }));
    expect(() => readCard({ ...GOOD, cvc: "1234" })).toThrowError(expect.objectContaining({ code: "BAD_CARD" }));
  });
});

describe("what a card does", () => {
  const outcomes = new CardOutcomes();
  const good = { number: "4242424242424242", expMonth: 4, expYear: 2029 };
  const codeOf = (card: { number: string; expMonth: number; expYear: number }, today = TODAY) => outcomes.decide(card, today)?.code ?? "approved";

  it("is decided by its number, as the contract's table says", () => {
    expect(codeOf(good)).toBe("approved");
    expect(codeOf({ ...good, number: "5555555555554444" })).toBe("approved");
    expect(codeOf({ ...good, number: TEST_CARD_NUMBERS.declines })).toBe("CARD_DECLINED");
    expect(codeOf({ ...good, number: TEST_CARD_NUMBERS.insufficient })).toBe("INSUFFICIENT_FUNDS");
    expect(codeOf({ ...good, number: TEST_CARD_NUMBERS.expired })).toBe("CARD_EXPIRED");
  });

  it("is expired by its date before the month of the scenario's today, and good through its own month", () => {
    expect(codeOf({ ...good, expMonth: 2, expYear: 2027 })).toBe("CARD_EXPIRED");
    expect(codeOf({ ...good, expMonth: 3, expYear: 2027 })).toBe("approved");
    expect(codeOf({ ...good, expMonth: 12, expYear: 2026 })).toBe("CARD_EXPIRED");
    // The clock is the one handed in, never the wall's: the same card on another day.
    expect(codeOf({ ...good, expMonth: 3, expYear: 2027 }, "2027-04-01")).toBe("CARD_EXPIRED");
    expect(codeOf({ ...good, expMonth: 2, expYear: 2027 }, "2027-02-28")).toBe("approved");
  });

  it("is a table of rules: one more rule is one more outcome, and no rule is every card approved", () => {
    expect(CARD_OUTCOME_RULES.map((r) => r.name)).toEqual(["expired-by-date", "expired-number", "declined-number", "insufficient-number"]);
    const stricter = new CardOutcomes([...CARD_OUTCOME_RULES, byNumber("lost-card", "5555555555554444", { code: "CARD_DECLINED", message: "reported lost" })]);
    expect(stricter.decide({ ...good, number: "5555555555554444" }, TODAY)).toEqual({ code: "CARD_DECLINED", message: "reported lost" });
    expect(new CardOutcomes([]).decide({ ...good, number: TEST_CARD_NUMBERS.declines }, TODAY)).toBeNull();
  });
});

describe("an amount of money", () => {
  it("is dollars and cents, more than zero", () => {
    expect([centsOf(129.5), centsOf(0.01), centsOf(40), centsOf(19.99)]).toEqual([12950, 1, 4000, 1999]);
    expect([centsOf(0), centsOf(-5), centsOf(10.001), centsOf(Number.NaN), centsOf(Number.POSITIVE_INFINITY)]).toEqual([null, null, null, null, null]);
  });
});

let pool: Pool;
beforeAll(async () => {
  if (!DB) return;
  pool = createPool(DB, 4);
  await migrate(pool, "core", join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..", "apps", "gateway", "migrations"));
  await pool.query(`CREATE SCHEMA IF NOT EXISTS ${SCHEMA}`);
  await pool.query(paymentsSql(SCHEMA));
});
afterAll(async () => {
  await pool?.end();
});

/** A workspace of its own for each test, so no test reads another's rows. */
async function workspace(kind: string): Promise<string> {
  const ws = newWorkspaceId();
  if (kind === "postgres") await pool.query("INSERT INTO core.workspaces (id, scenario, seed, expires_at) VALUES ($1, 'test', 1, now() + interval '1 hour')", [ws]);
  return ws;
}

const REPOS: [string, () => PaymentsRepo][] = [
  ["memory", () => new MemoryPaymentsRepo()],
  ["postgres", () => new PgPaymentsRepo(pool, SCHEMA)],
];

describe.each(REPOS)("payments (%s)", (kind, make) => {
  const skip = kind === "postgres" && !DB;
  let n = 0;
  const site = () => {
    const repo = make();
    const deps = { repo, today: TODAY, newId: (prefix: string) => `${prefix}_${String(++n).padStart(4, "0")}` };
    return { repo, payments: new Payments(deps), account: new PaymentAccounts(deps) };
  };

  it.skipIf(skip)("charges a saved method and a typed card, and keeps a row the verifier can read for each", async () => {
    const { payments, account } = site();
    const ws = await workspace(kind);
    const saved = await account.addMethod(ws, MAREN, GOOD);
    const first = await payments.charge({ ws, email: MAREN, method: { id: saved.id }, amount: 129.5, memo: "stay LS-1" });
    const second = await payments.charge({ ws, email: ` ${MAREN.toUpperCase()} `, method: { card: MASTERCARD }, amount: 40, memo: "dinner" });
    expect(first).toEqual({ id: expect.stringMatching(/^ch_/), amount: 129.5 });
    expect(second.amount).toBe(40);
    const charges = await account.listCharges(ws, MAREN);
    expect(charges.map(({ at: _at, ...c }) => c)).toEqual([
      { id: first.id, email: MAREN, amount: 129.5, refunded: 0, memo: "stay LS-1", method: { id: saved.id, brand: "visa", last4: "4242", label: "Visa ending 4242" }, refunds: [] },
      { id: second.id, email: MAREN, amount: 40, refunded: 0, memo: "dinner", method: { id: null, brand: "mastercard", last4: "4444", label: "Mastercard ending 4444" }, refunds: [] },
    ]);
    expect(Number.isNaN(Date.parse(charges[0]!.at))).toBe(false);
    expect(await payments.getCharge(ws, first.id)).toEqual(charges[0]);
    // A typed card is charged once and not kept.
    expect(await account.listMethods(ws, MAREN)).toEqual([saved]);
  });

  // The same charge every time; only the card differs.
  it.skipIf(skip).each([
    ["CARD_DECLINED", { number: TEST_CARD_NUMBERS.declines }],
    ["INSUFFICIENT_FUNDS", { number: TEST_CARD_NUMBERS.insufficient }],
    ["CARD_EXPIRED", { number: TEST_CARD_NUMBERS.expired }],
    ["CARD_EXPIRED", { expMonth: 2, expYear: 2027 }],
    ["BAD_CARD", { number: "4242424242424241" }],
  ] as const)("refuses a typed card with %s, and keeps no row of it", async (code, wrong) => {
    const { payments, account } = site();
    const ws = await workspace(kind);
    expect(await refused(payments.charge({ ws, email: MAREN, method: { card: { ...GOOD, ...wrong } }, amount: 10, memo: "m" }))).toEqual({ code, status: code === "BAD_CARD" ? 422 : 402 });
    expect(CHARGE_ERRORS).toContain(code);
    expect(await account.listCharges(ws, MAREN)).toEqual([]);
    // The control: the same charge with the good card goes through.
    expect((await payments.charge({ ws, email: MAREN, method: { card: GOOD }, amount: 10, memo: "m" })).amount).toBe(10);
  });

  it.skipIf(skip)("refuses a saved method by what its card does, each time it is charged", async () => {
    const { repo, payments } = site();
    const ws = await workspace(kind);
    // Saved as a persona's cards are seeded: straight into the rows, an expired one included.
    for (const [id, number, expYear] of [["pm_declines", TEST_CARD_NUMBERS.declines, 2029], ["pm_funds", TEST_CARD_NUMBERS.insufficient, 2029], ["pm_old", "5555555555554444", 2026], ["pm_good", "4242424242424242", 2029]] as const) {
      await repo.addMethod(ws, MAREN, { id, brand: brandOf(number)!, last4: number.slice(-4), expMonth: 6, expYear, label: "x", number });
    }
    const charge = (id: string) => refused(payments.charge({ ws, email: MAREN, method: { id }, amount: 25, memo: "m" }));
    expect(await charge("pm_declines")).toEqual({ code: "CARD_DECLINED", status: 402 });
    expect(await charge("pm_declines")).toEqual({ code: "CARD_DECLINED", status: 402 });
    expect(await charge("pm_funds")).toEqual({ code: "INSUFFICIENT_FUNDS", status: 402 });
    expect(await charge("pm_old")).toEqual({ code: "CARD_EXPIRED", status: 402 });
    expect(await charge("pm_good")).toBe("not refused");
  });

  it.skipIf(skip)("knows a saved method only as its owner's: another account's, another workspace's and no method at all are the same refusal", async () => {
    const { payments, account } = site();
    const ws = await workspace(kind);
    const saved = await account.addMethod(ws, MAREN, GOOD);
    const charge = (over: { ws?: string; email?: string; id?: string }) => refused(payments.charge({ ws: over.ws ?? ws, email: over.email ?? MAREN, method: { id: over.id ?? saved.id }, amount: 5, memo: "m" }));
    expect(await charge({})).toBe("not refused");
    expect(await charge({ email: BRAM })).toEqual({ code: "UNKNOWN_PAYMENT_METHOD", status: 404 });
    expect(await charge({ ws: await workspace(kind) })).toEqual({ code: "UNKNOWN_PAYMENT_METHOD", status: 404 });
    expect(await charge({ id: "pm_nope" })).toEqual({ code: "UNKNOWN_PAYMENT_METHOD", status: 404 });
  });

  it.skipIf(skip).each([0, -1, 10.001, Number.NaN])("refuses to charge %d: not an amount of money", async (amount) => {
    const { payments } = site();
    const ws = await workspace(kind);
    expect(await refused(payments.charge({ ws, email: MAREN, method: { card: GOOD }, amount, memo: "m" }))).toEqual({ code: "BAD_AMOUNT", status: 422 });
  });

  it.skipIf(skip)("refunds part of a charge and then the rest, and shows both on the charge", async () => {
    const { payments, account } = site();
    const ws = await workspace(kind);
    const charge = await payments.charge({ ws, email: MAREN, method: { card: GOOD }, amount: 100, memo: "m" });
    const part = await payments.refund({ ws, chargeId: charge.id, amount: 30.25 });
    const rest = await payments.refund({ ws, chargeId: charge.id, amount: 69.75 });
    expect(part).toEqual({ id: expect.stringMatching(/^rf_/), chargeId: charge.id, amount: 30.25 });
    const [shown] = await account.listCharges(ws, MAREN);
    expect([shown!.amount, shown!.refunded]).toEqual([100, 100]);
    expect(shown!.refunds.map(({ at: _at, ...r }) => r)).toEqual([
      { id: part.id, chargeId: charge.id, amount: 30.25 },
      { id: rest.id, chargeId: charge.id, amount: 69.75 },
    ]);
  });

  it.skipIf(skip)("never refunds more than was charged: not at once, not in parts, not by a cent", async () => {
    const { payments, account } = site();
    const ws = await workspace(kind);
    const charge = await payments.charge({ ws, email: MAREN, method: { card: GOOD }, amount: 100, memo: "m" });
    const refund = (amount: number) => refused(payments.refund({ ws, chargeId: charge.id, amount }));
    expect(await refund(100.01)).toEqual({ code: "REFUND_EXCEEDS_CHARGE", status: 422 });
    expect(await refund(60)).toBe("not refused");
    expect(await refund(40.01)).toEqual({ code: "REFUND_EXCEEDS_CHARGE", status: 422 });
    expect(await refund(40)).toBe("not refused");
    expect(await refund(0.01)).toEqual({ code: "REFUND_EXCEEDS_CHARGE", status: 422 });
    const [shown] = await account.listCharges(ws, MAREN);
    expect([shown!.refunded, shown!.refunds.map((r) => r.amount)]).toEqual([100, [60, 40]]);
    // What the rows hold is what the refusals said: the refunds add up to the charge and no more.
    expect(shown!.refunds.reduce((sum, r) => sum + r.amount, 0)).toBeLessThanOrEqual(shown!.amount);
  });

  it.skipIf(skip)("lets refunds made at once through only while the charge has that much left", async () => {
    const { payments, account } = site();
    const ws = await workspace(kind);
    const charge = await payments.charge({ ws, email: MAREN, method: { card: GOOD }, amount: 100, memo: "m" });
    const results = await Promise.all(Array.from({ length: 5 }, () => refused(payments.refund({ ws, chargeId: charge.id, amount: 30 }))));
    expect(results.filter((r) => r === "not refused")).toHaveLength(3);
    expect(results.filter((r) => r !== "not refused")).toEqual([{ code: "REFUND_EXCEEDS_CHARGE", status: 422 }, { code: "REFUND_EXCEEDS_CHARGE", status: 422 }]);
    expect((await account.listCharges(ws, MAREN))[0]!.refunded).toBe(90);
  });

  it.skipIf(skip)("refuses a refund of no charge, of another workspace's charge, and of no money", async () => {
    const { payments } = site();
    const ws = await workspace(kind);
    const charge = await payments.charge({ ws, email: MAREN, method: { card: GOOD }, amount: 10, memo: "m" });
    expect(await refused(payments.refund({ ws, chargeId: "ch_nope", amount: 1 }))).toEqual({ code: "UNKNOWN_CHARGE", status: 404 });
    expect(await refused(payments.refund({ ws: await workspace(kind), chargeId: charge.id, amount: 1 }))).toEqual({ code: "UNKNOWN_CHARGE", status: 404 });
    expect(await refused(payments.refund({ ws, chargeId: charge.id, amount: 0 }))).toEqual({ code: "BAD_AMOUNT", status: 422 });
  });

  it.skipIf(skip)("saves cards in the order they were added, the first one first, and each once", async () => {
    const { account } = site();
    const ws = await workspace(kind);
    const visa = await account.addMethod(ws, MAREN, GOOD);
    const amex = await account.addMethod(ws, MAREN, AMEX);
    expect(visa).toEqual({ id: expect.stringMatching(/^pm_/), brand: "visa", last4: "4242", expMonth: 4, expYear: 2029, label: "Visa ending 4242" });
    expect(await account.listMethods(ws, MAREN)).toEqual([visa, amex]);
    expect(await account.getMethod(ws, MAREN, amex.id)).toEqual(amex);
    expect(await refused(account.addMethod(ws, MAREN, { ...GOOD, number: "4242424242424242", expYear: 2031 }))).toEqual({ code: "PAYMENT_METHOD_EXISTS", status: 409 });
    // Another account may save the same card: a card is saved once per account.
    expect((await account.addMethod(ws, BRAM, GOOD)).last4).toBe("4242");
    expect(await account.listMethods(ws, MAREN)).toEqual([visa, amex]);
  });

  it.skipIf(skip)("does not save a card that is out of date or is no card, and does save one that will be declined", async () => {
    const { account } = site();
    const ws = await workspace(kind);
    expect(await refused(account.addMethod(ws, MAREN, { ...GOOD, expMonth: 2, expYear: 2027 }))).toEqual({ code: "CARD_EXPIRED", status: 422 });
    expect(await refused(account.addMethod(ws, MAREN, { ...GOOD, number: "1234" }))).toEqual({ code: "BAD_CARD", status: 422 });
    expect(await account.listMethods(ws, MAREN)).toEqual([]);
    expect((await account.addMethod(ws, MAREN, { ...GOOD, number: TEST_CARD_NUMBERS.declines })).label).toBe("Visa ending 0002");
  });

  it.skipIf(skip)("removes a saved card of the account's own, and no one else's", async () => {
    const { account } = site();
    const ws = await workspace(kind);
    const visa = await account.addMethod(ws, MAREN, GOOD);
    const amex = await account.addMethod(ws, MAREN, AMEX);
    expect(await refused(account.removeMethod(ws, BRAM, visa.id))).toEqual({ code: "UNKNOWN_PAYMENT_METHOD", status: 404 });
    expect(await account.removeMethod(ws, MAREN, visa.id)).toEqual(visa);
    expect(await account.listMethods(ws, MAREN)).toEqual([amex]);
    expect(await refused(account.removeMethod(ws, MAREN, visa.id))).toEqual({ code: "UNKNOWN_PAYMENT_METHOD", status: 404 });
    expect(await account.getMethod(ws, MAREN, visa.id)).toBeNull();
  });

  it.skipIf(skip)("shows an account its own charges and nobody else's", async () => {
    const { payments, account } = site();
    const ws = await workspace(kind);
    const mine = await payments.charge({ ws, email: MAREN, method: { card: GOOD }, amount: 10, memo: "mine" });
    const theirs = await payments.charge({ ws, email: BRAM, method: { card: GOOD }, amount: 20, memo: "theirs" });
    expect((await account.listCharges(ws, MAREN)).map((c) => c.id)).toEqual([mine.id]);
    expect((await account.getCharge(ws, MAREN, mine.id))?.memo).toBe("mine");
    expect(await account.getCharge(ws, MAREN, theirs.id)).toBeNull();
    expect(await account.listCharges(await workspace(kind), MAREN)).toEqual([]);
  });

  it.skipIf(skip)("never hands a card's number back: not in a saved method, a list, a charge or a refusal", async () => {
    const { payments, account } = site();
    const ws = await workspace(kind);
    const saved = await account.addMethod(ws, MAREN, MASTERCARD);
    const charge = await payments.charge({ ws, email: MAREN, method: { id: saved.id }, amount: 12, memo: "m" });
    await payments.charge({ ws, email: MAREN, method: { card: AMEX }, amount: 12, memo: "m" });
    let refusal = "";
    try {
      await account.addMethod(ws, MAREN, MASTERCARD);
    } catch (err) {
      refusal = (err as Error).message;
    }
    const seen = JSON.stringify([saved, await account.listMethods(ws, MAREN), await account.getMethod(ws, MAREN, saved.id), await account.listCharges(ws, MAREN), await payments.getCharge(ws, charge.id), await account.removeMethod(ws, MAREN, saved.id), refusal]);
    for (const number of ["5555555555554444", "378282246310005"]) expect(seen).not.toContain(number);
    expect(seen).toContain("4444");
    expect(refusal).toContain("Mastercard ending 4444");
  });

  it("refuses to change a method on nobody's account: the site left the ledgered rules out", async () => {
    const { account } = site();
    await expect(account.addMethod("ws_0123456789ab", "", GOOD)).rejects.toThrow(/doors\.ledgered/);
    await expect(account.removeMethod("ws_0123456789ab", " ", "pm_1")).rejects.toThrow(/doors\.ledgered/);
  });
});

describe.skipIf(!DB)("payments in a site's transaction (real Postgres)", () => {
  it("keeps a charge with the write it was part of, and keeps neither when the write is refused", async () => {
    const db = transactions(pool);
    const repo = new PgPaymentsRepo(db.pool, SCHEMA);
    const payments = new Payments({ repo, today: TODAY });
    const ws = await workspace("postgres");
    const kept = await db.run(() => payments.charge({ ws, email: MAREN, method: { card: GOOD }, amount: 50, memo: "kept" }));
    await expect(
      db.run(async () => {
        await payments.charge({ ws, email: MAREN, method: { card: GOOD }, amount: 75, memo: "rolled back" });
        throw new DomainError("SOLD_OUT", "the room went as it was booked", 409);
      }),
    ).rejects.toThrow(/went as it was booked/);
    expect((await repo.listCharges(ws, MAREN)).map((c) => [c.id, c.memo])).toEqual([[kept.id, "kept"]]);
    // A refund rolled back with its write gives nothing back.
    await expect(
      db.run(async () => {
        await payments.refund({ ws, chargeId: kept.id, amount: 20 });
        throw new Error("lost the connection");
      }),
    ).rejects.toThrow(/lost the connection/);
    expect((await repo.getCharge(ws, kept.id))?.refunded).toBe(0);
  });

  it("goes with its workspace, and its tables are the kit's one migration", async () => {
    const repo = new PgPaymentsRepo(pool, SCHEMA);
    const account = new PaymentAccounts({ repo, today: TODAY });
    const payments = new Payments({ repo, today: TODAY });
    const ws = await workspace("postgres");
    await account.addMethod(ws, MAREN, GOOD);
    const charge = await payments.charge({ ws, email: MAREN, method: { card: GOOD }, amount: 10, memo: "m" });
    await payments.refund({ ws, chargeId: charge.id, amount: 5 });
    await pool.query("DELETE FROM core.workspaces WHERE id = $1", [ws]);
    for (const table of ["payment_methods", "charges", "refunds"]) expect([table, (await pool.query(`SELECT 1 FROM ${SCHEMA}.${table} WHERE workspace_id = $1`, [ws])).rowCount]).toEqual([table, 0]);
    expect(PAYMENT_MIGRATIONS.map((m) => m.suffix)).toEqual(["payments"]);
    expect(() => new PgPaymentsRepo(pool, "not a schema")).toThrow(/invalid schema name/);
  });

  it("is held by the table itself too: a refund past the charge cannot be written even around the kit", async () => {
    const repo = new PgPaymentsRepo(pool, SCHEMA);
    const ws = await workspace("postgres");
    const charge = await new Payments({ repo, today: TODAY }).charge({ ws, email: MAREN, method: { card: GOOD }, amount: 10, memo: "m" });
    await expect(pool.query(`UPDATE ${SCHEMA}.charges SET refunded_cents = 1001 WHERE workspace_id = $1 AND id = $2`, [ws, charge.id])).rejects.toThrow(/charges_refunded_within/);
  });
});
