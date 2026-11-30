-- tables: Thistlecombe Tables, a restaurant-reservation marketplace (cuj-v2). Restaurants and their menus, the
-- tables other guests hold, holds, reservations, the waitlist and private dining requests. Every tenant table is
-- scoped by workspace_id and cascades from core.workspaces. A row the rules read whole (a restaurant, a reservation)
-- is kept as the scenario's own shape in `doc`, beside the columns the site filters and orders by; a date is the
-- text it was given ("YYYY-MM-DD"), so no time zone can move it a day.
CREATE SCHEMA IF NOT EXISTS tables;

CREATE TABLE IF NOT EXISTS tables.users (
  workspace_id   TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  email          TEXT NOT NULL,
  password_hash  TEXT NOT NULL,
  display_name   TEXT NOT NULL,
  verified_at    TIMESTAMPTZ,
  api_token      TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, email)
);
CREATE UNIQUE INDEX IF NOT EXISTS tb_users_api_token ON tables.users (workspace_id, api_token) WHERE api_token IS NOT NULL;

CREATE TABLE IF NOT EXISTS tables.verification_codes (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  email        TEXT NOT NULL,
  code         TEXT NOT NULL,
  expires_at   TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (workspace_id, email)
);

CREATE TABLE IF NOT EXISTS tables.sessions (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  token        TEXT NOT NULL,
  email        TEXT NOT NULL,
  expires_at   TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (workspace_id, token)
);

CREATE TABLE IF NOT EXISTS tables.restaurants (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  id           TEXT NOT NULL,
  name         TEXT NOT NULL,
  city         TEXT NOT NULL,
  seq          INTEGER NOT NULL,
  doc          JSONB NOT NULL,
  PRIMARY KEY (workspace_id, id)
);

CREATE TABLE IF NOT EXISTS tables.menu_items (
  workspace_id  TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  id            TEXT NOT NULL,
  restaurant_id TEXT NOT NULL,
  seq           INTEGER NOT NULL,
  doc           JSONB NOT NULL,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, restaurant_id) REFERENCES tables.restaurants (workspace_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS tb_menu_restaurant ON tables.menu_items (workspace_id, restaurant_id, seq);

-- Tables other guests hold: `table_count` tables of `seats` in an area, from one time until another, on a date.
CREATE TABLE IF NOT EXISTS tables.blocks (
  workspace_id  TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  seq           BIGINT GENERATED ALWAYS AS IDENTITY,
  restaurant_id TEXT NOT NULL,
  res_date      TEXT NOT NULL,
  area          TEXT NOT NULL,
  seats         INTEGER NOT NULL,
  table_count   INTEGER NOT NULL CHECK (table_count > 0),
  from_time     TEXT NOT NULL,
  to_time       TEXT NOT NULL,
  PRIMARY KEY (workspace_id, seq)
);
CREATE INDEX IF NOT EXISTS tb_blocks_day ON tables.blocks (workspace_id, res_date, restaurant_id);

CREATE TABLE IF NOT EXISTS tables.reservations (
  workspace_id  TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  id            TEXT NOT NULL,
  restaurant_id TEXT NOT NULL,
  email         TEXT NOT NULL,
  res_date      TEXT NOT NULL,
  res_time      TEXT NOT NULL,
  status        TEXT NOT NULL CHECK (status IN ('confirmed', 'cancelled', 'completed', 'no-show')),
  doc           JSONB NOT NULL,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, restaurant_id) REFERENCES tables.restaurants (workspace_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS tb_reservations_owner ON tables.reservations (workspace_id, email, res_date, res_time);
CREATE INDEX IF NOT EXISTS tb_reservations_day ON tables.reservations (workspace_id, res_date, restaurant_id);

-- A table held while someone decides. Its terms (what was offered, what is due) are the quote of the same id; this
-- row is what keeps the table from anyone else until the hold lapses, is booked or is let go.
CREATE TABLE IF NOT EXISTS tables.holds (
  workspace_id    TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  id              TEXT NOT NULL,
  email           TEXT NOT NULL,
  restaurant_id   TEXT NOT NULL,
  res_date        TEXT NOT NULL,
  res_time        TEXT NOT NULL,
  area            TEXT NOT NULL,
  table_seats     INTEGER[] NOT NULL,
  minutes         INTEGER NOT NULL,
  for_reservation TEXT,
  expires_at      TIMESTAMPTZ NOT NULL,
  released_at     TIMESTAMPTZ,
  PRIMARY KEY (workspace_id, id)
);
CREATE INDEX IF NOT EXISTS tb_holds_day ON tables.holds (workspace_id, res_date, restaurant_id);

-- The line for a full slot. `email` is null for another guest, who is only someone ahead; `seq` is the order joined in.
CREATE TABLE IF NOT EXISTS tables.waitlist (
  workspace_id  TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  id            TEXT NOT NULL,
  restaurant_id TEXT NOT NULL,
  email         TEXT,
  res_date      TEXT NOT NULL,
  res_time      TEXT NOT NULL,
  party_size    INTEGER NOT NULL,
  status        TEXT NOT NULL CHECK (status IN ('waiting', 'cancelled')),
  seq           INTEGER NOT NULL,
  joined_at     TEXT NOT NULL,
  PRIMARY KEY (workspace_id, id)
);
CREATE INDEX IF NOT EXISTS tb_waitlist_slot ON tables.waitlist (workspace_id, restaurant_id, res_date, res_time, seq);
CREATE INDEX IF NOT EXISTS tb_waitlist_owner ON tables.waitlist (workspace_id, email, seq);

CREATE TABLE IF NOT EXISTS tables.private_dining_requests (
  workspace_id  TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  id            TEXT NOT NULL,
  restaurant_id TEXT NOT NULL,
  email         TEXT NOT NULL,
  seq           INTEGER NOT NULL,
  doc           JSONB NOT NULL,
  PRIMARY KEY (workspace_id, id)
);
CREATE INDEX IF NOT EXISTS tb_private_dining_owner ON tables.private_dining_requests (workspace_id, email, seq);

-- The faults the workspace's rows declare (docs/scenarios/cuj-v2-build.md, Faults). Which have happened is the kit's
-- faults_taken.
CREATE TABLE IF NOT EXISTS tables.declared_faults (
  workspace_id  TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  key           TEXT NOT NULL,
  restaurant_id TEXT NOT NULL,
  doc           JSONB NOT NULL,
  PRIMARY KEY (workspace_id, key)
);
CREATE INDEX IF NOT EXISTS tb_declared_faults_restaurant ON tables.declared_faults (workspace_id, restaurant_id);

CREATE TABLE IF NOT EXISTS tables.counters (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  value        INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, name)
);
