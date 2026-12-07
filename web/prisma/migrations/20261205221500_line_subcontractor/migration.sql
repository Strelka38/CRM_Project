ALTER TABLE "QuoteCalcLineOverride" ADD COLUMN IF NOT EXISTS "subcontractorId" TEXT;
CREATE INDEX IF NOT EXISTS "QuoteCalcLineOverride_subcontractorId_idx" ON "QuoteCalcLineOverride"("subcontractorId");
DO $$ BEGIN
  ALTER TABLE "QuoteCalcLineOverride"
    ADD CONSTRAINT "QuoteCalcLineOverride_subcontractorId_fkey"
    FOREIGN KEY ("subcontractorId") REFERENCES "Subcontractor"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
