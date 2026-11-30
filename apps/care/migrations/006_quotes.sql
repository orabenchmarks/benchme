-- care: quotes (packages/site-kit/src/quotes). An estimate of a visit's cost is one: booking takes its id. The kit
-- holds this text to its own.
CREATE TABLE IF NOT EXISTS care.quotes (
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
