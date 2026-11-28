CREATE TABLE IF NOT EXISTS "EventChatArchive" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "quoteId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EventChatArchive_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "EventChatArchive_userId_quoteId_key" ON "EventChatArchive"("userId", "quoteId");
CREATE INDEX IF NOT EXISTS "EventChatArchive_userId_idx" ON "EventChatArchive"("userId");

DO $$ BEGIN
  ALTER TABLE "EventChatArchive" ADD CONSTRAINT "EventChatArchive_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "EventChatArchive" ADD CONSTRAINT "EventChatArchive_quoteId_fkey" FOREIGN KEY ("quoteId") REFERENCES "Quote"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
