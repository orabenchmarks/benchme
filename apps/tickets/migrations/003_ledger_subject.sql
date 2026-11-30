-- tickets: what each ledger entry was about (its subject), so a refused purchase, which has no order yet, still
-- names the hold it was for. Held to the kit's text by a test.
ALTER TABLE tickets.ledger ADD COLUMN IF NOT EXISTS subject_type TEXT;
ALTER TABLE tickets.ledger ADD COLUMN IF NOT EXISTS subject_id TEXT;
DO $$ BEGIN
  ALTER TABLE tickets.ledger ADD CONSTRAINT ledger_subject_whole CHECK ((subject_type IS NULL) = (subject_id IS NULL));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
