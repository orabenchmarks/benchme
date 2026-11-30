-- market: what each ledger entry was about (its subject), so a refused create, which has no entity yet, still
-- names the thing it was for: the quote an order was placed against, the order a return was for. Held to the kit's text by a test.
ALTER TABLE market.ledger ADD COLUMN IF NOT EXISTS subject_type TEXT;
ALTER TABLE market.ledger ADD COLUMN IF NOT EXISTS subject_id TEXT;
DO $$ BEGIN
  ALTER TABLE market.ledger ADD CONSTRAINT ledger_subject_whole CHECK ((subject_type IS NULL) = (subject_id IS NULL));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
