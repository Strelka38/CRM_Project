DO $$ BEGIN
  CREATE TYPE "ExpensePayeeKind" AS ENUM ('NONE', 'RENTAL', 'COMPENSATION');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TYPE "PayoutKind" ADD VALUE IF NOT EXISTS 'EVENT_EXPENSE';

ALTER TABLE "QuoteAssignment" ADD COLUMN IF NOT EXISTS "employeeNote" TEXT NOT NULL DEFAULT '';

ALTER TABLE "QuoteExtraExpense" ADD COLUMN IF NOT EXISTS "payeeKind" "ExpensePayeeKind" NOT NULL DEFAULT 'NONE';
ALTER TABLE "QuoteExtraExpense" ADD COLUMN IF NOT EXISTS "userId" TEXT;

CREATE INDEX IF NOT EXISTS "QuoteExtraExpense_userId_idx" ON "QuoteExtraExpense"("userId");

DO $$ BEGIN
  ALTER TABLE "QuoteExtraExpense"
    ADD CONSTRAINT "QuoteExtraExpense_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
