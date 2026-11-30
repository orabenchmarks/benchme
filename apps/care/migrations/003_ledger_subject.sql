-- care: what each ledger entry was about (its subject), so a refused create, which has no entity yet, still names
-- the estimate it was for. Held to the kit's text by a test.
ALTER TABLE care.ledger ADD COLUMN IF NOT EXISTS subject_type TEXT;
ALTER TABLE care.ledger ADD COLUMN IF NOT EXISTS subject_id TEXT;
DO $$ BEGIN
  ALTER TABLE care.ledger ADD CONSTRAINT ledger_subject_whole CHECK ((subject_type IS NULL) = (subject_id IS NULL));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
