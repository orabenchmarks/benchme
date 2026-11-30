-- market: what the store keeps about an account beyond its sign-in: phone, date of birth, address (the site kit,
-- packages/site-kit/src/accounts, holds this text to its own).
CREATE TABLE IF NOT EXISTS market.profiles (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  email        TEXT NOT NULL,
  phone        TEXT,
  birth_date   TEXT,
  address      JSONB,
  household    JSONB,
  PRIMARY KEY (workspace_id, email)
);
