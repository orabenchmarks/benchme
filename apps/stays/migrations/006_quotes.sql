-- stays: quotes: a price fixed for someone for fifteen minutes, used once (the site kit's quotes).
CREATE TABLE IF NOT EXISTS stays.quotes (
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
