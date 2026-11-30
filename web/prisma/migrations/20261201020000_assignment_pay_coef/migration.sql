-- Коэффициент смены: ставка × коэф, как смена продана в смете. NULL = 1.
ALTER TABLE "QuoteAssignment" ADD COLUMN IF NOT EXISTS "payCoef" DOUBLE PRECISION;
