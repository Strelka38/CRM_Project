ALTER TABLE "QuoteCalcLineOverride" DROP CONSTRAINT IF EXISTS "QuoteCalcLineOverride_subcontractorId_fkey";
DROP INDEX IF EXISTS "QuoteCalcLineOverride_subcontractorId_idx";
ALTER TABLE "QuoteCalcLineOverride" DROP COLUMN IF EXISTS "subcontractorId";
ALTER TABLE "QuoteCalcLineOverride" DROP COLUMN IF EXISTS "toSub";
DROP TABLE IF EXISTS "QuoteSubAllocation";
DROP TABLE IF EXISTS "Subcontractor";
