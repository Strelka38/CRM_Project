-- Субподряд: справочник и доля строки, которая не идёт фирмам.
CREATE TABLE IF NOT EXISTS "Subcontractor" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "note" TEXT NOT NULL DEFAULT '',
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Subcontractor_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "Subcontractor_active_idx" ON "Subcontractor"("active");
CREATE TABLE IF NOT EXISTS "QuoteSubAllocation" (
  "id" TEXT NOT NULL,
  "quoteId" TEXT NOT NULL,
  "subcontractorId" TEXT NOT NULL,
  "amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "QuoteSubAllocation_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "QuoteSubAllocation_quoteId_idx" ON "QuoteSubAllocation"("quoteId");
CREATE INDEX IF NOT EXISTS "QuoteSubAllocation_subcontractorId_idx" ON "QuoteSubAllocation"("subcontractorId");
DO $$ BEGIN ALTER TABLE "QuoteSubAllocation" ADD CONSTRAINT "QuoteSubAllocation_quoteId_fkey" FOREIGN KEY ("quoteId") REFERENCES "Quote"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "QuoteSubAllocation" ADD CONSTRAINT "QuoteSubAllocation_subcontractorId_fkey" FOREIGN KEY ("subcontractorId") REFERENCES "Subcontractor"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
ALTER TABLE "QuoteCalcLineOverride" ADD COLUMN IF NOT EXISTS "toSub" BOOLEAN NOT NULL DEFAULT false;
