-- air: what the site keeps about an account beyond its sign-in (packages/site-kit/src/accounts).
CREATE TABLE IF NOT EXISTS air.profiles (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  email        TEXT NOT NULL,
  phone        TEXT,
  birth_date   TEXT,
  address      JSONB,
  household    JSONB,
  PRIMARY KEY (workspace_id, email)
);
