-- tables: what the site keeps of an account beyond its sign-in. The site kit's text (packages/site-kit/src/accounts/profiles.ts).
CREATE TABLE IF NOT EXISTS tables.profiles (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  email        TEXT NOT NULL,
  phone        TEXT,
  birth_date   TEXT,
  address      JSONB,
  household    JSONB,
  PRIMARY KEY (workspace_id, email)
);
