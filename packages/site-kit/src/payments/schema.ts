import { checked } from "../ledger/schema.js";

/**
 * The payment tables, for one app schema: saved methods, charges, refunds. Every site that takes money carries this
 * text for its own schema (`apps/<site>/migrations/NNN_payments.sql`), as each carries the ledger's.
 *
 * Money is whole cents. A charge's `refunded_cents` can never pass its amount: the kit's refund is one guarded
 * statement, and the CHECK is the second lock. `at` is `clock_timestamp()`, the one clock every site and the ledger
 * share, so a charge can be put in order with the ledger entry of the write it was part of. A saved method keeps its
 * card's number, which decides what charging it does; no read of the kit returns that column.
 */
export function paymentsTablesSql(schema: string): string {
  const s = checked(schema);
  return `CREATE TABLE IF NOT EXISTS ${s}.payment_methods (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  id           TEXT NOT NULL,
  email        TEXT NOT NULL,
  brand        TEXT NOT NULL CHECK (brand IN ('visa', 'mastercard', 'amex')),
  card_number  TEXT NOT NULL,
  exp_month    INTEGER NOT NULL CHECK (exp_month BETWEEN 1 AND 12),
  exp_year     INTEGER NOT NULL,
  seq          BIGINT GENERATED ALWAYS AS IDENTITY,
  PRIMARY KEY (workspace_id, id),
  UNIQUE (workspace_id, email, card_number)
);

CREATE TABLE IF NOT EXISTS ${s}.charges (
  workspace_id   TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  id             TEXT NOT NULL,
  email          TEXT NOT NULL,
  amount_cents   INTEGER NOT NULL CHECK (amount_cents > 0),
  refunded_cents INTEGER NOT NULL DEFAULT 0,
  memo           TEXT NOT NULL,
  method_id      TEXT,
  brand          TEXT NOT NULL,
  last4          TEXT NOT NULL,
  seq            BIGINT GENERATED ALWAYS AS IDENTITY,
  at             TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (workspace_id, id),
  CONSTRAINT charges_refunded_within CHECK (refunded_cents BETWEEN 0 AND amount_cents)
);
CREATE INDEX IF NOT EXISTS charges_email ON ${s}.charges (workspace_id, email, seq);

CREATE TABLE IF NOT EXISTS ${s}.refunds (
  workspace_id TEXT NOT NULL,
  id           TEXT NOT NULL,
  charge_id    TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  seq          BIGINT GENERATED ALWAYS AS IDENTITY,
  at           TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, charge_id) REFERENCES ${s}.charges (workspace_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS refunds_charge ON ${s}.refunds (workspace_id, charge_id, seq);
`;
}

/** The payment tables' migrations, in order: the file suffix each site names one with, and its text for that site's schema. */
export const PAYMENT_MIGRATIONS: readonly { suffix: string; sql: (schema: string) => string }[] = [{ suffix: "payments", sql: paymentsTablesSql }];

/** Every payment migration for one schema, as one script: what a test that builds the tables itself runs. */
export const paymentsSql = (schema: string): string => PAYMENT_MIGRATIONS.map((m) => m.sql(schema)).join("\n");
