-- tables: what a ledger entry was about besides the entity it wrote (the hold a booking was made from, the restaurant a hold was for). The site kit's text.
ALTER TABLE tables.ledger ADD COLUMN IF NOT EXISTS subject_type TEXT;
ALTER TABLE tables.ledger ADD COLUMN IF NOT EXISTS subject_id TEXT;
DO $$ BEGIN
  ALTER TABLE tables.ledger ADD CONSTRAINT ledger_subject_whole CHECK ((subject_type IS NULL) = (subject_id IS NULL));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
