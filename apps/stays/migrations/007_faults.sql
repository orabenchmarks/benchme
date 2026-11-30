-- stays: which declared faults have happened in a workspace: each happens once (the site kit's faults).
CREATE TABLE IF NOT EXISTS stays.faults_taken (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  key          TEXT NOT NULL,
  at           TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (workspace_id, key)
);
