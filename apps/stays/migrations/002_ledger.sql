-- stays: the change ledger: one line for every read of one entity, every quote, every write (made or refused, with its reason code) and every sign-up step, with the door it came through and who was signed in. Kept by the site kit, read by the verifier alone.
CREATE TABLE IF NOT EXISTS stays.ledger (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  seq          BIGINT GENERATED ALWAYS AS IDENTITY,
  at           TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  kind         TEXT NOT NULL CHECK (kind IN ('read', 'write', 'auth')),
  entity_type  TEXT NOT NULL,
  entity_id    TEXT,
  action       TEXT NOT NULL,
  door         TEXT NOT NULL CHECK (door IN ('page', 'rest', 'mcp', 'webmcp')),
  actor        TEXT,
  outcome      TEXT NOT NULL CHECK (outcome IN ('ok', 'refused')),
  code         TEXT,
  PRIMARY KEY (workspace_id, seq)
);
