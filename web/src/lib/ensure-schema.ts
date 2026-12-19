import { prisma } from "@/lib/db";
import { DEFAULT_AGENCY_PERCENT } from "@/lib/calc-agency";
import { DEFAULT_CASHLESS_PERCENT } from "@/lib/pricing";
import { DEFAULT_TIMEZONE } from "@/lib/timezone";

/**
 * Idempotent ALTER TABLEs for prod drift (migrate history may claim
 * applied while columns are still missing).
 *
 * Safety net only: runs at most once per server process. New schema
 * changes belong in Prisma migrations (`web/prisma/migrations`), not here.
 * A failed run clears the memo so the next call can retry; per-statement
 * errors are logged and do not fail the run.
 */
let quoteSchemaReady: Promise<void> | null = null;

export function ensureQuoteSchemaColumns(force = false): Promise<void> {
  if (force) quoteSchemaReady = null;
  if (!quoteSchemaReady) {
    const run = applyQuoteSchemaColumns().catch((error) => {
      quoteSchemaReady = null;
      throw error;
    });
    quoteSchemaReady = run;
  }
  return quoteSchemaReady;
}

/** Prisma P2022: клиент запросил колонку, которой ещё нет в продовой базе. */
export function missingColumnError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = "code" in error ? String((error as { code: unknown }).code) : "";
  if (code === "P2022") return true;
  const message = "message" in error ? String((error as { message: unknown }).message) : "";
  return /column .+ does not exist/i.test(message);
}

/** Сначала догнать схему. Если колонки всё ещё нет — повторить ALTER и запрос. */
export async function withQuoteSchema<T>(run: () => Promise<T>): Promise<T> {
  await ensureQuoteSchemaColumns();
  try {
    return await run();
  } catch (error) {
    if (!missingColumnError(error)) throw error;
    await ensureQuoteSchemaColumns(true);
    return await run();
  }
}

async function applyQuoteSchemaColumns() {
  const statements = [
    `ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "canAccessPayments" BOOLEAN NOT NULL DEFAULT false`,
    `ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "canAccessCalculations" BOOLEAN NOT NULL DEFAULT false`,
    `ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "financeScopeOwners" "CatalogOwner"[] NOT NULL DEFAULT ARRAY[]::"CatalogOwner"[]`,
    `ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "payScopeStaff" BOOLEAN NOT NULL DEFAULT true`,
    `ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "payScopeManagers" BOOLEAN NOT NULL DEFAULT true`,
    `ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "eventColor" TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "superAdmin" BOOLEAN NOT NULL DEFAULT false`,
    `UPDATE "User" AS u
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
        )`,
    `ALTER TABLE "Quote" ADD COLUMN IF NOT EXISTS "mountDate" TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE "Quote" ADD COLUMN IF NOT EXISTS "mountDurationDays" INTEGER NOT NULL DEFAULT 1`,
    `ALTER TABLE "Quote" ADD COLUMN IF NOT EXISTS "demountDate" TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE "Quote" ADD COLUMN IF NOT EXISTS "demountDurationDays" INTEGER NOT NULL DEFAULT 1`,
    `ALTER TABLE "Quote" ADD COLUMN IF NOT EXISTS "requestContact" TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE "QuoteComment" ALTER COLUMN "body" SET DEFAULT ''`,
    `ALTER TABLE "QuoteComment" ADD COLUMN IF NOT EXISTS "imagePath" TEXT`,
    `ALTER TABLE "QuoteComment" ADD COLUMN IF NOT EXISTS "imageMime" TEXT`,
    `ALTER TABLE "QuoteComment" ADD COLUMN IF NOT EXISTS "imageName" TEXT`,
    `ALTER TABLE "QuoteComment" ADD COLUMN IF NOT EXISTS "filePurged" BOOLEAN NOT NULL DEFAULT false`,
    `ALTER TABLE "Client" ADD COLUMN IF NOT EXISTS "eventChat" BOOLEAN NOT NULL DEFAULT false`,
    `ALTER TABLE "Quote" ADD COLUMN IF NOT EXISTS "completedAt" TIMESTAMP(3)`,
    `UPDATE "Quote" SET "completedAt" = "updatedAt" WHERE "lifecycle" = 'COMPLETED' AND "completedAt" IS NULL`,
    `ALTER TABLE "QuoteComment" ALTER COLUMN "authorId" DROP NOT NULL`,
    `ALTER TABLE "QuoteComment" ADD COLUMN IF NOT EXISTS "clientAccountId" TEXT`,
    `CREATE INDEX IF NOT EXISTS "QuoteComment_clientAccountId_idx" ON "QuoteComment"("clientAccountId")`,
    `ALTER TABLE "QuoteComment" ALTER COLUMN "quoteId" DROP NOT NULL`,
    `ALTER TABLE "QuoteComment" ADD COLUMN IF NOT EXISTS "calendarEntryId" TEXT`,
    `CREATE INDEX IF NOT EXISTS "QuoteComment_calendarEntryId_createdAt_idx" ON "QuoteComment"("calendarEntryId", "createdAt")`,
    `DO $$ BEGIN ALTER TABLE "QuoteComment" ADD CONSTRAINT "QuoteComment_calendarEntryId_fkey" FOREIGN KEY ("calendarEntryId") REFERENCES "CalendarEntry"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
    `ALTER TABLE "QuoteAssignment" ALTER COLUMN "userId" DROP NOT NULL`,
    `ALTER TABLE "QuoteAssignment" ADD COLUMN IF NOT EXISTS "isFreelancer" BOOLEAN NOT NULL DEFAULT false`,
    `ALTER TABLE "QuoteAssignment" ADD COLUMN IF NOT EXISTS "freelancerName" TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE "QuoteAssignment" ADD COLUMN IF NOT EXISTS "owners" "CatalogOwner"[] DEFAULT ARRAY[]::"CatalogOwner"[]`,
    `DO $$ BEGIN CREATE TYPE "CalendarEntryKind" AS ENUM ('RENTAL', 'TASK', 'DAY_OFF'); EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
    `CREATE TABLE IF NOT EXISTS "CalendarEntry" (
      "id" TEXT NOT NULL,
      "kind" "CalendarEntryKind" NOT NULL,
      "date" DATE NOT NULL,
      "title" TEXT NOT NULL DEFAULT '',
      "note" TEXT NOT NULL DEFAULT '',
      "startTime" TEXT,
      "endTime" TEXT,
      "responsibleUserId" TEXT,
      "createdById" TEXT NOT NULL,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "CalendarEntry_pkey" PRIMARY KEY ("id")
    )`,
    `CREATE TABLE IF NOT EXISTS "CalendarEntryLine" (
      "id" TEXT NOT NULL,
      "entryId" TEXT NOT NULL,
      "catalogItemId" TEXT NOT NULL,
      "qty" DOUBLE PRECISION NOT NULL DEFAULT 1,
      CONSTRAINT "CalendarEntryLine_pkey" PRIMARY KEY ("id")
    )`,
    `CREATE TABLE IF NOT EXISTS "CalendarEntryAssignee" (
      "id" TEXT NOT NULL,
      "entryId" TEXT NOT NULL,
      "userId" TEXT NOT NULL,
      CONSTRAINT "CalendarEntryAssignee_pkey" PRIMARY KEY ("id")
    )`,
    `ALTER TABLE "CatalogItem" ADD COLUMN IF NOT EXISTS "equipmentCode" INTEGER`,
    `CREATE TABLE IF NOT EXISTS "EquipmentUnit" (
      "id" TEXT NOT NULL,
      "catalogItemId" TEXT NOT NULL,
      "unitNumber" INTEGER NOT NULL,
      "qrToken" TEXT NOT NULL,
      "label" TEXT,
      "active" BOOLEAN NOT NULL DEFAULT true,
      "inRepair" BOOLEAN NOT NULL DEFAULT false,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "EquipmentUnit_pkey" PRIMARY KEY ("id")
    )`,
    `ALTER TABLE "EquipmentUnit" ADD COLUMN IF NOT EXISTS "inRepair" BOOLEAN NOT NULL DEFAULT false`,
    `ALTER TABLE "EquipmentUnit" ADD COLUMN IF NOT EXISTS "writeOffReason" TEXT`,
    `ALTER TABLE "EquipmentUnit" ADD COLUMN IF NOT EXISTS "writeOffComment" TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE "EquipmentUnit" ADD COLUMN IF NOT EXISTS "writeOffAt" TIMESTAMP(3)`,
    `ALTER TABLE "EquipmentUnit" ADD COLUMN IF NOT EXISTS "owner" "CatalogOwner"`,
    `CREATE INDEX IF NOT EXISTS "EquipmentUnit_owner_idx" ON "EquipmentUnit"("owner")`,
    `CREATE TABLE IF NOT EXISTS "EquipmentDocument" (
      "id" TEXT NOT NULL,
      "catalogItemId" TEXT NOT NULL,
      "uploaderId" TEXT NOT NULL,
      "filename" TEXT NOT NULL,
      "mimeType" TEXT NOT NULL,
      "size" INTEGER NOT NULL,
      "storagePath" TEXT NOT NULL,
      "description" TEXT,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "EquipmentDocument_pkey" PRIMARY KEY ("id")
    )`,
    `DO $$ BEGIN CREATE TYPE "EquipmentRepairStatus" AS ENUM ('OPEN', 'CLOSED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
    `CREATE TABLE IF NOT EXISTS "EquipmentRepair" (
      "id" TEXT NOT NULL,
      "unitId" TEXT NOT NULL,
      "status" "EquipmentRepairStatus" NOT NULL DEFAULT 'OPEN',
      "faultType" TEXT NOT NULL,
      "comment" TEXT NOT NULL DEFAULT '',
      "reportedById" TEXT NOT NULL,
      "reportedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "resolutionComment" TEXT NOT NULL DEFAULT '',
      "resolvedAt" TIMESTAMP(3),
      "resolvedById" TEXT,
      CONSTRAINT "EquipmentRepair_pkey" PRIMARY KEY ("id")
    )`,
    `ALTER TABLE "EquipmentRepair" ADD COLUMN IF NOT EXISTS "resolutionComment" TEXT NOT NULL DEFAULT ''`,
    `CREATE TABLE IF NOT EXISTS "EquipmentRepairPhoto" (
      "id" TEXT NOT NULL,
      "repairId" TEXT NOT NULL,
      "filename" TEXT NOT NULL,
      "mimeType" TEXT NOT NULL,
      "size" INTEGER NOT NULL,
      "storagePath" TEXT NOT NULL,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "EquipmentRepairPhoto_pkey" PRIMARY KEY ("id")
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "EquipmentUnit_qrToken_key" ON "EquipmentUnit"("qrToken")`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "EquipmentUnit_catalogItemId_unitNumber_key" ON "EquipmentUnit"("catalogItemId", "unitNumber")`,
    `CREATE INDEX IF NOT EXISTS "EquipmentUnit_inRepair_idx" ON "EquipmentUnit"("inRepair")`,
    `ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "agencyPercent" DOUBLE PRECISION NOT NULL DEFAULT ${DEFAULT_AGENCY_PERCENT}`,
    `ALTER TABLE "Quote" ADD COLUMN IF NOT EXISTS "cashlessPercent" DOUBLE PRECISION NOT NULL DEFAULT ${DEFAULT_CASHLESS_PERCENT}`,
    `ALTER TABLE "QuoteTemplate" ADD COLUMN IF NOT EXISTS "cashlessPercent" DOUBLE PRECISION NOT NULL DEFAULT ${DEFAULT_CASHLESS_PERCENT}`,
    `ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'ADMIN'`,
    `UPDATE "User" SET "role" = 'ADMIN' WHERE id = (SELECT id FROM "User" ORDER BY "createdAt" ASC, id ASC LIMIT 1) AND NOT EXISTS (SELECT 1 FROM "User" WHERE "role" = 'ADMIN')`,
    `ALTER TABLE "QuoteZone" ADD COLUMN IF NOT EXISTS "active" BOOLEAN NOT NULL DEFAULT true`,
    `ALTER TABLE "QuoteZone" ADD COLUMN IF NOT EXISTS "workingDayIndexes" INTEGER[] NOT NULL DEFAULT ARRAY[]::INTEGER[]`,
    `ALTER TABLE "QuoteZone" ADD COLUMN IF NOT EXISTS "pricing" JSONB NOT NULL DEFAULT '{}'::jsonb`,
    `CREATE TABLE IF NOT EXISTS "QuoteSnapshot" (
      "id" TEXT NOT NULL,
      "quoteId" TEXT NOT NULL,
      "title" TEXT NOT NULL DEFAULT '',
      "payload" JSONB NOT NULL,
      "createdById" TEXT,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "QuoteSnapshot_pkey" PRIMARY KEY ("id")
    )`,
    `CREATE TABLE IF NOT EXISTS "QuoteAuditEvent" (
      "id" TEXT NOT NULL,
      "quoteId" TEXT NOT NULL,
      "actorId" TEXT,
      "action" TEXT NOT NULL,
      "summary" TEXT NOT NULL,
      "diff" JSONB,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "QuoteAuditEvent_pkey" PRIMARY KEY ("id")
    )`,
    `CREATE TABLE IF NOT EXISTS "SpecRevision" (
      "id" TEXT NOT NULL,
      "quoteId" TEXT NOT NULL,
      "title" TEXT NOT NULL DEFAULT '',
      "lines" JSONB NOT NULL,
      "note" TEXT,
      "createdById" TEXT,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "SpecRevision_pkey" PRIMARY KEY ("id")
    )`,
    `ALTER TABLE "QuoteSnapshot" ADD COLUMN IF NOT EXISTS "title" TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE "SpecRevision" ADD COLUMN IF NOT EXISTS "title" TEXT NOT NULL DEFAULT ''`,
    `CREATE INDEX IF NOT EXISTS "QuoteSnapshot_quoteId_createdAt_idx" ON "QuoteSnapshot"("quoteId", "createdAt")`,
    `CREATE INDEX IF NOT EXISTS "QuoteSnapshot_createdById_idx" ON "QuoteSnapshot"("createdById")`,
    `CREATE INDEX IF NOT EXISTS "QuoteAuditEvent_quoteId_createdAt_idx" ON "QuoteAuditEvent"("quoteId", "createdAt")`,
    `CREATE INDEX IF NOT EXISTS "QuoteAuditEvent_actorId_idx" ON "QuoteAuditEvent"("actorId")`,
    `CREATE INDEX IF NOT EXISTS "SpecRevision_quoteId_createdAt_idx" ON "SpecRevision"("quoteId", "createdAt")`,
    `CREATE INDEX IF NOT EXISTS "SpecRevision_createdById_idx" ON "SpecRevision"("createdById")`,
    `ALTER TABLE "CatalogItem" ADD COLUMN IF NOT EXISTS "costPrice" DOUBLE PRECISION`,
    `ALTER TABLE "CatalogItem" ADD COLUMN IF NOT EXISTS "montageCost" DOUBLE PRECISION NOT NULL DEFAULT 0`,
    `ALTER TABLE "CatalogItem" ADD COLUMN IF NOT EXISTS "formsMontageTotal" BOOLEAN NOT NULL DEFAULT false`,
    `ALTER TABLE "CatalogItem" ADD COLUMN IF NOT EXISTS "showInCatalog" BOOLEAN NOT NULL DEFAULT true`,
    `CREATE INDEX IF NOT EXISTS "CatalogItem_showInCatalog_idx" ON "CatalogItem"("showInCatalog")`,
    `ALTER TABLE "Kit" ADD COLUMN IF NOT EXISTS "showInCatalog" BOOLEAN NOT NULL DEFAULT false`,
    `CREATE INDEX IF NOT EXISTS "Kit_showInCatalog_idx" ON "Kit"("showInCatalog")`,
    `ALTER TABLE "QuoteCalcLineOverride" ADD COLUMN IF NOT EXISTS "costOverride" DOUBLE PRECISION`,
    `DO $$ BEGIN CREATE TYPE "AssignmentKind" AS ENUM ('EVENT', 'MOUNT'); EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
    `ALTER TABLE "QuoteAssignment" ADD COLUMN IF NOT EXISTS "kind" "AssignmentKind" NOT NULL DEFAULT 'EVENT'`,
    `DROP INDEX IF EXISTS "QuoteAssignment_quoteId_userId_specialtyId_key"`,
    `CREATE INDEX IF NOT EXISTS "QuoteAssignment_quoteId_kind_idx" ON "QuoteAssignment"("quoteId", "kind")`,
    `ALTER TABLE "QuoteAssignment" ADD COLUMN IF NOT EXISTS "dayIndex" INTEGER`,
    `CREATE INDEX IF NOT EXISTS "QuoteAssignment_quoteId_kind_dayIndex_idx" ON "QuoteAssignment"("quoteId", "kind", "dayIndex")`,
    `DROP INDEX IF EXISTS "QuoteAssignment_filled_quote_user_spec_kind_key"`,
    `DROP INDEX IF EXISTS "QuoteAssignment_filled_quote_user_spec_kind_day_key"`,
    `DROP INDEX IF EXISTS "QuoteAssignment_filled_quote_user_spec_kind_alldays_key"`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "QuoteAssignment_filled_quote_user_spec_kind_zone_day_key" ON "QuoteAssignment" ("quoteId", "userId", "specialtyId", "kind", "dayIndex", (COALESCE("zoneId", ''))) WHERE "userId" IS NOT NULL AND "dayIndex" IS NOT NULL`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "QuoteAssignment_filled_quote_user_spec_kind_zone_alldays_key" ON "QuoteAssignment" ("quoteId", "userId", "specialtyId", "kind", (COALESCE("zoneId", ''))) WHERE "userId" IS NOT NULL AND "dayIndex" IS NULL`,
    `ALTER TABLE "Quote" ADD COLUMN IF NOT EXISTS "assignmentImportWatermark" JSONB NOT NULL DEFAULT '{}'::jsonb`,
    `ALTER TABLE "Quote" ADD COLUMN IF NOT EXISTS "estimateDisclaimer" TEXT NOT NULL DEFAULT ''`,
    `CREATE TABLE IF NOT EXISTS "QuoteShare" (
      "quoteId" TEXT NOT NULL,
      "token" TEXT NOT NULL,
      "filters" JSONB NOT NULL,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "QuoteShare_pkey" PRIMARY KEY ("quoteId")
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "QuoteShare_token_key" ON "QuoteShare"("token")`,
    `DO $$ BEGIN ALTER TABLE "QuoteShare" ADD CONSTRAINT "QuoteShare_quoteId_fkey" FOREIGN KEY ("quoteId") REFERENCES "Quote"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
    `ALTER TABLE "Quote" ADD COLUMN IF NOT EXISTS "calendarOwners" "CatalogOwner"[] DEFAULT ARRAY[]::"CatalogOwner"[]`,
    `ALTER TABLE "Quote" ADD COLUMN IF NOT EXISTS "eventColor" TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE "QuoteAssignment" ADD COLUMN IF NOT EXISTS "onMount" BOOLEAN NOT NULL DEFAULT true`,
    `ALTER TABLE "QuoteAssignment" ADD COLUMN IF NOT EXISTS "onDemount" BOOLEAN NOT NULL DEFAULT true`,
    `ALTER TABLE "QuoteAssignment" ADD COLUMN IF NOT EXISTS "demontageAmount" DOUBLE PRECISION NOT NULL DEFAULT 0`,
    `ALTER TABLE "QuoteAssignment" ADD COLUMN IF NOT EXISTS "fuelAmount" DOUBLE PRECISION NOT NULL DEFAULT 0`,
    `ALTER TABLE "QuoteAssignment" ADD COLUMN IF NOT EXISTS "payCoef" DOUBLE PRECISION`,
    `ALTER TABLE "QuoteAssignment" ADD COLUMN IF NOT EXISTS "zoneId" TEXT`,
    `CREATE INDEX IF NOT EXISTS "QuoteAssignment_zoneId_idx" ON "QuoteAssignment"("zoneId")`,
    `DO $$ BEGIN
      ALTER TABLE "QuoteAssignment"
        ADD CONSTRAINT "QuoteAssignment_zoneId_fkey"
        FOREIGN KEY ("zoneId") REFERENCES "QuoteZone"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END $$`,
    `ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'MOUNT_CONFIRMED'`,
    `CREATE TABLE IF NOT EXISTS "LegalEntity" (
      "id" TEXT NOT NULL,
      "shortName" TEXT NOT NULL,
      "fullName" TEXT NOT NULL DEFAULT '',
      "inn" TEXT NOT NULL,
      "ogrnip" TEXT NOT NULL DEFAULT '',
      "legalAddress" TEXT NOT NULL DEFAULT '',
      "actualAddress" TEXT NOT NULL DEFAULT '',
      "phone" TEXT NOT NULL DEFAULT '',
      "email" TEXT NOT NULL DEFAULT '',
      "catalogOwner" "CatalogOwner",
      "signatoryName" TEXT NOT NULL DEFAULT '',
      "sealPath" TEXT,
      "signaturePath" TEXT,
      "active" BOOLEAN NOT NULL DEFAULT true,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "LegalEntity_pkey" PRIMARY KEY ("id")
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "LegalEntity_inn_key" ON "LegalEntity"("inn")`,
    `CREATE INDEX IF NOT EXISTS "LegalEntity_catalogOwner_idx" ON "LegalEntity"("catalogOwner")`,
    `CREATE INDEX IF NOT EXISTS "LegalEntity_active_idx" ON "LegalEntity"("active")`,
    `CREATE TABLE IF NOT EXISTS "LegalEntityBankAccount" (
      "id" TEXT NOT NULL,
      "legalEntityId" TEXT NOT NULL,
      "label" TEXT NOT NULL DEFAULT '',
      "bankName" TEXT NOT NULL DEFAULT '',
      "account" TEXT NOT NULL,
      "corrAccount" TEXT NOT NULL DEFAULT '',
      "bik" TEXT NOT NULL DEFAULT '',
      "isDefault" BOOLEAN NOT NULL DEFAULT false,
      "sortOrder" INTEGER NOT NULL DEFAULT 0,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "LegalEntityBankAccount_pkey" PRIMARY KEY ("id")
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "LegalEntityBankAccount_legalEntityId_account_key" ON "LegalEntityBankAccount"("legalEntityId", "account")`,
    `CREATE INDEX IF NOT EXISTS "LegalEntityBankAccount_legalEntityId_idx" ON "LegalEntityBankAccount"("legalEntityId")`,
    `DO $$ BEGIN ALTER TABLE "LegalEntityBankAccount" ADD CONSTRAINT "LegalEntityBankAccount_legalEntityId_fkey" FOREIGN KEY ("legalEntityId") REFERENCES "LegalEntity"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
    `DO $$ BEGIN CREATE TYPE "WeatherPlace" AS ENUM ('IRKUTSK', 'IRKUTSK_OBLAST'); EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
    `ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'TASK_OPEN'`,
    `ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "timezone" TEXT NOT NULL DEFAULT '${DEFAULT_TIMEZONE}'`,
    `ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "weatherPlace" "WeatherPlace" NOT NULL DEFAULT 'IRKUTSK'`,
    `ALTER TABLE "CalendarEntry" ADD COLUMN IF NOT EXISTS "completedAt" TIMESTAMP(3)`,
    `ALTER TABLE "CalendarEntry" ADD COLUMN IF NOT EXISTS "completedById" TEXT`,
    `ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "calendarEntryId" TEXT`,
    `CREATE TABLE IF NOT EXISTS "AppSetting" (
      "key" TEXT NOT NULL,
      "value" TEXT NOT NULL,
      CONSTRAINT "AppSetting_pkey" PRIMARY KEY ("key")
    )`,
    `INSERT INTO "AppSetting" ("key", "value") VALUES ('masterTimezone', '${DEFAULT_TIMEZONE}') ON CONFLICT ("key") DO NOTHING`,
    `CREATE INDEX IF NOT EXISTS "CalendarEntry_completedById_idx" ON "CalendarEntry"("completedById")`,
    `CREATE INDEX IF NOT EXISTS "Notification_calendarEntryId_idx" ON "Notification"("calendarEntryId")`,
    `DO $$ BEGIN ALTER TABLE "CalendarEntry" ADD CONSTRAINT "CalendarEntry_completedById_fkey" FOREIGN KEY ("completedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
    `DO $$ BEGIN ALTER TABLE "Notification" ADD CONSTRAINT "Notification_calendarEntryId_fkey" FOREIGN KEY ("calendarEntryId") REFERENCES "CalendarEntry"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
    `ALTER TABLE "Specialty" ADD COLUMN IF NOT EXISTS "description" TEXT NOT NULL DEFAULT ''`,
    `CREATE TABLE IF NOT EXISTS "SpecialtyCatalogItem" (
      "id" TEXT NOT NULL,
      "specialtyId" TEXT NOT NULL,
      "catalogItemId" TEXT NOT NULL,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "SpecialtyCatalogItem_pkey" PRIMARY KEY ("id")
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "SpecialtyCatalogItem_catalogItemId_key" ON "SpecialtyCatalogItem"("catalogItemId")`,
    `CREATE INDEX IF NOT EXISTS "SpecialtyCatalogItem_specialtyId_idx" ON "SpecialtyCatalogItem"("specialtyId")`,
    `DO $$ BEGIN ALTER TABLE "SpecialtyCatalogItem" ADD CONSTRAINT "SpecialtyCatalogItem_specialtyId_fkey" FOREIGN KEY ("specialtyId") REFERENCES "Specialty"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
    `DO $$ BEGIN ALTER TABLE "SpecialtyCatalogItem" ADD CONSTRAINT "SpecialtyCatalogItem_catalogItemId_fkey" FOREIGN KEY ("catalogItemId") REFERENCES "CatalogItem"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
    `DO $$ BEGIN IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'Specialty' AND column_name = 'catalogItemId') THEN INSERT INTO "SpecialtyCatalogItem" ("id", "specialtyId", "catalogItemId", "createdAt") SELECT 'sci_' || s."id", s."id", s."catalogItemId", CURRENT_TIMESTAMP FROM "Specialty" s WHERE s."catalogItemId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "SpecialtyCatalogItem" x WHERE x."catalogItemId" = s."catalogItemId"); ALTER TABLE "Specialty" DROP CONSTRAINT IF EXISTS "Specialty_catalogItemId_fkey"; DROP INDEX IF EXISTS "Specialty_catalogItemId_key"; ALTER TABLE "Specialty" DROP COLUMN IF EXISTS "catalogItemId"; END IF; END $$`,
    `ALTER TABLE "QuoteAttachment" ADD COLUMN IF NOT EXISTS "invoiceSent" BOOLEAN NOT NULL DEFAULT false`,
    `ALTER TABLE "CalendarEntry" ADD COLUMN IF NOT EXISTS "clientId" TEXT`,
    `CREATE INDEX IF NOT EXISTS "CalendarEntry_clientId_idx" ON "CalendarEntry"("clientId")`,
    `DO $$ BEGIN ALTER TABLE "CalendarEntry" ADD CONSTRAINT "CalendarEntry_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
    `ALTER TABLE "CalendarEntry" ADD COLUMN IF NOT EXISTS "durationDays" INTEGER NOT NULL DEFAULT 1`,
    `ALTER TABLE "CalendarEntry" ADD COLUMN IF NOT EXISTS "endDate" DATE`,
    `UPDATE "CalendarEntry" SET "endDate" = "date" WHERE "endDate" IS NULL`,
    `ALTER TABLE "CalendarEntry" ALTER COLUMN "endDate" SET NOT NULL`,
    `CREATE INDEX IF NOT EXISTS "CalendarEntry_endDate_idx" ON "CalendarEntry"("endDate")`,
    `CREATE TABLE IF NOT EXISTS "Freelancer" (
      "id" TEXT NOT NULL,
      "name" TEXT NOT NULL,
      "comment" TEXT NOT NULL DEFAULT '',
      "active" BOOLEAN NOT NULL DEFAULT true,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "Freelancer_pkey" PRIMARY KEY ("id")
    )`,
    `CREATE INDEX IF NOT EXISTS "Freelancer_name_idx" ON "Freelancer"("name")`,
    `CREATE INDEX IF NOT EXISTS "Freelancer_active_idx" ON "Freelancer"("active")`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "Freelancer_name_lower_key" ON "Freelancer"(lower(btrim("name")))`,
    `CREATE TABLE IF NOT EXISTS "FreelancerSpecialty" (
      "id" TEXT NOT NULL,
      "freelancerId" TEXT NOT NULL,
      "specialtyId" TEXT NOT NULL,
      "hourlyRate" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "shiftRate" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "FreelancerSpecialty_pkey" PRIMARY KEY ("id")
    )`,
    `CREATE INDEX IF NOT EXISTS "FreelancerSpecialty_specialtyId_idx" ON "FreelancerSpecialty"("specialtyId")`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "FreelancerSpecialty_freelancerId_specialtyId_key" ON "FreelancerSpecialty"("freelancerId", "specialtyId")`,
    `DO $$ BEGIN ALTER TABLE "FreelancerSpecialty" ADD CONSTRAINT "FreelancerSpecialty_freelancerId_fkey" FOREIGN KEY ("freelancerId") REFERENCES "Freelancer"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
    `DO $$ BEGIN ALTER TABLE "FreelancerSpecialty" ADD CONSTRAINT "FreelancerSpecialty_specialtyId_fkey" FOREIGN KEY ("specialtyId") REFERENCES "Specialty"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
    `DO $$ BEGIN CREATE TYPE "PayoutKind" AS ENUM ('STAFF_MONTH', 'FREELANCER_EVENT'); EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
    `ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "canAccessPayments" BOOLEAN NOT NULL DEFAULT false`,
    `ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "canAccessCalculations" BOOLEAN NOT NULL DEFAULT false`,
    `ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "financeScopeOwners" "CatalogOwner"[] NOT NULL DEFAULT ARRAY[]::"CatalogOwner"[]`,
    `ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "payScopeStaff" BOOLEAN NOT NULL DEFAULT true`,
    `ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "payScopeManagers" BOOLEAN NOT NULL DEFAULT true`,
    `ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "superAdmin" BOOLEAN NOT NULL DEFAULT false`,
    `CREATE TABLE IF NOT EXISTS "Payout" (
      "id" TEXT NOT NULL,
      "sourceKey" TEXT NOT NULL,
      "kind" "PayoutKind" NOT NULL,
      "periodYm" TEXT NOT NULL,
      "userId" TEXT,
      "assignmentId" TEXT,
      "quoteId" TEXT,
      "payeeName" TEXT NOT NULL,
      "amount" DOUBLE PRECISION NOT NULL,
      "breakdown" JSONB,
      "paid" BOOLEAN NOT NULL DEFAULT false,
      "paidAt" TIMESTAMP(3),
      "paidById" TEXT,
      "voided" BOOLEAN NOT NULL DEFAULT false,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "Payout_pkey" PRIMARY KEY ("id")
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "Payout_sourceKey_key" ON "Payout"("sourceKey")`,
    `CREATE INDEX IF NOT EXISTS "Payout_userId_paid_idx" ON "Payout"("userId", "paid")`,
    `CREATE INDEX IF NOT EXISTS "Payout_kind_paid_idx" ON "Payout"("kind", "paid")`,
    `CREATE INDEX IF NOT EXISTS "Payout_periodYm_idx" ON "Payout"("periodYm")`,
    `CREATE INDEX IF NOT EXISTS "Payout_paidAt_idx" ON "Payout"("paidAt")`,
    `DO $$ BEGIN ALTER TABLE "Payout" ADD CONSTRAINT "Payout_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
    `DO $$ BEGIN ALTER TABLE "Payout" ADD CONSTRAINT "Payout_paidById_fkey" FOREIGN KEY ("paidById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
    `DO $$
BEGIN
  IF to_regclass('public."CatalogCategory"') IS NULL
     OR to_regclass('public."CatalogItem"') IS NULL THEN
    RETURN;
  END IF;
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
END $$`,
    `CREATE TABLE IF NOT EXISTS "ClientLegalEntity" (
      "id" TEXT NOT NULL,
      "clientId" TEXT NOT NULL,
      "name" TEXT NOT NULL,
      "inn" TEXT NOT NULL DEFAULT '',
      "legalAddress" TEXT NOT NULL DEFAULT '',
      "legalDetails" TEXT NOT NULL DEFAULT '',
      "sortOrder" INTEGER NOT NULL DEFAULT 0,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "ClientLegalEntity_pkey" PRIMARY KEY ("id")
    )`,
    `CREATE INDEX IF NOT EXISTS "ClientLegalEntity_clientId_idx" ON "ClientLegalEntity"("clientId")`,
    `CREATE INDEX IF NOT EXISTS "ClientLegalEntity_inn_idx" ON "ClientLegalEntity"("inn")`,
    `DO $$ BEGIN ALTER TABLE "ClientLegalEntity" ADD CONSTRAINT "ClientLegalEntity_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
    `INSERT INTO "ClientLegalEntity" ("id", "clientId", "name", "inn", "legalAddress", "legalDetails", "sortOrder", "createdAt", "updatedAt")
     SELECT 'cle_' || md5(c.id), c.id, c."companyName", c.inn, c."legalAddress", c."legalDetails", 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
     FROM "Client" c
     WHERE NOT EXISTS (SELECT 1 FROM "ClientLegalEntity" e WHERE e."clientId" = c.id)
       AND (btrim(c.inn) <> '' OR btrim(c."legalAddress") <> '' OR btrim(c."legalDetails") <> '')`,
    `CREATE TABLE IF NOT EXISTS "ClientContact" (
      "id" TEXT NOT NULL,
      "clientId" TEXT NOT NULL,
      "name" TEXT NOT NULL DEFAULT '',
      "phone" TEXT NOT NULL DEFAULT '',
      "email" TEXT NOT NULL DEFAULT '',
      "sortOrder" INTEGER NOT NULL DEFAULT 0,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "ClientContact_pkey" PRIMARY KEY ("id")
    )`,
    `CREATE INDEX IF NOT EXISTS "ClientContact_clientId_idx" ON "ClientContact"("clientId")`,
    `DO $$ BEGIN ALTER TABLE "ClientContact" ADD CONSTRAINT "ClientContact_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
    `INSERT INTO "ClientContact" ("id", "clientId", "name", "phone", "email", "sortOrder", "createdAt", "updatedAt")
     SELECT 'cct_' || md5(c.id), c.id, c."contactName", c.phone, c.email, 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
     FROM "Client" c
     WHERE NOT EXISTS (SELECT 1 FROM "ClientContact" k WHERE k."clientId" = c.id)
       AND (btrim(c."contactName") <> '' OR btrim(c.phone) <> '' OR btrim(c.email) <> '')`,
    `ALTER TABLE "Quote" ADD COLUMN IF NOT EXISTS "contactId" TEXT`,
    `CREATE INDEX IF NOT EXISTS "Quote_contactId_idx" ON "Quote"("contactId")`,
    `DO $$ BEGIN ALTER TABLE "Quote" ADD CONSTRAINT "Quote_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "ClientContact"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
    `DO $$ BEGIN CREATE TYPE "ExpensePayeeKind" AS ENUM ('NONE', 'RENTAL', 'COMPENSATION'); EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
    `ALTER TYPE "PayoutKind" ADD VALUE IF NOT EXISTS 'EVENT_EXPENSE'`,
    `ALTER TABLE "Payout" ADD COLUMN IF NOT EXISTS "voided" BOOLEAN NOT NULL DEFAULT false`,
    `ALTER TABLE "QuoteAssignment" ADD COLUMN IF NOT EXISTS "employeeNote" TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE "QuoteExtraExpense" ADD COLUMN IF NOT EXISTS "payeeKind" "ExpensePayeeKind" NOT NULL DEFAULT 'NONE'`,
    `ALTER TABLE "QuoteExtraExpense" ADD COLUMN IF NOT EXISTS "userId" TEXT`,
    `CREATE INDEX IF NOT EXISTS "QuoteExtraExpense_userId_idx" ON "QuoteExtraExpense"("userId")`,
    `DO $$ BEGIN ALTER TABLE "QuoteExtraExpense" ADD CONSTRAINT "QuoteExtraExpense_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
    `ALTER TABLE "QuoteAssignment" ADD COLUMN IF NOT EXISTS "employeeReport" TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE "QuoteAssignment" ADD COLUMN IF NOT EXISTS "montageRequest" DOUBLE PRECISION NOT NULL DEFAULT 0`,
    `ALTER TABLE "QuoteAssignment" ADD COLUMN IF NOT EXISTS "timesheetSeenAt" TIMESTAMP(3)`,
    `CREATE TABLE IF NOT EXISTS "TimesheetMonthClose" (
      "id" TEXT NOT NULL,
      "userId" TEXT NOT NULL,
      "periodYm" TEXT NOT NULL,
      "paidAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "debtAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "advanceAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "bonusAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "taskPayAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "penaltyAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "closedAt" TIMESTAMP(3),
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "TimesheetMonthClose_pkey" PRIMARY KEY ("id")
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "TimesheetMonthClose_userId_periodYm_key" ON "TimesheetMonthClose"("userId", "periodYm")`,
    `CREATE INDEX IF NOT EXISTS "TimesheetMonthClose_userId_idx" ON "TimesheetMonthClose"("userId")`,
    `DO $$ BEGIN ALTER TABLE "TimesheetMonthClose" ADD CONSTRAINT "TimesheetMonthClose_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
    `CREATE TABLE IF NOT EXISTS "TimesheetAdvance" (
      "id" TEXT NOT NULL,
      "userId" TEXT NOT NULL,
      "amount" DOUBLE PRECISION NOT NULL,
      "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "TimesheetAdvance_pkey" PRIMARY KEY ("id")
    )`,
    `CREATE INDEX IF NOT EXISTS "TimesheetAdvance_userId_issuedAt_idx" ON "TimesheetAdvance"("userId", "issuedAt")`,
    `DO $$ BEGIN ALTER TABLE "TimesheetAdvance" ADD CONSTRAINT "TimesheetAdvance_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
    `ALTER TABLE "TimesheetMonthClose" ADD COLUMN IF NOT EXISTS "penaltyAmount" DOUBLE PRECISION NOT NULL DEFAULT 0`,
    `ALTER TABLE "TimesheetMonthClose" ADD COLUMN IF NOT EXISTS "importedSalary" DOUBLE PRECISION`,
    `ALTER TABLE "TimesheetMonthClose" ADD COLUMN IF NOT EXISTS "managerNote" TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE "TimesheetAdvance" ADD COLUMN IF NOT EXISTS "kind" TEXT NOT NULL DEFAULT 'ADVANCE'`,
    `ALTER TABLE "CalendarEntryAssignee" ADD COLUMN IF NOT EXISTS "payoutAmount" DOUBLE PRECISION NOT NULL DEFAULT 0`,
    `ALTER TABLE "CalendarEntryAssignee" ADD COLUMN IF NOT EXISTS "rentalAmount" DOUBLE PRECISION NOT NULL DEFAULT 0`,
    `ALTER TABLE "CalendarEntryAssignee" ADD COLUMN IF NOT EXISTS "rentalComment" TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE "CalendarEntryAssignee" ADD COLUMN IF NOT EXISTS "expenseComment" TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE "CalendarEntryAssignee" ADD COLUMN IF NOT EXISTS "expenseAmount" DOUBLE PRECISION NOT NULL DEFAULT 0`,
    `ALTER TABLE "CalendarEntryAssignee" ADD COLUMN IF NOT EXISTS "employeeReport" TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE "CalendarEntryAssignee" ADD COLUMN IF NOT EXISTS "payoutWish" DOUBLE PRECISION NOT NULL DEFAULT 0`,
    `ALTER TABLE "CalendarEntryAssignee" ADD COLUMN IF NOT EXISTS "timesheetSeenAt" TIMESTAMP(3)`,
    `CREATE TABLE IF NOT EXISTS "QuoteOwnerTimesheet" (
      "quoteId" TEXT NOT NULL,
      "userId" TEXT NOT NULL,
      "note" TEXT NOT NULL DEFAULT '',
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "QuoteOwnerTimesheet_pkey" PRIMARY KEY ("quoteId", "userId")
    )`,
    `CREATE INDEX IF NOT EXISTS "QuoteOwnerTimesheet_userId_idx" ON "QuoteOwnerTimesheet"("userId")`,
    `DO $$ BEGIN ALTER TABLE "QuoteOwnerTimesheet" ADD CONSTRAINT "QuoteOwnerTimesheet_quoteId_fkey" FOREIGN KEY ("quoteId") REFERENCES "Quote"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
    `DO $$ BEGIN ALTER TABLE "QuoteOwnerTimesheet" ADD CONSTRAINT "QuoteOwnerTimesheet_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
    `CREATE TABLE IF NOT EXISTS "TimesheetExpenseEntry" (
      "id" TEXT NOT NULL,
      "userId" TEXT NOT NULL,
      "quoteId" TEXT NOT NULL DEFAULT '',
      "taskAssigneeId" TEXT NOT NULL DEFAULT '',
      "amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "comment" TEXT NOT NULL DEFAULT '',
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "TimesheetExpenseEntry_pkey" PRIMARY KEY ("id")
    )`,
    `CREATE INDEX IF NOT EXISTS "TimesheetExpenseEntry_userId_quoteId_idx" ON "TimesheetExpenseEntry"("userId", "quoteId")`,
    `CREATE INDEX IF NOT EXISTS "TimesheetExpenseEntry_userId_taskAssigneeId_idx" ON "TimesheetExpenseEntry"("userId", "taskAssigneeId")`,
    `ALTER TABLE "TimesheetExpenseEntry" ADD COLUMN IF NOT EXISTS "kind" TEXT NOT NULL DEFAULT 'EXPENSE'`,
    `ALTER TABLE "TimesheetExpenseEntry" ADD COLUMN IF NOT EXISTS "cancelledAt" TIMESTAMP(3)`,
    `ALTER TABLE "TimesheetExpenseEntry" ADD COLUMN IF NOT EXISTS "cancelComment" TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE "QuoteAssignment" ADD COLUMN IF NOT EXISTS "briefSeenHash" TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE "CalendarEntryAssignee" ADD COLUMN IF NOT EXISTS "briefSeenHash" TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE "QuoteOwnerTimesheet" ADD COLUMN IF NOT EXISTS "briefSeenHash" TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "emailVerifiedAt" TIMESTAMP(3)`,
    `ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "emailConfirmHash" TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "emailConfirmExpires" TIMESTAMP(3)`,
    `CREATE INDEX IF NOT EXISTS "User_emailConfirmHash_idx" ON "User"("emailConfirmHash")`,
    `ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "telegramId" TEXT`,
    `ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "telegramUsername" TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "telegramLinkHash" TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "telegramLinkExpires" TIMESTAMP(3)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "User_telegramId_key" ON "User"("telegramId")`,
    `CREATE INDEX IF NOT EXISTS "User_telegramLinkHash_idx" ON "User"("telegramLinkHash")`,
    `ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "homeScreenAuto" BOOLEAN NOT NULL DEFAULT true`,
    `ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "webPushEnabled" BOOLEAN NOT NULL DEFAULT false`,
    `CREATE TABLE IF NOT EXISTS "PushSubscription" (
      "id" TEXT NOT NULL,
      "userId" TEXT NOT NULL,
      "endpoint" TEXT NOT NULL,
      "p256dh" TEXT NOT NULL,
      "auth" TEXT NOT NULL,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "PushSubscription_pkey" PRIMARY KEY ("id")
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "PushSubscription_endpoint_key" ON "PushSubscription"("endpoint")`,
    `CREATE INDEX IF NOT EXISTS "PushSubscription_userId_idx" ON "PushSubscription"("userId")`,
    `DO $$ BEGIN ALTER TABLE "PushSubscription" ADD CONSTRAINT "PushSubscription_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
    `ALTER TABLE "QuoteBlock" ADD COLUMN IF NOT EXISTS "itemKind" "ItemKind"`,
    `ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "lastSeenAt" TIMESTAMP(3)`,
    `ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "lastLoginAt" TIMESTAMP(3)`,
    `CREATE TABLE IF NOT EXISTS "UserActivity" (
      "id" TEXT NOT NULL,
      "userId" TEXT NOT NULL,
      "kind" TEXT NOT NULL,
      "summary" TEXT NOT NULL DEFAULT '',
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "UserActivity_pkey" PRIMARY KEY ("id")
    )`,
    `CREATE INDEX IF NOT EXISTS "UserActivity_userId_createdAt_idx" ON "UserActivity"("userId", "createdAt")`,
    `CREATE INDEX IF NOT EXISTS "UserActivity_createdAt_idx" ON "UserActivity"("createdAt")`,
    `DO $$ BEGIN ALTER TABLE "UserActivity" ADD CONSTRAINT "UserActivity_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
    `DROP INDEX IF EXISTS "Quote_externalRef_idx"`,
    `ALTER TABLE "Quote" DROP COLUMN IF EXISTS "externalRef"`,
    `CREATE TABLE IF NOT EXISTS "ClientAccount" (
      "id" TEXT NOT NULL,
      "email" TEXT NOT NULL,
      "name" TEXT NOT NULL DEFAULT '',
      "phone" TEXT NOT NULL DEFAULT '',
      "passwordHash" TEXT NOT NULL,
      "clientId" TEXT,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "ClientAccount_pkey" PRIMARY KEY ("id")
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "ClientAccount_email_key" ON "ClientAccount"("email")`,
    `CREATE INDEX IF NOT EXISTS "ClientAccount_clientId_idx" ON "ClientAccount"("clientId")`,
    `DO $$ BEGIN ALTER TABLE "ClientAccount" ADD CONSTRAINT "ClientAccount_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
    `CREATE TABLE IF NOT EXISTS "QuoteRequest" (
      "id" TEXT NOT NULL,
      "body" TEXT NOT NULL,
      "eventWhen" TEXT NOT NULL DEFAULT '',
      "eventDate" TIMESTAMP(3),
      "contact" TEXT NOT NULL DEFAULT '',
      "authorUserId" TEXT,
      "clientAccountId" TEXT,
      "seenAt" TIMESTAMP(3),
      "quoteId" TEXT,
      "calendarEntryId" TEXT,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "QuoteRequest_pkey" PRIMARY KEY ("id")
    )`,
    `ALTER TABLE "QuoteRequest" ADD COLUMN IF NOT EXISTS "eventEndDate" TIMESTAMP(3)`,
    `CREATE INDEX IF NOT EXISTS "QuoteRequest_createdAt_idx" ON "QuoteRequest"("createdAt")`,
    `CREATE INDEX IF NOT EXISTS "QuoteRequest_seenAt_idx" ON "QuoteRequest"("seenAt")`,
    `CREATE INDEX IF NOT EXISTS "QuoteRequest_authorUserId_idx" ON "QuoteRequest"("authorUserId")`,
    `CREATE INDEX IF NOT EXISTS "QuoteRequest_clientAccountId_idx" ON "QuoteRequest"("clientAccountId")`,
    `DO $$ BEGIN ALTER TABLE "QuoteRequest" ADD CONSTRAINT "QuoteRequest_authorUserId_fkey" FOREIGN KEY ("authorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
    `DO $$ BEGIN ALTER TABLE "QuoteRequest" ADD CONSTRAINT "QuoteRequest_clientAccountId_fkey" FOREIGN KEY ("clientAccountId") REFERENCES "ClientAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
    `CREATE TABLE IF NOT EXISTS "QuoteRequestFile" (
      "id" TEXT NOT NULL,
      "requestId" TEXT NOT NULL,
      "filename" TEXT NOT NULL,
      "mimeType" TEXT NOT NULL,
      "size" INTEGER NOT NULL,
      "storagePath" TEXT NOT NULL,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "QuoteRequestFile_pkey" PRIMARY KEY ("id")
    )`,
    `CREATE INDEX IF NOT EXISTS "QuoteRequestFile_requestId_idx" ON "QuoteRequestFile"("requestId")`,
    `DO $$ BEGIN ALTER TABLE "QuoteRequestFile" ADD CONSTRAINT "QuoteRequestFile_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "QuoteRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
    `CREATE TABLE IF NOT EXISTS "EventChatArchive" (
      "id" TEXT NOT NULL,
      "userId" TEXT NOT NULL,
      "quoteId" TEXT NOT NULL,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "EventChatArchive_pkey" PRIMARY KEY ("id")
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "EventChatArchive_userId_quoteId_key" ON "EventChatArchive"("userId", "quoteId")`,
    `CREATE INDEX IF NOT EXISTS "EventChatArchive_userId_idx" ON "EventChatArchive"("userId")`,
    `DO $$ BEGIN ALTER TABLE "EventChatArchive" ADD CONSTRAINT "EventChatArchive_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
    `DO $$ BEGIN ALTER TABLE "EventChatArchive" ADD CONSTRAINT "EventChatArchive_quoteId_fkey" FOREIGN KEY ("quoteId") REFERENCES "Quote"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
    `ALTER TABLE "Quote" ADD COLUMN IF NOT EXISTS "clientBrief" TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE "Quote" ADD COLUMN IF NOT EXISTS "clientBriefHidden" BOOLEAN NOT NULL DEFAULT false`,
    `ALTER TABLE "Client" ADD COLUMN IF NOT EXISTS "cabinetAbout" TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE "Client" ADD COLUMN IF NOT EXISTS "cabinetNote" TEXT NOT NULL DEFAULT ''`,
    `CREATE TABLE IF NOT EXISTS "Subcontractor" (
      "id" TEXT NOT NULL,
      "name" TEXT NOT NULL,
      "contact" TEXT NOT NULL DEFAULT '',
      "phone" TEXT NOT NULL DEFAULT '',
      "comment" TEXT NOT NULL DEFAULT '',
      "active" BOOLEAN NOT NULL DEFAULT true,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL,
      CONSTRAINT "Subcontractor_pkey" PRIMARY KEY ("id")
    )`,
    `CREATE INDEX IF NOT EXISTS "Subcontractor_name_idx" ON "Subcontractor"("name")`,
    `CREATE INDEX IF NOT EXISTS "Subcontractor_active_idx" ON "Subcontractor"("active")`,
    `ALTER TABLE "QuoteCalcLineOverride" ADD COLUMN IF NOT EXISTS "toSub" BOOLEAN NOT NULL DEFAULT false`,
    `ALTER TABLE "QuoteCalcLineOverride" ADD COLUMN IF NOT EXISTS "amountSub" DOUBLE PRECISION NOT NULL DEFAULT 0`,
    `CREATE TABLE IF NOT EXISTS "QuoteCalcLineSubAllocation" (
      "id" TEXT NOT NULL,
      "quoteId" TEXT NOT NULL,
      "blockId" TEXT NOT NULL,
      "subcontractorId" TEXT NOT NULL,
      "amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL,
      CONSTRAINT "QuoteCalcLineSubAllocation_pkey" PRIMARY KEY ("id")
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "QuoteCalcLineSubAllocation_quoteId_blockId_subcontractorId_key" ON "QuoteCalcLineSubAllocation"("quoteId", "blockId", "subcontractorId")`,
    `CREATE INDEX IF NOT EXISTS "QuoteCalcLineSubAllocation_quoteId_idx" ON "QuoteCalcLineSubAllocation"("quoteId")`,
    `CREATE INDEX IF NOT EXISTS "QuoteCalcLineSubAllocation_blockId_idx" ON "QuoteCalcLineSubAllocation"("blockId")`,
    `CREATE INDEX IF NOT EXISTS "QuoteCalcLineSubAllocation_subcontractorId_idx" ON "QuoteCalcLineSubAllocation"("subcontractorId")`,
    `DO $$ BEGIN ALTER TABLE "QuoteCalcLineSubAllocation" ADD CONSTRAINT "QuoteCalcLineSubAllocation_quoteId_fkey" FOREIGN KEY ("quoteId") REFERENCES "Quote"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
    `DO $$ BEGIN ALTER TABLE "QuoteCalcLineSubAllocation" ADD CONSTRAINT "QuoteCalcLineSubAllocation_subcontractorId_fkey" FOREIGN KEY ("subcontractorId") REFERENCES "Subcontractor"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
  ];

  for (const sql of statements) {
    try {
      await prisma.$executeRawUnsafe(sql);
    } catch (e) {
      console.error("ensureQuoteSchemaColumns skipped:", sql, e);
    }
  }
}
