-- care: what an account is beyond its sign-in: phone, date of birth, address and household
-- (packages/site-kit/src/accounts/profiles.ts). The kit holds this text to its own.
CREATE TABLE IF NOT EXISTS care.profiles (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  email        TEXT NOT NULL,
  phone        TEXT,
  birth_date   TEXT,
  address      JSONB,
  household    JSONB,
  PRIMARY KEY (workspace_id, email)
);
