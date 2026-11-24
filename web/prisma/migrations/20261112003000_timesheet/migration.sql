ALTER TABLE "QuoteAssignment" ADD COLUMN IF NOT EXISTS "employeeReport" TEXT NOT NULL DEFAULT '';
ALTER TABLE "QuoteAssignment" ADD COLUMN IF NOT EXISTS "montageRequest" DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE "QuoteAssignment" ADD COLUMN IF NOT EXISTS "timesheetSeenAt" TIMESTAMP(3);

CREATE TABLE IF NOT EXISTS "TimesheetMonthClose" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "periodYm" TEXT NOT NULL,
  "paidAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "debtAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "advanceAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "bonusAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "taskPayAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "closedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TimesheetMonthClose_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "TimesheetMonthClose_userId_periodYm_key" ON "TimesheetMonthClose"("userId", "periodYm");
CREATE INDEX IF NOT EXISTS "TimesheetMonthClose_userId_idx" ON "TimesheetMonthClose"("userId");

DO $$ BEGIN
  ALTER TABLE "TimesheetMonthClose"
    ADD CONSTRAINT "TimesheetMonthClose_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
