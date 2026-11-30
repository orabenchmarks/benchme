-- air: Tallowmere Air, the airline of cuj-v2. The schedule, the fares and the policies are a function of the
-- workspace's scenario and seed (packages/scenarios/src/sites2/air), so they are not copied here: `worlds` keeps
-- which scenario and seed a workspace was seeded with, and the site reads the rest from the generator. What changes
-- while a workspace is used is here: trips, travel credit, and the membership a trip is priced with. Every tenant
-- table is scoped by workspace_id and cascades from core.workspaces.
CREATE SCHEMA IF NOT EXISTS air;

CREATE TABLE IF NOT EXISTS air.users (
  workspace_id   TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  email          TEXT NOT NULL,
  password_hash  TEXT NOT NULL,
  display_name   TEXT NOT NULL,
  verified_at    TIMESTAMPTZ,
  api_token      TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, email)
);
CREATE UNIQUE INDEX IF NOT EXISTS air_users_api_token ON air.users (workspace_id, api_token) WHERE api_token IS NOT NULL;

CREATE TABLE IF NOT EXISTS air.verification_codes (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  email        TEXT NOT NULL,
  code         TEXT NOT NULL,
  expires_at   TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (workspace_id, email)
);

CREATE TABLE IF NOT EXISTS air.sessions (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  token        TEXT NOT NULL,
  email        TEXT NOT NULL,
  expires_at   TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (workspace_id, token)
);

-- Which scenario and seed a workspace was seeded with: the schedule, fares, policies and declared faults are
-- generated from these on demand.
CREATE TABLE IF NOT EXISTS air.worlds (
  workspace_id TEXT PRIMARY KEY REFERENCES core.workspaces(id) ON DELETE CASCADE,
  scenario     TEXT NOT NULL,
  seed         INTEGER NOT NULL
);

-- A booking. `doc` is the trip as the rules keep it (its directions, passengers, seats, bags, extras, price lines,
-- payments and history); the columns beside it are what a list filters by.
CREATE TABLE IF NOT EXISTS air.trips (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  id           TEXT NOT NULL,
  email        TEXT NOT NULL,
  status       TEXT NOT NULL CHECK (status IN ('confirmed', 'cancelled')),
  doc          JSONB NOT NULL,
  seq          BIGINT GENERATED ALWAYS AS IDENTITY,
  PRIMARY KEY (workspace_id, id)
);
CREATE INDEX IF NOT EXISTS air_trips_email ON air.trips (workspace_id, email, seq);
CREATE INDEX IF NOT EXISTS air_trips_status ON air.trips (workspace_id, status);

-- Tallowmere Tailwind: an account's member number and tier.
CREATE TABLE IF NOT EXISTS air.members (
  workspace_id  TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  email         TEXT NOT NULL,
  member_number TEXT NOT NULL,
  tier          TEXT NOT NULL CHECK (tier IN ('breeze', 'gale')),
  since         INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, email)
);

-- Travel credit: what a cancellation or a cheaper change left an account, and what is still unspent of it.
CREATE TABLE IF NOT EXISTS air.travel_credits (
  workspace_id    TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  id              TEXT NOT NULL,
  email           TEXT NOT NULL,
  amount_cents    INTEGER NOT NULL CHECK (amount_cents > 0),
  remaining_cents INTEGER NOT NULL,
  reason          TEXT NOT NULL,
  trip_id         TEXT,
  issued_at       TEXT NOT NULL,
  seq             BIGINT GENERATED ALWAYS AS IDENTITY,
  PRIMARY KEY (workspace_id, id),
  CONSTRAINT travel_credits_remaining_within CHECK (remaining_cents BETWEEN 0 AND amount_cents)
);
CREATE INDEX IF NOT EXISTS air_travel_credits_email ON air.travel_credits (workspace_id, email, seq);

CREATE TABLE IF NOT EXISTS air.counters (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  value        INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, name)
);
