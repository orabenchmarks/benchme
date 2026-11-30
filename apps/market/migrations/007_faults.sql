-- market: which of the workspace's declared faults have happened (the site kit, packages/site-kit/src/faults, holds this
-- text to its own). What the faults are is market.declared_faults, from the scenario's rows.
CREATE TABLE IF NOT EXISTS market.faults_taken (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  key          TEXT NOT NULL,
  at           TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (workspace_id, key)
);
