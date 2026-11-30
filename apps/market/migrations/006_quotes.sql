-- market: prices the store has fixed for someone, each good for fifteen minutes and for one commit (the site kit,
-- packages/site-kit/src/quotes, holds this text to its own): an order's total, and what a change to an order costs.
CREATE TABLE IF NOT EXISTS market.quotes (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  id           TEXT NOT NULL,
  kind         TEXT NOT NULL,
  email        TEXT NOT NULL,
  payload      JSONB NOT NULL,
  total_cents  INTEGER NOT NULL CHECK (total_cents >= 0),
  expires_at   TIMESTAMPTZ NOT NULL,
  used_at      TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (workspace_id, id)
);
