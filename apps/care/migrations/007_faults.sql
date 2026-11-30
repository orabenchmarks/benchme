-- care: which declared faults have happened in a workspace (packages/site-kit/src/faults). The kit holds this text
-- to its own.
CREATE TABLE IF NOT EXISTS care.faults_taken (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  key          TEXT NOT NULL,
  at           TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (workspace_id, key)
);
