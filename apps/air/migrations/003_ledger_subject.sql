-- air: what each ledger entry was about (its subject), so a refused booking, which has no trip yet, still names the
-- quote it was for. Held to the kit's text by a test.
ALTER TABLE air.ledger ADD COLUMN IF NOT EXISTS subject_type TEXT;
ALTER TABLE air.ledger ADD COLUMN IF NOT EXISTS subject_id TEXT;
DO $$ BEGIN
  ALTER TABLE air.ledger ADD CONSTRAINT ledger_subject_whole CHECK ((subject_type IS NULL) = (subject_id IS NULL));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
