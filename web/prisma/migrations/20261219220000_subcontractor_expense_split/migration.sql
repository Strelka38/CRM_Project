-- Субподряд как разбивка расхода позиции, не передача маржи фирмам.
CREATE TABLE IF NOT EXISTS "Subcontractor" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "contact" TEXT NOT NULL DEFAULT '',
  "phone" TEXT NOT NULL DEFAULT '',
  "comment" TEXT NOT NULL DEFAULT '',
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Subcontractor_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "Subcontractor_name_idx" ON "Subcontractor"("name");
CREATE INDEX IF NOT EXISTS "Subcontractor_active_idx" ON "Subcontractor"("active");

ALTER TABLE "QuoteCalcLineOverride" ADD COLUMN IF NOT EXISTS "toSub" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS "QuoteCalcLineSubAllocation" (
  "id" TEXT NOT NULL,
  "quoteId" TEXT NOT NULL,
  "blockId" TEXT NOT NULL,
  "subcontractorId" TEXT NOT NULL,
  "amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "QuoteCalcLineSubAllocation_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "QuoteCalcLineSubAllocation_quoteId_blockId_subcontractorId_key"
  ON "QuoteCalcLineSubAllocation"("quoteId", "blockId", "subcontractorId");
CREATE INDEX IF NOT EXISTS "QuoteCalcLineSubAllocation_quoteId_idx" ON "QuoteCalcLineSubAllocation"("quoteId");
CREATE INDEX IF NOT EXISTS "QuoteCalcLineSubAllocation_blockId_idx" ON "QuoteCalcLineSubAllocation"("blockId");
CREATE INDEX IF NOT EXISTS "QuoteCalcLineSubAllocation_subcontractorId_idx" ON "QuoteCalcLineSubAllocation"("subcontractorId");
DO $$ BEGIN
  ALTER TABLE "QuoteCalcLineSubAllocation"
    ADD CONSTRAINT "QuoteCalcLineSubAllocation_quoteId_fkey"
    FOREIGN KEY ("quoteId") REFERENCES "Quote"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "QuoteCalcLineSubAllocation"
    ADD CONSTRAINT "QuoteCalcLineSubAllocation_subcontractorId_fkey"
    FOREIGN KEY ("subcontractorId") REFERENCES "Subcontractor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
