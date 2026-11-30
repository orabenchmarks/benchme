-- tables: how many codes a pending sign-up has tried. The site kit's text (packages/site-kit/src/accounts-schema.ts).
ALTER TABLE tables.verification_codes ADD COLUMN IF NOT EXISTS attempts INTEGER NOT NULL DEFAULT 0;
