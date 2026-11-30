-- tables: the declared faults that have happened. The site kit's text (packages/site-kit/src/faults).
CREATE TABLE IF NOT EXISTS tables.faults_taken (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  key          TEXT NOT NULL,
  at           TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (workspace_id, key)
);
