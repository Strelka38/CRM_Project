-- Consolidates everything that until now existed only in the runtime
-- safety net (src/lib/ensure-schema.ts, prisma/ensure-schema.ts,
-- prisma/ensure-columns.sql). After this migration the migration history
-- alone reproduces schema.prisma.
--
-- Idempotent on purpose: prod databases already received most of these
-- objects from ensure-schema at runtime, fresh databases get them here.
-- New schema changes go into new Prisma migrations only.

-- Adds a foreign key unless it exists. Pre-existing orphan rows must not
-- fail the deploy (a failed migration blocks every later `migrate deploy`),
-- so in that case the key is added NOT VALID (enforced for new rows only).
CREATE FUNCTION pg_temp.crm_add_fk(tbl text, con text, def text) RETURNS void AS $$
BEGIN
  BEGIN
    EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I %s', tbl, con, def);
  EXCEPTION
    WHEN duplicate_object THEN NULL;
    WHEN foreign_key_violation THEN
      EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I %s NOT VALID', tbl, con, def);
      RAISE WARNING 'crm: % added NOT VALID: orphan rows in %', con, tbl;
  END;
END
$$ LANGUAGE plpgsql;

-- ---------------------------------------------------------------------------
-- Columns
-- ---------------------------------------------------------------------------

ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "canAccessCalculations" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "eventColor" TEXT NOT NULL DEFAULT '';
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "financeScopeOwners" "CatalogOwner"[] DEFAULT ARRAY[]::"CatalogOwner"[];
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "payScopeManagers" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "payScopeStaff" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "CatalogItem" ADD COLUMN IF NOT EXISTS "formsMontageTotal" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "CatalogItem" ADD COLUMN IF NOT EXISTS "montageCost" DOUBLE PRECISION NOT NULL DEFAULT 0;

ALTER TABLE "Quote" ADD COLUMN IF NOT EXISTS "calendarOwners" "CatalogOwner"[] DEFAULT ARRAY[]::"CatalogOwner"[];
ALTER TABLE "Quote" ADD COLUMN IF NOT EXISTS "contactId" TEXT;
ALTER TABLE "Quote" ADD COLUMN IF NOT EXISTS "estimateDisclaimer" TEXT NOT NULL DEFAULT '';
DROP INDEX IF EXISTS "Quote_externalRef_idx";
ALTER TABLE "Quote" DROP COLUMN IF EXISTS "externalRef";

ALTER TABLE "QuoteAssignment" ADD COLUMN IF NOT EXISTS "briefSeenHash" TEXT NOT NULL DEFAULT '';
ALTER TABLE "QuoteAssignment" ADD COLUMN IF NOT EXISTS "demontageAmount" DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE "QuoteAssignment" ADD COLUMN IF NOT EXISTS "fuelAmount" DOUBLE PRECISION NOT NULL DEFAULT 0;

ALTER TABLE "QuoteComment" ADD COLUMN IF NOT EXISTS "calendarEntryId" TEXT;
ALTER TABLE "QuoteComment" ADD COLUMN IF NOT EXISTS "clientAccountId" TEXT;
ALTER TABLE "QuoteComment" ALTER COLUMN "quoteId" DROP NOT NULL;
ALTER TABLE "QuoteComment" ALTER COLUMN "authorId" DROP NOT NULL;

ALTER TABLE "CalendarEntryAssignee" ADD COLUMN IF NOT EXISTS "briefSeenHash" TEXT NOT NULL DEFAULT '';
ALTER TABLE "QuoteOwnerTimesheet" ADD COLUMN IF NOT EXISTS "briefSeenHash" TEXT NOT NULL DEFAULT '';
ALTER TABLE "QuoteZone" ADD COLUMN IF NOT EXISTS "pricing" JSONB NOT NULL DEFAULT '{}';
ALTER TABLE "TimesheetMonthClose" ADD COLUMN IF NOT EXISTS "managerNote" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Payout" ADD COLUMN IF NOT EXISTS "voided" BOOLEAN NOT NULL DEFAULT false;

-- ---------------------------------------------------------------------------
-- Tables. Backfills run only when this migration creates the table: on DBs
-- where ensure-schema created it, the same backfill already ran then, and a
-- client whose rows were deleted on purpose must not get them back.
-- ---------------------------------------------------------------------------

DO $$
BEGIN
  IF to_regclass('public."ClientLegalEntity"') IS NULL THEN
    CREATE TABLE "ClientLegalEntity" (
      "id" TEXT NOT NULL,
      "clientId" TEXT NOT NULL,
      "name" TEXT NOT NULL,
      "inn" TEXT NOT NULL DEFAULT '',
      "legalAddress" TEXT NOT NULL DEFAULT '',
      "legalDetails" TEXT NOT NULL DEFAULT '',
      "sortOrder" INTEGER NOT NULL DEFAULT 0,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL,
      CONSTRAINT "ClientLegalEntity_pkey" PRIMARY KEY ("id")
    );
    INSERT INTO "ClientLegalEntity" ("id", "clientId", "name", "inn", "legalAddress", "legalDetails", "sortOrder", "createdAt", "updatedAt")
    SELECT 'cle_' || md5(c.id), c.id, c."companyName", c.inn, c."legalAddress", c."legalDetails", 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
    FROM "Client" c
    WHERE btrim(c.inn) <> '' OR btrim(c."legalAddress") <> '' OR btrim(c."legalDetails") <> '';
  END IF;

  IF to_regclass('public."ClientContact"') IS NULL THEN
    CREATE TABLE "ClientContact" (
      "id" TEXT NOT NULL,
      "clientId" TEXT NOT NULL,
      "name" TEXT NOT NULL DEFAULT '',
      "phone" TEXT NOT NULL DEFAULT '',
      "email" TEXT NOT NULL DEFAULT '',
      "sortOrder" INTEGER NOT NULL DEFAULT 0,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL,
      CONSTRAINT "ClientContact_pkey" PRIMARY KEY ("id")
    );
    INSERT INTO "ClientContact" ("id", "clientId", "name", "phone", "email", "sortOrder", "createdAt", "updatedAt")
    SELECT 'cct_' || md5(c.id), c.id, c."contactName", c.phone, c.email, 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
    FROM "Client" c
    WHERE btrim(c."contactName") <> '' OR btrim(c.phone) <> '' OR btrim(c.email) <> '';
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "QuoteShare" (
    "quoteId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "filters" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "QuoteShare_pkey" PRIMARY KEY ("quoteId")
);

CREATE TABLE IF NOT EXISTS "TimesheetExpenseEntry" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "quoteId" TEXT NOT NULL DEFAULT '',
    "taskAssigneeId" TEXT NOT NULL DEFAULT '',
    "amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "comment" TEXT NOT NULL DEFAULT '',
    "kind" TEXT NOT NULL DEFAULT 'EXPENSE',
    "cancelledAt" TIMESTAMP(3),
    "cancelComment" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TimesheetExpenseEntry_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "TimesheetExpenseEntry" ADD COLUMN IF NOT EXISTS "kind" TEXT NOT NULL DEFAULT 'EXPENSE';
ALTER TABLE "TimesheetExpenseEntry" ADD COLUMN IF NOT EXISTS "cancelledAt" TIMESTAMP(3);
ALTER TABLE "TimesheetExpenseEntry" ADD COLUMN IF NOT EXISTS "cancelComment" TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS "ClientAccount" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL DEFAULT '',
    "phone" TEXT NOT NULL DEFAULT '',
    "passwordHash" TEXT NOT NULL,
    "clientId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ClientAccount_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "QuoteRequest" (
    "id" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "eventWhen" TEXT NOT NULL DEFAULT '',
    "eventDate" TIMESTAMP(3),
    "eventEndDate" TIMESTAMP(3),
    "contact" TEXT NOT NULL DEFAULT '',
    "authorUserId" TEXT,
    "clientAccountId" TEXT,
    "seenAt" TIMESTAMP(3),
    "quoteId" TEXT,
    "calendarEntryId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "QuoteRequest_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "QuoteRequest" ADD COLUMN IF NOT EXISTS "eventEndDate" TIMESTAMP(3);

CREATE TABLE IF NOT EXISTS "QuoteRequestFile" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "storagePath" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "QuoteRequestFile_pkey" PRIMARY KEY ("id")
);

-- ---------------------------------------------------------------------------
-- @updatedAt is set by Prisma Client; ensure-schema created these columns
-- with a DB default that schema.prisma does not declare.
-- ---------------------------------------------------------------------------

ALTER TABLE "ClientContact" ALTER COLUMN "updatedAt" DROP DEFAULT;
ALTER TABLE "ClientLegalEntity" ALTER COLUMN "updatedAt" DROP DEFAULT;
ALTER TABLE "EquipmentUnit" ALTER COLUMN "updatedAt" DROP DEFAULT;
ALTER TABLE "Freelancer" ALTER COLUMN "updatedAt" DROP DEFAULT;
ALTER TABLE "FreelancerSpecialty" ALTER COLUMN "updatedAt" DROP DEFAULT;
ALTER TABLE "LegalEntity" ALTER COLUMN "updatedAt" DROP DEFAULT;
ALTER TABLE "LegalEntityBankAccount" ALTER COLUMN "updatedAt" DROP DEFAULT;
ALTER TABLE "Payout" ALTER COLUMN "updatedAt" DROP DEFAULT;
ALTER TABLE "PushSubscription" ALTER COLUMN "updatedAt" DROP DEFAULT;
ALTER TABLE "QuoteOwnerTimesheet" ALTER COLUMN "updatedAt" DROP DEFAULT;
ALTER TABLE "QuoteShare" ALTER COLUMN "updatedAt" DROP DEFAULT;
ALTER TABLE "TimesheetMonthClose" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- ---------------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS "ClientLegalEntity_clientId_idx" ON "ClientLegalEntity"("clientId");
CREATE INDEX IF NOT EXISTS "ClientLegalEntity_inn_idx" ON "ClientLegalEntity"("inn");
CREATE INDEX IF NOT EXISTS "ClientContact_clientId_idx" ON "ClientContact"("clientId");
CREATE UNIQUE INDEX IF NOT EXISTS "QuoteShare_token_key" ON "QuoteShare"("token");
CREATE INDEX IF NOT EXISTS "TimesheetExpenseEntry_userId_quoteId_idx" ON "TimesheetExpenseEntry"("userId", "quoteId");
CREATE INDEX IF NOT EXISTS "TimesheetExpenseEntry_userId_taskAssigneeId_idx" ON "TimesheetExpenseEntry"("userId", "taskAssigneeId");
CREATE UNIQUE INDEX IF NOT EXISTS "ClientAccount_email_key" ON "ClientAccount"("email");
CREATE INDEX IF NOT EXISTS "ClientAccount_clientId_idx" ON "ClientAccount"("clientId");
CREATE INDEX IF NOT EXISTS "QuoteRequest_createdAt_idx" ON "QuoteRequest"("createdAt");
CREATE INDEX IF NOT EXISTS "QuoteRequest_seenAt_idx" ON "QuoteRequest"("seenAt");
CREATE INDEX IF NOT EXISTS "QuoteRequest_authorUserId_idx" ON "QuoteRequest"("authorUserId");
CREATE INDEX IF NOT EXISTS "QuoteRequest_clientAccountId_idx" ON "QuoteRequest"("clientAccountId");
CREATE INDEX IF NOT EXISTS "QuoteRequestFile_requestId_idx" ON "QuoteRequestFile"("requestId");
CREATE INDEX IF NOT EXISTS "Quote_contactId_idx" ON "Quote"("contactId");
CREATE INDEX IF NOT EXISTS "QuoteComment_calendarEntryId_createdAt_idx" ON "QuoteComment"("calendarEntryId", "createdAt");
CREATE INDEX IF NOT EXISTS "QuoteComment_clientAccountId_idx" ON "QuoteComment"("clientAccountId");

-- ---------------------------------------------------------------------------
-- Foreign keys. SET NULL references are cleared first when they dangle
-- (that is what the key would have done on delete).
-- ---------------------------------------------------------------------------

UPDATE "Quote" q SET "contactId" = NULL
WHERE q."contactId" IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM "ClientContact" c WHERE c.id = q."contactId");
UPDATE "QuoteComment" m SET "clientAccountId" = NULL
WHERE m."clientAccountId" IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM "ClientAccount" a WHERE a.id = m."clientAccountId");
UPDATE "ClientAccount" a SET "clientId" = NULL
WHERE a."clientId" IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM "Client" c WHERE c.id = a."clientId");
UPDATE "QuoteRequest" r SET "authorUserId" = NULL
WHERE r."authorUserId" IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM "User" u WHERE u.id = r."authorUserId");
UPDATE "QuoteRequest" r SET "clientAccountId" = NULL
WHERE r."clientAccountId" IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM "ClientAccount" a WHERE a.id = r."clientAccountId");

SELECT pg_temp.crm_add_fk('ClientLegalEntity', 'ClientLegalEntity_clientId_fkey',
  'FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE');
SELECT pg_temp.crm_add_fk('ClientContact', 'ClientContact_clientId_fkey',
  'FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE');
SELECT pg_temp.crm_add_fk('Quote', 'Quote_contactId_fkey',
  'FOREIGN KEY ("contactId") REFERENCES "ClientContact"("id") ON DELETE SET NULL ON UPDATE CASCADE');
SELECT pg_temp.crm_add_fk('QuoteShare', 'QuoteShare_quoteId_fkey',
  'FOREIGN KEY ("quoteId") REFERENCES "Quote"("id") ON DELETE CASCADE ON UPDATE CASCADE');
SELECT pg_temp.crm_add_fk('QuoteComment', 'QuoteComment_calendarEntryId_fkey',
  'FOREIGN KEY ("calendarEntryId") REFERENCES "CalendarEntry"("id") ON DELETE CASCADE ON UPDATE CASCADE');
SELECT pg_temp.crm_add_fk('QuoteComment', 'QuoteComment_clientAccountId_fkey',
  'FOREIGN KEY ("clientAccountId") REFERENCES "ClientAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE');
SELECT pg_temp.crm_add_fk('ClientAccount', 'ClientAccount_clientId_fkey',
  'FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE SET NULL ON UPDATE CASCADE');
SELECT pg_temp.crm_add_fk('QuoteRequest', 'QuoteRequest_authorUserId_fkey',
  'FOREIGN KEY ("authorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE');
SELECT pg_temp.crm_add_fk('QuoteRequest', 'QuoteRequest_clientAccountId_fkey',
  'FOREIGN KEY ("clientAccountId") REFERENCES "ClientAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE');
SELECT pg_temp.crm_add_fk('QuoteRequestFile', 'QuoteRequestFile_requestId_fkey',
  'FOREIGN KEY ("requestId") REFERENCES "QuoteRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE');

-- ---------------------------------------------------------------------------
-- Data backfills (same statements ensure-schema runs; all no-ops when the
-- data is already in shape).
-- ---------------------------------------------------------------------------

UPDATE "User" SET "role" = 'ADMIN'
WHERE id = (SELECT id FROM "User" ORDER BY "createdAt" ASC, id ASC LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM "User" WHERE "role" = 'ADMIN');

UPDATE "User" AS u
SET "superAdmin" = true
WHERE NOT EXISTS (SELECT 1 FROM "User" WHERE "superAdmin" = true)
  AND u.id IN (
    SELECT candidate.id
    FROM "User" AS candidate
    CROSS JOIN LATERAL (
      SELECT id, "firstName", "lastName", "patronymic"
      FROM "User"
      WHERE role = 'ADMIN' AND active = true
      ORDER BY "createdAt" ASC
      LIMIT 1
    ) AS first
    WHERE candidate.role = 'ADMIN'
      AND candidate.active = true
      AND (
        candidate.id = first.id
        OR (
          btrim(first."lastName") <> ''
          AND candidate."firstName" = first."firstName"
          AND candidate."lastName" = first."lastName"
          AND candidate."patronymic" = first."patronymic"
        )
      )
  );

UPDATE "Quote" SET "completedAt" = "updatedAt"
WHERE "lifecycle" = 'COMPLETED' AND "completedAt" IS NULL;

INSERT INTO "AppSetting" ("key", "value") VALUES ('masterTimezone', 'Asia/Irkutsk')
ON CONFLICT ("key") DO NOTHING;

-- Catalog left with no active root categories while items are active
-- (broken import): reactivate the categories holding active items and the
-- non-equipment item kinds.
DO $$
BEGIN
  IF (
    (SELECT COUNT(*) FROM "CatalogCategory" WHERE active = true AND "parentId" IS NULL) = 0
    AND (SELECT COUNT(*) FROM "CatalogItem" WHERE active = true) > 0
  ) THEN
    UPDATE "CatalogCategory" AS c
    SET active = true
    WHERE c.active = false
      AND EXISTS (
        SELECT 1
        FROM "CatalogItem" i
        JOIN "CatalogCategory" ic ON ic.id = i."categoryId"
        WHERE i.active = true
          AND (ic.path = c.path OR starts_with(ic.path, c.path || '/'))
      );
    UPDATE "CatalogItem"
    SET active = true
    WHERE active = false
      AND "itemKind" IN ('SERVICE', 'CONSUMABLE', 'PERSONNEL', 'OTHER');
  END IF;
END $$;
