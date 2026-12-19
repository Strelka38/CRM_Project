-- Сумма Суб. в режиме «Суммы». Существующие строки получают 0.
ALTER TABLE "QuoteCalcLineOverride" ADD COLUMN IF NOT EXISTS "amountSub" DOUBLE PRECISION NOT NULL DEFAULT 0;
