-- tickets: which declared faults have happened in a workspace. The kit's table (packages/site-kit/src/faults/faults.ts).
CREATE TABLE IF NOT EXISTS tickets.faults_taken (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  key          TEXT NOT NULL,
  at           TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (workspace_id, key)
);
