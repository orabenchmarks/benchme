-- tickets: Orrowen, cinema and live-event ticketing. Venues, events and showings are seeded and never change; holds,
-- orders and what a declared fault sold are what a workspace's own activity adds. Every tenant table is scoped by
-- workspace_id and cascades from core.workspaces.
--
-- A seeded row is kept whole in `doc` (the generator's own row, packages/scenarios/src/sites2/tickets/types.ts), with
-- the columns a list filters or sorts by beside it. Money in columns is whole cents.
CREATE SCHEMA IF NOT EXISTS tickets;

CREATE TABLE IF NOT EXISTS tickets.users (
  workspace_id   TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  email          TEXT NOT NULL,
  password_hash  TEXT NOT NULL,
  display_name   TEXT NOT NULL,
  verified_at    TIMESTAMPTZ,
  api_token      TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, email)
);
CREATE UNIQUE INDEX IF NOT EXISTS tk_users_api_token ON tickets.users (workspace_id, api_token) WHERE api_token IS NOT NULL;

CREATE TABLE IF NOT EXISTS tickets.verification_codes (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  email        TEXT NOT NULL,
  code         TEXT NOT NULL,
  expires_at   TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (workspace_id, email)
);

CREATE TABLE IF NOT EXISTS tickets.sessions (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  token        TEXT NOT NULL,
  email        TEXT NOT NULL,
  expires_at   TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (workspace_id, token)
);

CREATE TABLE IF NOT EXISTS tickets.venues (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  id           TEXT NOT NULL,
  seq          INTEGER NOT NULL,
  kind         TEXT NOT NULL CHECK (kind IN ('cinema', 'live')),
  city         TEXT NOT NULL,
  doc          JSONB NOT NULL,
  PRIMARY KEY (workspace_id, id)
);

CREATE TABLE IF NOT EXISTS tickets.events (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  id           TEXT NOT NULL,
  seq          INTEGER NOT NULL,
  kind         TEXT NOT NULL,
  doc          JSONB NOT NULL,
  PRIMARY KEY (workspace_id, id)
);

-- `show_date` and `start_time` are text ("YYYY-MM-DD", "HH:MM", local to the venue) so no time zone can move a
-- showing a day; they sort as text. `adult_from_cents` is the cheapest adult ticket on general sale, with the band
-- counted, for sorting a list by price.
CREATE TABLE IF NOT EXISTS tickets.showings (
  workspace_id     TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  id               TEXT NOT NULL,
  event_id         TEXT NOT NULL,
  venue_id         TEXT NOT NULL,
  city             TEXT NOT NULL,
  show_date        TEXT NOT NULL,
  start_time       TEXT NOT NULL,
  format           TEXT NOT NULL,
  access           TEXT[] NOT NULL,
  status           TEXT NOT NULL CHECK (status IN ('scheduled', 'cancelled', 'rescheduled')),
  adult_from_cents INTEGER NOT NULL,
  doc              JSONB NOT NULL,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, event_id) REFERENCES tickets.events (workspace_id, id) ON DELETE CASCADE,
  FOREIGN KEY (workspace_id, venue_id) REFERENCES tickets.venues (workspace_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS tk_showings_event ON tickets.showings (workspace_id, event_id, show_date, start_time);
CREATE INDEX IF NOT EXISTS tk_showings_city ON tickets.showings (workspace_id, city, show_date, start_time);
CREATE INDEX IF NOT EXISTS tk_showings_venue ON tickets.showings (workspace_id, venue_id, show_date, start_time);

CREATE TABLE IF NOT EXISTS tickets.extras (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  code         TEXT NOT NULL,
  seq          INTEGER NOT NULL,
  doc          JSONB NOT NULL,
  PRIMARY KEY (workspace_id, code)
);

CREATE TABLE IF NOT EXISTS tickets.help_topics (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  slug         TEXT NOT NULL,
  seq          INTEGER NOT NULL,
  doc          JSONB NOT NULL,
  PRIMARY KEY (workspace_id, slug)
);

CREATE TABLE IF NOT EXISTS tickets.memberships (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  email        TEXT NOT NULL,
  joined_on    TEXT NOT NULL,
  PRIMARY KEY (workspace_id, email)
);

-- The faults the scenario's rows declare: which showing, at which call. Whether one has happened is the kit's
-- faults_taken table (006).
CREATE TABLE IF NOT EXISTS tickets.declared_faults (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  key          TEXT NOT NULL,
  showing_id   TEXT NOT NULL,
  doc          JSONB NOT NULL,
  PRIMARY KEY (workspace_id, key)
);

-- Seats a declared fault sold to someone else at the moment of a purchase. Written on the site's own connection, not
-- the refused purchase's: the purchase is rolled back and the seats stay gone. It has no key to tickets.showings, so
-- writing it never waits on the showing's row, which the purchase holds locked.
CREATE TABLE IF NOT EXISTS tickets.fault_sales (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  showing_id   TEXT NOT NULL,
  seat         TEXT NOT NULL,
  fault_key    TEXT NOT NULL,
  PRIMARY KEY (workspace_id, showing_id, seat)
);

-- A hold is the quote: the places, their itemised price and the terms are fixed in `doc` (the rules' own
-- TicketsHoldQuote) until `expires_at`. Its seats are taken from everyone else while it is `active` and in date.
CREATE TABLE IF NOT EXISTS tickets.holds (
  workspace_id      TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  id                TEXT NOT NULL,
  email             TEXT NOT NULL,
  showing_id        TEXT NOT NULL,
  status            TEXT NOT NULL CHECK (status IN ('active', 'used', 'released')),
  expires_at        TIMESTAMPTZ NOT NULL,
  exchange_order_id TEXT,
  due_cents         INTEGER NOT NULL CHECK (due_cents >= 0),
  doc               JSONB NOT NULL,
  seq               BIGINT GENERATED ALWAYS AS IDENTITY,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, showing_id) REFERENCES tickets.showings (workspace_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS tk_holds_showing ON tickets.holds (workspace_id, showing_id) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS tk_holds_email ON tickets.holds (workspace_id, email, seq);

-- `placed_at` is the scenario's clock when the order was placed (text, ISO 8601): what a membership month and an
-- order's age are read against. `created_at` is the wall clock, for ordering.
CREATE TABLE IF NOT EXISTS tickets.orders (
  workspace_id        TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  id                  TEXT NOT NULL,
  email               TEXT NOT NULL,
  showing_id          TEXT NOT NULL,
  status              TEXT NOT NULL CHECK (status IN ('confirmed', 'refunded')),
  fare                TEXT NOT NULL CHECK (fare IN ('standard', 'flex')),
  member              BOOLEAN NOT NULL,
  tickets_total_cents INTEGER NOT NULL,
  flex_total_cents    INTEGER NOT NULL,
  booking_fee_cents   INTEGER NOT NULL,
  extras_total_cents  INTEGER NOT NULL,
  total_cents         INTEGER NOT NULL,
  paid_cents          INTEGER NOT NULL,
  refund_cents        INTEGER,
  refund_reason       TEXT,
  refunded_on         TEXT,
  placed_at           TEXT NOT NULL,
  seq                 BIGINT GENERATED ALWAYS AS IDENTITY,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, showing_id) REFERENCES tickets.showings (workspace_id, id) ON DELETE CASCADE,
  CONSTRAINT orders_refund_whole CHECK ((status = 'refunded') = (refund_cents IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS tk_orders_email ON tickets.orders (workspace_id, email, seq);
CREATE INDEX IF NOT EXISTS tk_orders_showing ON tickets.orders (workspace_id, showing_id);

-- One row a place. `live` is true while the order has the place: it is false once the order is refunded, or
-- exchanged away from it (`superseded`: the place is no longer part of the order at all). The unique index over live
-- seats is what makes two orders for one seat impossible, whatever the code above it does.
CREATE TABLE IF NOT EXISTS tickets.order_tickets (
  workspace_id TEXT NOT NULL,
  order_id     TEXT NOT NULL,
  showing_id   TEXT NOT NULL,
  line         INTEGER NOT NULL,
  seat         TEXT,
  area         TEXT,
  tier         TEXT NOT NULL,
  ticket_type  TEXT NOT NULL,
  price_cents  INTEGER NOT NULL,
  live         BOOLEAN NOT NULL DEFAULT true,
  superseded   BOOLEAN NOT NULL DEFAULT false,
  seq          BIGINT GENERATED ALWAYS AS IDENTITY,
  PRIMARY KEY (workspace_id, order_id, seq),
  FOREIGN KEY (workspace_id, order_id) REFERENCES tickets.orders (workspace_id, id) ON DELETE CASCADE,
  CONSTRAINT order_tickets_placed CHECK ((seat IS NULL) <> (area IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS tk_order_tickets_seat ON tickets.order_tickets (workspace_id, showing_id, seat) WHERE live AND seat IS NOT NULL;
CREATE INDEX IF NOT EXISTS tk_order_tickets_showing ON tickets.order_tickets (workspace_id, showing_id) WHERE live;

CREATE TABLE IF NOT EXISTS tickets.order_extras (
  workspace_id TEXT NOT NULL,
  order_id     TEXT NOT NULL,
  code         TEXT NOT NULL,
  name         TEXT NOT NULL,
  quantity     INTEGER NOT NULL,
  unit_cents   INTEGER NOT NULL,
  total_cents  INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, order_id, code),
  FOREIGN KEY (workspace_id, order_id) REFERENCES tickets.orders (workspace_id, id) ON DELETE CASCADE
);

-- The charges an order was paid with (tickets.charges, 005): the purchase, then one for each exchange that cost
-- something. A refund goes back to them oldest first.
CREATE TABLE IF NOT EXISTS tickets.order_payments (
  workspace_id TEXT NOT NULL,
  order_id     TEXT NOT NULL,
  charge_id    TEXT NOT NULL,
  kind         TEXT NOT NULL CHECK (kind IN ('purchase', 'exchange')),
  amount_cents INTEGER NOT NULL,
  seq          BIGINT GENERATED ALWAYS AS IDENTITY,
  PRIMARY KEY (workspace_id, order_id, charge_id),
  FOREIGN KEY (workspace_id, order_id) REFERENCES tickets.orders (workspace_id, id) ON DELETE CASCADE
);

-- `made_on` is the scenario's date of the exchange: a member's free exchanges are counted by it.
CREATE TABLE IF NOT EXISTS tickets.exchanges (
  workspace_id     TEXT NOT NULL,
  order_id         TEXT NOT NULL,
  from_showing_id  TEXT NOT NULL,
  to_showing_id    TEXT NOT NULL,
  fee_cents        INTEGER NOT NULL,
  difference_cents INTEGER NOT NULL,
  free             BOOLEAN NOT NULL,
  made_on          TEXT NOT NULL,
  seq              BIGINT GENERATED ALWAYS AS IDENTITY,
  PRIMARY KEY (workspace_id, order_id, seq),
  FOREIGN KEY (workspace_id, order_id) REFERENCES tickets.orders (workspace_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS tickets.counters (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  value        INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, name)
);
