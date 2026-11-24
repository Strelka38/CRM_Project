CREATE TABLE IF NOT EXISTS "QuoteOwnerTimesheet" (
  "quoteId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "note" TEXT NOT NULL DEFAULT '',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "QuoteOwnerTimesheet_pkey" PRIMARY KEY ("quoteId", "userId")
);

CREATE INDEX IF NOT EXISTS "QuoteOwnerTimesheet_userId_idx" ON "QuoteOwnerTimesheet"("userId");

DO $$ BEGIN
  ALTER TABLE "QuoteOwnerTimesheet" ADD CONSTRAINT "QuoteOwnerTimesheet_quoteId_fkey"
    FOREIGN KEY ("quoteId") REFERENCES "Quote"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "QuoteOwnerTimesheet" ADD CONSTRAINT "QuoteOwnerTimesheet_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
