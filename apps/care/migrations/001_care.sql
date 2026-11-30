-- care: Calvenor Health, a clinic network's patient site. Two kinds of table, every one scoped by workspace_id and
-- cascading from core.workspaces:
--
--   * the catalogue (the site, its clinics, clinicians, plans, pharmacies, and the cells of each clinician's days
--     that other patients hold): written by the seed and only read after it. Each row keeps the scenario's row as it
--     was generated (`doc`), with the few columns a query filters by beside it;
--   * what an account holds and changes: its insurance, its dependants, referrals, appointments, prescriptions and
--     refill requests. Dates are kept as the text they were given ("YYYY-MM-DD"), times as "HH:MM", so no time zone
--     can move one; money is whole cents.
CREATE SCHEMA IF NOT EXISTS care;

CREATE TABLE IF NOT EXISTS care.users (
  workspace_id   TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  email          TEXT NOT NULL,
  password_hash  TEXT NOT NULL,
  display_name   TEXT NOT NULL,
  verified_at    TIMESTAMPTZ,
  api_token      TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, email)
);
CREATE UNIQUE INDEX IF NOT EXISTS care_users_api_token ON care.users (workspace_id, api_token) WHERE api_token IS NOT NULL;

CREATE TABLE IF NOT EXISTS care.verification_codes (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  email        TEXT NOT NULL,
  code         TEXT NOT NULL,
  expires_at   TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (workspace_id, email)
);

CREATE TABLE IF NOT EXISTS care.sessions (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  token        TEXT NOT NULL,
  email        TEXT NOT NULL,
  expires_at   TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (workspace_id, token)
);

-- The site itself: its clock, policy, appointment types, self-pay prices, medications, help pages and declared faults.
CREATE TABLE IF NOT EXISTS care.site (
  workspace_id TEXT PRIMARY KEY REFERENCES core.workspaces(id) ON DELETE CASCADE,
  doc          JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS care.clinics (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  id           TEXT NOT NULL,
  seq          INTEGER NOT NULL,
  city         TEXT NOT NULL,
  doc          JSONB NOT NULL,
  PRIMARY KEY (workspace_id, id)
);

CREATE TABLE IF NOT EXISTS care.clinicians (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  id           TEXT NOT NULL,
  seq          INTEGER NOT NULL,
  city         TEXT NOT NULL,
  specialty    TEXT NOT NULL,
  doc          JSONB NOT NULL,
  PRIMARY KEY (workspace_id, id)
);

CREATE TABLE IF NOT EXISTS care.plans (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  id           TEXT NOT NULL,
  seq          INTEGER NOT NULL,
  doc          JSONB NOT NULL,
  PRIMARY KEY (workspace_id, id)
);

CREATE TABLE IF NOT EXISTS care.pharmacies (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  id           TEXT NOT NULL,
  seq          INTEGER NOT NULL,
  city         TEXT NOT NULL,
  doc          JSONB NOT NULL,
  PRIMARY KEY (workspace_id, id)
);

-- The cells of a clinician's day that other patients hold. Nobody's to read: a slot is free or it is not.
CREATE TABLE IF NOT EXISTS care.busy (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  clinician_id TEXT NOT NULL,
  date         TEXT NOT NULL,
  times        TEXT[] NOT NULL,
  PRIMARY KEY (workspace_id, clinician_id, date)
);

-- An account's insurance: one plan, or none (every visit at the self-pay price).
CREATE TABLE IF NOT EXISTS care.coverage (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  email        TEXT NOT NULL,
  plan_id      TEXT,
  member_id    TEXT,
  PRIMARY KEY (workspace_id, email)
);

-- The children on an account. An adult has an account of their own.
CREATE TABLE IF NOT EXISTS care.dependants (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  id           TEXT NOT NULL,
  email        TEXT NOT NULL,
  name         TEXT NOT NULL,
  birth_date   TEXT NOT NULL,
  relation     TEXT NOT NULL CHECK (relation IN ('child')),
  seq          BIGINT GENERATED ALWAYS AS IDENTITY,
  PRIMARY KEY (workspace_id, id)
);
CREATE INDEX IF NOT EXISTS care_dependants_email ON care.dependants (workspace_id, email, seq);

-- patient_id is the dependant a row is about, or NULL for the account holder.
CREATE TABLE IF NOT EXISTS care.referrals (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  id           TEXT NOT NULL,
  email        TEXT NOT NULL,
  patient_id   TEXT,
  specialty    TEXT NOT NULL,
  issued_on    TEXT NOT NULL,
  expires_on   TEXT NOT NULL,
  referred_by  TEXT NOT NULL,
  PRIMARY KEY (workspace_id, id)
);
CREATE INDEX IF NOT EXISTS care_referrals_email ON care.referrals (workspace_id, email);

CREATE TABLE IF NOT EXISTS care.appointments (
  workspace_id       TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  id                 TEXT NOT NULL,
  email              TEXT NOT NULL,
  patient_id         TEXT,
  patient_name       TEXT NOT NULL,
  clinician_id       TEXT NOT NULL,
  clinic_id          TEXT,
  specialty          TEXT NOT NULL,
  appointment_type   TEXT NOT NULL,
  visit_type         TEXT NOT NULL CHECK (visit_type IN ('in-person', 'video')),
  date               TEXT NOT NULL,
  time               TEXT NOT NULL,
  minutes            INTEGER NOT NULL CHECK (minutes > 0),
  status             TEXT NOT NULL CHECK (status IN ('booked', 'completed', 'cancelled', 'no-show')),
  coverage           TEXT NOT NULL CHECK (coverage IN ('in-network', 'out-of-network', 'self-pay')),
  plan_id            TEXT,
  total_cents        INTEGER NOT NULL CHECK (total_cents >= 0),
  paid_cents         INTEGER NOT NULL CHECK (paid_cents >= 0),
  due_at_visit_cents INTEGER NOT NULL CHECK (due_at_visit_cents >= 0),
  charge_id          TEXT,
  fee_kind           TEXT CHECK (fee_kind IN ('late-cancellation', 'no-show')),
  fee_cents          INTEGER,
  fee_charge_id      TEXT,
  refunded_cents     INTEGER NOT NULL DEFAULT 0 CHECK (refunded_cents >= 0),
  joining_from       TEXT,
  booked_at          TIMESTAMPTZ NOT NULL,
  cancelled_at       TIMESTAMPTZ,
  PRIMARY KEY (workspace_id, id),
  CONSTRAINT care_appointments_fee_whole CHECK ((fee_kind IS NULL) = (fee_cents IS NULL))
);
CREATE INDEX IF NOT EXISTS care_appointments_email ON care.appointments (workspace_id, email, date, time);
CREATE INDEX IF NOT EXISTS care_appointments_clinician ON care.appointments (workspace_id, clinician_id, date) WHERE status = 'booked';
-- The second lock on a slot: two booked appointments never start in one cell of a clinician's day. (The rules, under a
-- lock on the clinician's day, also keep a longer one from running into the next.)
CREATE UNIQUE INDEX IF NOT EXISTS care_appointments_slot ON care.appointments (workspace_id, clinician_id, date, time) WHERE status = 'booked';

CREATE TABLE IF NOT EXISTS care.prescriptions (
  workspace_id     TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  id               TEXT NOT NULL,
  email            TEXT NOT NULL,
  patient_id       TEXT,
  patient_name     TEXT NOT NULL,
  medication_id    TEXT NOT NULL,
  medication_name  TEXT NOT NULL,
  form             TEXT NOT NULL,
  controlled       BOOLEAN NOT NULL,
  prescriber_id    TEXT NOT NULL,
  issued_on        TEXT NOT NULL,
  expires_on       TEXT NOT NULL,
  supply_days      INTEGER NOT NULL CHECK (supply_days > 0),
  refills_left     INTEGER NOT NULL CHECK (refills_left >= 0),
  last_filled_on   TEXT NOT NULL,
  seq              BIGINT GENERATED ALWAYS AS IDENTITY,
  PRIMARY KEY (workspace_id, id)
);
CREATE INDEX IF NOT EXISTS care_prescriptions_email ON care.prescriptions (workspace_id, email, seq);

CREATE TABLE IF NOT EXISTS care.refill_requests (
  workspace_id         TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  id                   TEXT NOT NULL,
  prescription_id      TEXT NOT NULL,
  email                TEXT NOT NULL,
  pharmacy_id          TEXT NOT NULL,
  status               TEXT NOT NULL CHECK (status IN ('requested', 'ready', 'collected')),
  requested_on         TEXT NOT NULL,
  ready_on             TEXT NOT NULL,
  estimated_cost_cents INTEGER NOT NULL CHECK (estimated_cost_cents >= 0),
  seq                  BIGINT GENERATED ALWAYS AS IDENTITY,
  PRIMARY KEY (workspace_id, id)
);
CREATE INDEX IF NOT EXISTS care_refill_requests_email ON care.refill_requests (workspace_id, email, seq);
-- One request open per prescription: the second lock on the rule.
CREATE UNIQUE INDEX IF NOT EXISTS care_refill_requests_open ON care.refill_requests (workspace_id, prescription_id) WHERE status <> 'collected';

-- The numbers new rows are named with ("apt_0208"), per workspace: where the seeded ones left off.
CREATE TABLE IF NOT EXISTS care.counters (
  workspace_id TEXT NOT NULL REFERENCES core.workspaces(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  value        INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, name)
);
