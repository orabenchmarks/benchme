-- stays: how many codes have been tried against a pending sign-up's verification code (the site kit holds this text to its own).
ALTER TABLE stays.verification_codes ADD COLUMN IF NOT EXISTS attempts INTEGER NOT NULL DEFAULT 0;
