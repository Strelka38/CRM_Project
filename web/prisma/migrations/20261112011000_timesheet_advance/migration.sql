CREATE TABLE IF NOT EXISTS "TimesheetAdvance" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "amount" DOUBLE PRECISION NOT NULL,
  "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TimesheetAdvance_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "TimesheetAdvance_userId_issuedAt_idx" ON "TimesheetAdvance"("userId", "issuedAt");

DO $$ BEGIN
  ALTER TABLE "TimesheetAdvance"
    ADD CONSTRAINT "TimesheetAdvance_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
