-- tickets: how many codes have been tried against a pending sign-up's verification code (the site kit,
-- packages/site-kit/src/accounts-schema.ts, holds this text to its own).
ALTER TABLE tickets.verification_codes ADD COLUMN IF NOT EXISTS attempts INTEGER NOT NULL DEFAULT 0;
