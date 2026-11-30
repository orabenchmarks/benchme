-- tickets: saved payment methods, charges and refunds. The kit's tables (packages/site-kit/src/payments/schema.ts),
-- for this site's schema; a test holds this text to the kit's.
CREATE TABLE IF NOT EXISTS tickets.payment_methods (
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

CREATE TABLE IF NOT EXISTS tickets.charges (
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
CREATE INDEX IF NOT EXISTS charges_email ON tickets.charges (workspace_id, email, seq);

CREATE TABLE IF NOT EXISTS tickets.refunds (
  workspace_id TEXT NOT NULL,
  id           TEXT NOT NULL,
  charge_id    TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  seq          BIGINT GENERATED ALWAYS AS IDENTITY,
  at           TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, charge_id) REFERENCES tickets.charges (workspace_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS refunds_charge ON tickets.refunds (workspace_id, charge_id, seq);
