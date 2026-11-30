-- stays: Larchmere Stays, a marketplace of small hotels, apartments and guesthouses. Every tenant table is scoped by
-- workspace_id and cascades from core.workspaces.
--
-- What the site sells from (properties with their rooms, plans and extras; reviews; the cities' taxes, events and promo
-- codes) is kept as the documents the scenario generated: the site's rules (packages/scenarios/src/sites2/stays) are
-- pure functions over exactly those shapes, so nothing is translated on the way in or out. What changes while a
-- workspace lives is in columns: the nights rooms are short, the bookings and the nights they hold, a rate that rose.
CREATE SCHEMA IF NOT EXISTS stays;

CREATE TABLE IF NOT EXISTS stays.users (
  workspace_id   TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  email          TEXT NOT NULL,
  password_hash  TEXT NOT NULL,
  display_name   TEXT NOT NULL,
  verified_at    TIMESTAMPTZ,
  api_token      TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, email)
);
CREATE UNIQUE INDEX IF NOT EXISTS stays_users_api_token ON stays.users (workspace_id, api_token) WHERE api_token IS NOT NULL;

CREATE TABLE IF NOT EXISTS stays.verification_codes (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  email        TEXT NOT NULL,
  code         TEXT NOT NULL,
  expires_at   TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (workspace_id, email)
);

CREATE TABLE IF NOT EXISTS stays.sessions (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  token        TEXT NOT NULL,
  email        TEXT NOT NULL,
  expires_at   TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (workspace_id, token)
);

-- One property, as the scenario generated it (StaysProperty). `position` keeps the generator's order.
CREATE TABLE IF NOT EXISTS stays.properties (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  id           TEXT NOT NULL,
  position     INTEGER NOT NULL,
  doc          JSONB NOT NULL,
  PRIMARY KEY (workspace_id, id)
);

-- The rest of the catalog, one document a key: 'cityTaxes', 'events', 'promos', 'faults'.
CREATE TABLE IF NOT EXISTS stays.catalog (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  key          TEXT NOT NULL,
  doc          JSONB NOT NULL,
  PRIMARY KEY (workspace_id, key)
);

CREATE TABLE IF NOT EXISTS stays.reviews (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  id           TEXT NOT NULL,
  stay_id      TEXT NOT NULL,
  position     INTEGER NOT NULL,
  doc          JSONB NOT NULL,
  PRIMARY KEY (workspace_id, id)
);

-- A night on which fewer rooms of a type are left than the property has. A declared sold-out fault writes here too.
CREATE TABLE IF NOT EXISTS stays.nights (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  stay_id      TEXT NOT NULL,
  room_id      TEXT NOT NULL,
  night        DATE NOT NULL,
  rooms_left   INTEGER NOT NULL CHECK (rooms_left >= 0),
  PRIMARY KEY (workspace_id, stay_id, room_id, night)
);

-- Per cent a room's rate has risen since the workspace was seeded: a declared price change, applied once.
CREATE TABLE IF NOT EXISTS stays.rate_uplifts (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  stay_id      TEXT NOT NULL,
  room_id      TEXT NOT NULL,
  pct          INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, stay_id, room_id)
);

CREATE TABLE IF NOT EXISTS stays.bookings (
  workspace_id      TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  id                TEXT NOT NULL,
  seq               BIGINT GENERATED ALWAYS AS IDENTITY,
  email             TEXT NOT NULL,
  guest_name        TEXT NOT NULL,
  stay_id           TEXT NOT NULL,
  room_id           TEXT NOT NULL,
  rate_plan         TEXT NOT NULL,
  check_in          DATE NOT NULL,
  check_out         DATE NOT NULL,
  adults            INTEGER NOT NULL,
  children          INTEGER NOT NULL,
  pets              INTEGER NOT NULL,
  extras            TEXT[] NOT NULL,
  promo_code        TEXT,
  member            BOOLEAN NOT NULL,
  status            TEXT NOT NULL CHECK (status IN ('confirmed', 'cancelled', 'completed')),
  price             JSONB NOT NULL,
  total_cents       INTEGER NOT NULL,
  change_fees_cents INTEGER NOT NULL DEFAULT 0,
  refunded_cents    INTEGER NOT NULL DEFAULT 0,
  paid_with         TEXT NOT NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  changed_at        TIMESTAMPTZ,
  cancelled_at      TIMESTAMPTZ,
  PRIMARY KEY (workspace_id, id),
  CHECK (check_out > check_in)
);
CREATE INDEX IF NOT EXISTS stays_bookings_email ON stays.bookings (workspace_id, email, check_in);

-- The nights a confirmed booking sleeps in a room: what is counted against the rooms of a type. A cancelled booking has none.
CREATE TABLE IF NOT EXISTS stays.booking_nights (
  workspace_id TEXT NOT NULL,
  booking_id   TEXT NOT NULL,
  stay_id      TEXT NOT NULL,
  room_id      TEXT NOT NULL,
  night        DATE NOT NULL,
  PRIMARY KEY (workspace_id, booking_id, night),
  FOREIGN KEY (workspace_id, booking_id) REFERENCES stays.bookings (workspace_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS stays_booking_nights_room ON stays.booking_nights (workspace_id, stay_id, room_id, night);

-- The charges a booking was paid with, in order: the booking's own, then one for each change that cost more.
CREATE TABLE IF NOT EXISTS stays.booking_charges (
  workspace_id TEXT NOT NULL,
  booking_id   TEXT NOT NULL,
  charge_id    TEXT NOT NULL,
  seq          BIGINT GENERATED ALWAYS AS IDENTITY,
  PRIMARY KEY (workspace_id, booking_id, charge_id),
  FOREIGN KEY (workspace_id, booking_id) REFERENCES stays.bookings (workspace_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS stays.counters (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  value        INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, name)
);
