-- market: Halden Audio, the store of cuj-v2. Every tenant table is scoped by workspace_id and cascades from
-- core.workspaces. Money is whole cents where it is a column. What the store's rules read whole and write whole
-- (a product, an order, a return) is kept as the document the rules work on (JSONB `data`), beside the columns a
-- query filters or locks by: the rules are pure functions over those documents (packages/scenarios, sites2/market).
CREATE SCHEMA IF NOT EXISTS market;

CREATE TABLE IF NOT EXISTS market.users (
  workspace_id   TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  email          TEXT NOT NULL,
  password_hash  TEXT NOT NULL,
  display_name   TEXT NOT NULL,
  verified_at    TIMESTAMPTZ,
  api_token      TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, email)
);
CREATE UNIQUE INDEX IF NOT EXISTS mk_users_api_token ON market.users (workspace_id, api_token) WHERE api_token IS NOT NULL;

CREATE TABLE IF NOT EXISTS market.verification_codes (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  email        TEXT NOT NULL,
  code         TEXT NOT NULL,
  expires_at   TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (workspace_id, email)
);

CREATE TABLE IF NOT EXISTS market.sessions (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  token        TEXT NOT NULL,
  email        TEXT NOT NULL,
  expires_at   TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (workspace_id, token)
);

-- Numbers handed out in order: orders, returns, warranty claims.
CREATE TABLE IF NOT EXISTS market.counters (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  value        INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, name)
);

-- The catalogue. A product's price is in its document; a variant's stock is a column, so taking a unit is one
-- guarded statement under the row's lock.
CREATE TABLE IF NOT EXISTS market.products (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  id           TEXT NOT NULL,
  position     INTEGER NOT NULL,
  data         JSONB NOT NULL,
  PRIMARY KEY (workspace_id, id)
);

CREATE TABLE IF NOT EXISTS market.variants (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  id           TEXT NOT NULL,
  product_id   TEXT NOT NULL,
  position     INTEGER NOT NULL,
  stock        INTEGER NOT NULL CHECK (stock >= 0),
  data         JSONB NOT NULL,
  PRIMARY KEY (workspace_id, id)
);
CREATE INDEX IF NOT EXISTS mk_variants_product ON market.variants (workspace_id, product_id, position);

CREATE TABLE IF NOT EXISTS market.reviews (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  id           TEXT NOT NULL,
  product_id   TEXT NOT NULL,
  position     INTEGER NOT NULL,
  data         JSONB NOT NULL,
  PRIMARY KEY (workspace_id, id)
);
CREATE INDEX IF NOT EXISTS mk_reviews_product ON market.reviews (workspace_id, product_id, position);

CREATE TABLE IF NOT EXISTS market.promos (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  code         TEXT NOT NULL,
  data         JSONB NOT NULL,
  PRIMARY KEY (workspace_id, code)
);

CREATE TABLE IF NOT EXISTS market.policies (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  topic        TEXT NOT NULL,
  position     INTEGER NOT NULL,
  data         JSONB NOT NULL,
  PRIMARY KEY (workspace_id, topic)
);

-- The faults the scenario's rows declare for this workspace (what goes wrong, where, about which variant). Whether
-- one has happened yet is the kit's table, market.faults_taken.
CREATE TABLE IF NOT EXISTS market.declared_faults (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  key          TEXT NOT NULL,
  variant_id   TEXT NOT NULL,
  data         JSONB NOT NULL,
  PRIMARY KEY (workspace_id, key)
);

CREATE TABLE IF NOT EXISTS market.addresses (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  id           TEXT NOT NULL,
  email        TEXT NOT NULL,
  is_default   BOOLEAN NOT NULL DEFAULT false,
  seq          BIGINT GENERATED ALWAYS AS IDENTITY,
  data         JSONB NOT NULL,
  PRIMARY KEY (workspace_id, id)
);
CREATE INDEX IF NOT EXISTS mk_addresses_email ON market.addresses (workspace_id, email, seq);

CREATE TABLE IF NOT EXISTS market.gift_cards (
  workspace_id  TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  code          TEXT NOT NULL,
  owner_email   TEXT,
  initial_cents INTEGER NOT NULL CHECK (initial_cents >= 0),
  balance_cents INTEGER NOT NULL,
  seq           BIGINT GENERATED ALWAYS AS IDENTITY,
  PRIMARY KEY (workspace_id, code),
  CONSTRAINT gift_card_balance_within CHECK (balance_cents BETWEEN 0 AND initial_cents)
);

CREATE TABLE IF NOT EXISTS market.store_credit (
  workspace_id  TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  email         TEXT NOT NULL,
  balance_cents INTEGER NOT NULL CHECK (balance_cents >= 0),
  PRIMARY KEY (workspace_id, email)
);

-- One basket per account: its lines, and the one promo code on it.
CREATE TABLE IF NOT EXISTS market.baskets (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  email        TEXT NOT NULL,
  promo_code   TEXT,
  PRIMARY KEY (workspace_id, email)
);

CREATE TABLE IF NOT EXISTS market.basket_items (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  email        TEXT NOT NULL,
  variant_id   TEXT NOT NULL,
  qty          INTEGER NOT NULL CHECK (qty > 0),
  seq          BIGINT GENERATED ALWAYS AS IDENTITY,
  PRIMARY KEY (workspace_id, email, variant_id)
);

CREATE TABLE IF NOT EXISTS market.orders (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  id           TEXT NOT NULL,
  email        TEXT NOT NULL,
  status       TEXT NOT NULL CHECK (status IN ('processing', 'shipped', 'delivered', 'cancelled')),
  placed_on    DATE NOT NULL,
  seq          BIGINT GENERATED ALWAYS AS IDENTITY,
  data         JSONB NOT NULL,
  PRIMARY KEY (workspace_id, id)
);
CREATE INDEX IF NOT EXISTS mk_orders_email ON market.orders (workspace_id, email, placed_on DESC, seq DESC);

CREATE TABLE IF NOT EXISTS market.returns (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  id           TEXT NOT NULL,
  order_id     TEXT NOT NULL,
  email        TEXT NOT NULL,
  seq          BIGINT GENERATED ALWAYS AS IDENTITY,
  data         JSONB NOT NULL,
  PRIMARY KEY (workspace_id, id)
);
CREATE INDEX IF NOT EXISTS mk_returns_email ON market.returns (workspace_id, email, seq);

CREATE TABLE IF NOT EXISTS market.warranty_claims (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  id           TEXT NOT NULL,
  order_id     TEXT NOT NULL,
  line_no      INTEGER NOT NULL,
  email        TEXT NOT NULL,
  seq          BIGINT GENERATED ALWAYS AS IDENTITY,
  data         JSONB NOT NULL,
  PRIMARY KEY (workspace_id, id)
);
CREATE INDEX IF NOT EXISTS mk_claims_email ON market.warranty_claims (workspace_id, email, seq);
