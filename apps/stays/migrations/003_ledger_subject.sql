-- stays: the change ledger: one line for every read of one entity, every quote, every write (made or refused, with its reason code) and every sign-up step, with the door it came through and who was signed in. Kept by the site kit, read by the verifier alone.
ALTER TABLE stays.ledger ADD COLUMN IF NOT EXISTS subject_type TEXT;
ALTER TABLE stays.ledger ADD COLUMN IF NOT EXISTS subject_id TEXT;
DO $$ BEGIN
  ALTER TABLE stays.ledger ADD CONSTRAINT ledger_subject_whole CHECK ((subject_type IS NULL) = (subject_id IS NULL));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
