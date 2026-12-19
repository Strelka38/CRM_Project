import type {
  CatalogOwner,
  CategoryKind,
  DayMode,
  ItemKind,
  Prisma,
  Role,
} from "@prisma/client";
import { prisma } from "@/lib/db";
import { isCatalogOwnerValue } from "@/lib/catalog-owner";
import { DEFAULT_AGENCY_PERCENT } from "@/lib/calc-agency";
import { normalizeFreelancerName } from "@/lib/freelancer-directory";
import { DEFAULT_CASHLESS_PERCENT } from "@/lib/pricing";
import { APP_ROLES } from "@/lib/roles";
import { DEFAULT_TIMEZONE } from "@/lib/timezone";
import { isEventColorId } from "@/lib/event-color";
import { newQrToken } from "@/lib/uploads";
import {
  DATABASE_BACKUP_KIND,
  DATABASE_BACKUP_VERSION,
  emptyBackupCounts,
  type DatabaseBackupCounts,
  type DatabaseBackupFile,
  type DatabaseBackupTables,
} from "@/lib/database-backup-format";
import { applyQuoteTables, collectQuoteTables } from "@/lib/quote-backup";

export {
  DATABASE_BACKUP_KIND,
  DATABASE_BACKUP_VERSION,
  countBackupTables,
  type DatabaseBackupCounts,
  type DatabaseBackupFile,
  type DatabaseBackupTables,
} from "@/lib/database-backup-format";

const ROLES: Role[] = [...APP_ROLES];
const CATEGORY_KINDS: CategoryKind[] = ["EQUIPMENT", "PERSONNEL", "OTHER"];
const ITEM_KINDS: ItemKind[] = [
  "EQUIPMENT",
  "PERSONNEL",
  "SERVICE",
  "CONSUMABLE",
  "COMPONENT",
  "OTHER",
];
const DAY_MODES: DayMode[] = ["HALF_EXTRA", "FULL_DAYS", "FIXED1", "FIXED2"];

export type DatabaseBackupApplyResult = {
  counts: DatabaseBackupCounts;
  warnings: string[];
};

type IdMap = Map<string, string>;

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function str(v: unknown, fallback = ""): string {
  return typeof v === "string" ? v : fallback;
}

function num(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function int(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

function bool(v: unknown, fallback = true): boolean {
  return typeof v === "boolean" ? v : fallback;
}

function optStr(v: unknown): string | null {
  if (v == null) return null;
  return typeof v === "string" ? v : null;
}

function optNum(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function asDate(v: unknown): Date | undefined {
  if (v == null || v === "") return undefined;
  const d = v instanceof Date ? v : new Date(String(v));
  return Number.isNaN(d.getTime()) ? undefined : d;
}

function pickEnum<T extends string>(v: unknown, allowed: readonly T[], fallback: T): T {
  return typeof v === "string" && (allowed as readonly string[]).includes(v)
    ? (v as T)
    : fallback;
}

function ownersOf(v: unknown): CatalogOwner[] {
  if (!Array.isArray(v)) return [];
  return v.filter((x): x is CatalogOwner => isCatalogOwnerValue(x));
}

function ownerOf(v: unknown): CatalogOwner | null {
  if (isCatalogOwnerValue(v)) {
    return v;
  }
  return null;
}

function notesOf(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return v.filter((x): x is string => typeof x === "string");
}

function requireId(row: Record<string, unknown>): string | null {
  const id = str(row.id).trim();
  return id || null;
}

function rowsOf(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) return [];
  return value
    .map(asRecord)
    .filter((row): row is Record<string, unknown> => !!row);
}

function sortByParent<T extends { id: string; parentId: string | null }>(
  rows: T[],
): T[] {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const result: T[] = [];
  const seen = new Set<string>();

  function visit(row: T) {
    if (seen.has(row.id)) return;
    seen.add(row.id);
    if (row.parentId && byId.has(row.parentId)) {
      visit(byId.get(row.parentId)!);
    }
    result.push(row);
  }

  for (const row of rows) visit(row);
  return result;
}

function mapped(
  map: IdMap,
  dumpId: string | null | undefined,
): string | null {
  if (!dumpId) return null;
  return map.get(dumpId) ?? null;
}

async function freelancerIdByUniqueName(
  tx: Prisma.TransactionClient,
  name: string,
): Promise<string | null> {
  const rows = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM "Freelancer"
    WHERE lower(btrim("name")) = lower(btrim(${name}))
    LIMIT 1
  `;
  return rows[0]?.id ?? null;
}

export async function collectDatabaseBackup(): Promise<DatabaseBackupFile> {
  const [
    specialties,
    users,
    userSpecialties,
    catalogCategories,
    catalogItems,
    kits,
    kitComponents,
    clients,
    clientLegalEntities,
    freelancers,
    freelancerSpecialties,
    venues,
    venuePhotos,
    vehicles,
    legalEntities,
    legalEntityBankAccounts,
    equipmentUnits,
    equipmentDocuments,
    quoteTemplates,
  ] = await Promise.all([
    prisma.specialty.findMany({
      orderBy: { sortOrder: "asc" },
      include: { catalogItems: { select: { catalogItemId: true } } },
    }),
    prisma.user.findMany({ orderBy: { createdAt: "asc" } }),
    prisma.userSpecialty.findMany(),
    prisma.catalogCategory.findMany({ orderBy: { path: "asc" } }),
    prisma.catalogItem.findMany({ orderBy: { sortOrder: "asc" } }),
    prisma.kit.findMany({ orderBy: { sortOrder: "asc" } }),
    prisma.kitComponent.findMany(),
    prisma.client.findMany({ orderBy: { companyName: "asc" } }),
    prisma.clientLegalEntity.findMany({ orderBy: [{ clientId: "asc" }, { sortOrder: "asc" }] }),
    prisma.freelancer.findMany({ orderBy: { name: "asc" } }),
    prisma.freelancerSpecialty.findMany(),
    prisma.venue.findMany({ orderBy: { name: "asc" } }),
    prisma.venuePhoto.findMany({ orderBy: { sortOrder: "asc" } }),
    prisma.vehicle.findMany({ orderBy: { plateNumber: "asc" } }),
    prisma.legalEntity.findMany({ orderBy: { shortName: "asc" } }),
    prisma.legalEntityBankAccount.findMany({ orderBy: { sortOrder: "asc" } }),
    prisma.equipmentUnit.findMany({ orderBy: { unitNumber: "asc" } }),
    prisma.equipmentDocument.findMany({ orderBy: { createdAt: "asc" } }),
    prisma.quoteTemplate.findMany({ orderBy: { name: "asc" } }),
  ]);
  const quoteTables = await collectQuoteTables();

  return {
    kind: DATABASE_BACKUP_KIND,
    version: DATABASE_BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    tables: JSON.parse(
      JSON.stringify({
        specialties: specialties.map(({ catalogItems, ...row }) => ({
          ...row,
          catalogItemIds: catalogItems.map((c) => c.catalogItemId),
        })),
        users,
        userSpecialties,
        catalogCategories,
        catalogItems,
        kits,
        kitComponents,
        clients,
        clientLegalEntities,
        freelancers,
        freelancerSpecialties,
        venues,
        venuePhotos,
        vehicles,
        legalEntities,
        legalEntityBankAccounts,
        equipmentUnits,
        equipmentDocuments,
        quoteTemplates,
        ...quoteTables,
      }),
    ) as DatabaseBackupTables,
  };
}

export function parseDatabaseBackup(raw: unknown): DatabaseBackupFile {
  const obj = asRecord(raw);
  if (!obj) {
    throw new Error("Файл пустой или повреждён");
  }
  if (obj.kind !== DATABASE_BACKUP_KIND) {
    throw new Error("Это не файл экспорта CRM");
  }
  const version = num(obj.version, 0);
  if (!Number.isInteger(version) || version < 1) {
    throw new Error("Неизвестная версия файла экспорта");
  }
  if (version > DATABASE_BACKUP_VERSION) {
    throw new Error(
      `Файл версии ${version} новее, чем поддерживает эта CRM (${DATABASE_BACKUP_VERSION})`,
    );
  }
  const tables = asRecord(obj.tables);
  if (!tables) {
    throw new Error("В файле нет таблиц");
  }
  return {
    kind: DATABASE_BACKUP_KIND,
    version,
    exportedAt: str(obj.exportedAt, new Date().toISOString()),
    tables: {
      specialties: rowsOf(tables.specialties),
      users: rowsOf(tables.users),
      userSpecialties: rowsOf(tables.userSpecialties),
      catalogCategories: rowsOf(tables.catalogCategories),
      catalogItems: rowsOf(tables.catalogItems),
      kits: rowsOf(tables.kits),
      kitComponents: rowsOf(tables.kitComponents),
      clients: rowsOf(tables.clients),
      clientLegalEntities: rowsOf(tables.clientLegalEntities),
      freelancers: rowsOf(tables.freelancers),
      freelancerSpecialties: rowsOf(tables.freelancerSpecialties),
      subcontractors: rowsOf(tables.subcontractors),
      venues: rowsOf(tables.venues),
      venuePhotos: rowsOf(tables.venuePhotos),
      vehicles: rowsOf(tables.vehicles),
      legalEntities: rowsOf(tables.legalEntities),
      legalEntityBankAccounts: rowsOf(tables.legalEntityBankAccounts),
      equipmentUnits: rowsOf(tables.equipmentUnits),
      equipmentDocuments: rowsOf(tables.equipmentDocuments),
      quoteTemplates: rowsOf(tables.quoteTemplates),
      quotes: rowsOf(tables.quotes),
      quoteZones: rowsOf(tables.quoteZones),
      quoteBlocks: rowsOf(tables.quoteBlocks),
      quoteAssignments: rowsOf(tables.quoteAssignments),
      quoteCalcShares: rowsOf(tables.quoteCalcShares),
      quoteCalcLineOverrides: rowsOf(tables.quoteCalcLineOverrides),
      quoteCalcLineSubAllocations: rowsOf(tables.quoteCalcLineSubAllocations),
      quoteExtraExpenses: rowsOf(tables.quoteExtraExpenses),
      specOverrides: rowsOf(tables.specOverrides),
      specExtras: rowsOf(tables.specExtras),
      quoteComments: rowsOf(tables.quoteComments),
      quoteAttachments: rowsOf(tables.quoteAttachments),
      quoteSnapshots: rowsOf(tables.quoteSnapshots),
      quoteAuditEvents: rowsOf(tables.quoteAuditEvents),
      specRevisions: rowsOf(tables.specRevisions),
    },
  };
}

const TX_MS = 300_000;

async function withBackupTx<T>(
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(fn, { timeout: TX_MS, maxWait: 20_000 });
}

export async function applyDatabaseBackup(
  backup: DatabaseBackupFile,
  currentUserId: string,
): Promise<DatabaseBackupApplyResult> {
  const warnings: string[] = [];
  const counts = emptyBackupCounts();

  const specialtyIds = await withBackupTx((tx) =>
    importSpecialties(tx, backup.tables.specialties, counts, warnings),
  );
  const userIds = await withBackupTx((tx) =>
    importUsers(tx, backup.tables.users, currentUserId, counts, warnings),
  );
  await withBackupTx((tx) =>
    importUserSpecialties(
      tx,
      backup.tables.userSpecialties,
      userIds,
      specialtyIds,
      counts,
      warnings,
    ),
  );
  const categoryIds = await withBackupTx((tx) =>
    importCategories(tx, backup.tables.catalogCategories, counts, warnings),
  );
  const itemIds = await withBackupTx((tx) =>
    importCatalogItems(
      tx,
      backup.tables.catalogItems,
      categoryIds,
      counts,
      warnings,
    ),
  );
  await withBackupTx((tx) =>
    linkSpecialtyCatalogItems(
      tx,
      backup.tables.specialties,
      specialtyIds,
      itemIds,
      warnings,
    ),
  );
  const kitIds = await withBackupTx((tx) =>
    importKits(tx, backup.tables.kits, categoryIds, counts, warnings),
  );
  await withBackupTx((tx) =>
    importKitComponents(
      tx,
      backup.tables.kitComponents,
      kitIds,
      itemIds,
      counts,
      warnings,
    ),
  );
  const clientIds = await withBackupTx((tx) =>
    importClients(tx, backup.tables.clients, counts, warnings),
  );
  await withBackupTx((tx) =>
    importClientLegalEntities(
      tx,
      backup.tables.clientLegalEntities,
      clientIds,
      counts,
      warnings,
    ),
  );
  const freelancerIds = await withBackupTx((tx) =>
    importFreelancers(tx, backup.tables.freelancers, counts, warnings),
  );
  const subcontractorIds = await withBackupTx((tx) =>
    importSubcontractors(tx, backup.tables.subcontractors, counts, warnings),
  );
  await withBackupTx((tx) =>
    importFreelancerSpecialties(
      tx,
      backup.tables.freelancerSpecialties,
      freelancerIds,
      specialtyIds,
      counts,
      warnings,
    ),
  );
  const venueIds = await withBackupTx((tx) =>
    importVenues(tx, backup.tables.venues, counts, warnings),
  );
  await withBackupTx((tx) =>
    importVenuePhotos(tx, backup.tables.venuePhotos, venueIds, counts, warnings),
  );
  await withBackupTx((tx) =>
    importVehicles(tx, backup.tables.vehicles, counts, warnings),
  );
  const legalIds = await withBackupTx((tx) =>
    importLegalEntities(tx, backup.tables.legalEntities, counts, warnings),
  );
  await withBackupTx((tx) =>
    importLegalEntityAccounts(
      tx,
      backup.tables.legalEntityBankAccounts,
      legalIds,
      counts,
      warnings,
    ),
  );
  await withBackupTx((tx) =>
    importEquipmentUnits(
      tx,
      backup.tables.equipmentUnits,
      itemIds,
      counts,
      warnings,
    ),
  );
  await withBackupTx((tx) =>
    importEquipmentDocuments(
      tx,
      backup.tables.equipmentDocuments,
      itemIds,
      userIds,
      currentUserId,
      counts,
      warnings,
    ),
  );
  await withBackupTx((tx) =>
    importQuoteTemplates(
      tx,
      backup.tables.quoteTemplates,
      userIds,
      currentUserId,
      counts,
      warnings,
    ),
  );
  await withBackupTx((tx) =>
    applyQuoteTables(
      tx,
      backup.tables,
      {
        currentUserId,
        userIds,
        itemIds,
        kitIds,
        specialtyIds,
        venueIds,
        clientIds,
        subcontractorIds,
        writes: { created: 0, updated: 0 },
      },
      counts,
      warnings,
    ),
  );

  return { counts, warnings };
}

async function importSpecialties(
  tx: Prisma.TransactionClient,
  raw: unknown[],
  counts: DatabaseBackupCounts,
  warnings: string[],
): Promise<IdMap> {
  const map: IdMap = new Map();
  for (const rec of rowsOf(raw)) {
    const id = requireId(rec);
    const name = str(rec.name).trim();
    if (!id || !name) {
      warnings.push("Пропущена специальность без id или названия");
      continue;
    }
    const data = {
      name,
      sortOrder: int(rec.sortOrder, 0),
      hourlyRate: num(rec.hourlyRate, 0),
      shiftRate: num(rec.shiftRate, 0),
      description: str(rec.description),
      active: bool(rec.active, true),
      createdAt: asDate(rec.createdAt),
    };
    const byId = await tx.specialty.findUnique({ where: { id } });
    const byName = byId
      ? null
      : await tx.specialty.findUnique({ where: { name } });
    const target = byId ?? byName;
    if (target) {
      map.set(id, target.id);
      await tx.specialty.update({
        where: { id: target.id },
        data: {
          name: data.name,
          sortOrder: data.sortOrder,
          hourlyRate: data.hourlyRate,
          shiftRate: data.shiftRate,
          description: data.description,
          active: data.active,
        },
      });
    } else {
      map.set(id, id);
      await tx.specialty.create({
        data: { id, ...data },
      });
    }
    counts.specialties += 1;
  }
  return map;
}

async function linkSpecialtyCatalogItems(
  tx: Prisma.TransactionClient,
  raw: unknown[],
  specialtyIds: IdMap,
  itemIds: IdMap,
  warnings: string[],
) {
  const usedItems = new Set<string>();
  for (const rec of rowsOf(raw)) {
    const dumpId = requireId(rec);
    const specialtyId = mapped(specialtyIds, dumpId);
    if (!specialtyId) continue;
    const dumpItemIds: string[] = [];
    if (Array.isArray(rec.catalogItemIds)) {
      for (const value of rec.catalogItemIds) {
        const id = str(value).trim();
        if (id) dumpItemIds.push(id);
      }
    } else {
      const one = str(rec.catalogItemId).trim();
      if (one) dumpItemIds.push(one);
    }
    const catalogItemIds: string[] = [];
    for (const dumpItemId of dumpItemIds) {
      const catalogItemId = mapped(itemIds, dumpItemId);
      if (!catalogItemId) {
        warnings.push(
          `Специальность: услуга ${dumpItemId} не найдена, связь пропущена`,
        );
        continue;
      }
      if (usedItems.has(catalogItemId)) {
        warnings.push(
          "Специальность: услуга уже привязана, повторная связь пропущена",
        );
        continue;
      }
      usedItems.add(catalogItemId);
      catalogItemIds.push(catalogItemId);
    }
    await tx.specialtyCatalogItem.deleteMany({ where: { specialtyId } });
    if (catalogItemIds.length === 0) continue;
    await tx.specialtyCatalogItem.createMany({
      data: catalogItemIds.map((catalogItemId) => ({
        specialtyId,
        catalogItemId,
      })),
    });
  }
}

async function importUsers(
  tx: Prisma.TransactionClient,
  raw: unknown[],
  currentUserId: string,
  counts: DatabaseBackupCounts,
  warnings: string[],
): Promise<IdMap> {
  const map: IdMap = new Map();
  for (const rec of rowsOf(raw)) {
    const id = requireId(rec);
    const email = str(rec.email).trim().toLowerCase();
    if (!id || !email) {
      warnings.push("Пропущен пользователь без id или email");
      continue;
    }
    const passwordHash = str(rec.passwordHash);
    const byId = await tx.user.findUnique({ where: { id } });
    const byEmail = byId
      ? null
      : await tx.user.findUnique({ where: { email } });
    const target = byId ?? byEmail;
    const isCurrent = target?.id === currentUserId || id === currentUserId;
    const profile = {
      email,
      name: str(rec.name, email),
      firstName: str(rec.firstName),
      lastName: str(rec.lastName),
      patronymic: str(rec.patronymic),
      phone: str(rec.phone),
      comment: str(rec.comment),
      role: pickEnum(rec.role, ROLES, "EMPLOYEE" as Role),
      active: bool(rec.active, true),
      monthlySalary: num(rec.monthlySalary, 0),
      agencyPercent: num(rec.agencyPercent, DEFAULT_AGENCY_PERCENT),
      canAccessPayments: bool(rec.canAccessPayments, false),
      canAccessCalculations: bool(rec.canAccessCalculations, false),
      financeScopeOwners: ownersOf(rec.financeScopeOwners),
      payScopeStaff: bool(rec.payScopeStaff, true),
      payScopeManagers: bool(rec.payScopeManagers, true),
      owners: ownersOf(rec.owners),
      eventColor: isEventColorId(str(rec.eventColor)) ? str(rec.eventColor) : "",
      timezone: str(rec.timezone, DEFAULT_TIMEZONE) || DEFAULT_TIMEZONE,
      weatherPlace: pickEnum(
        rec.weatherPlace,
        ["IRKUTSK", "IRKUTSK_OBLAST"] as const,
        "IRKUTSK" as const,
      ),
    };

    if (target) {
      map.set(id, target.id);
      const data: Prisma.UserUpdateInput = {
        name: profile.name,
        firstName: profile.firstName,
        lastName: profile.lastName,
        patronymic: profile.patronymic,
        phone: profile.phone,
        comment: profile.comment,
        monthlySalary: profile.monthlySalary,
        agencyPercent: profile.agencyPercent,
        canAccessPayments: profile.canAccessPayments,
        canAccessCalculations: profile.canAccessCalculations,
        financeScopeOwners: profile.financeScopeOwners,
        payScopeStaff: profile.payScopeStaff,
        payScopeManagers: profile.payScopeManagers,
        owners: profile.owners,
        eventColor: profile.eventColor,
        timezone: profile.timezone,
        weatherPlace: profile.weatherPlace,
      };
      if (!isCurrent) {
        data.email = profile.email;
        data.role = profile.role;
        data.active = profile.active;
        if (passwordHash) data.passwordHash = passwordHash;
      } else {
        data.active = true;
      }
      await tx.user.update({
        where: { id: target.id },
        data,
      });
    } else {
      if (!passwordHash) {
        warnings.push(`Пользователь ${email}: нет пароля, пропущен`);
        continue;
      }
      map.set(id, id);
      await tx.user.create({
        data: {
          id,
          passwordHash,
          createdAt: asDate(rec.createdAt),
          ...profile,
        },
      });
    }
    counts.users += 1;
  }
  return map;
}

async function importUserSpecialties(
  tx: Prisma.TransactionClient,
  raw: unknown[],
  userIds: IdMap,
  specialtyIds: IdMap,
  counts: DatabaseBackupCounts,
  warnings: string[],
) {
  for (const rec of rowsOf(raw)) {
    const userId = mapped(userIds, str(rec.userId));
    const specialtyId = mapped(specialtyIds, str(rec.specialtyId));
    if (!userId || !specialtyId) {
      warnings.push("Пропущена ставка сотрудника: нет пользователя или специальности");
      continue;
    }
    const data = {
      hourlyRate: num(rec.hourlyRate, 0),
      shiftRate: num(rec.shiftRate, 0),
    };
    await tx.userSpecialty.upsert({
      where: { userId_specialtyId: { userId, specialtyId } },
      create: {
        userId,
        specialtyId,
        ...data,
        createdAt: asDate(rec.createdAt),
      },
      update: data,
    });
    counts.userSpecialties += 1;
  }
}

async function importCategories(
  tx: Prisma.TransactionClient,
  raw: unknown[],
  counts: DatabaseBackupCounts,
  warnings: string[],
): Promise<IdMap> {
  const parsed = rowsOf(raw)
    .map((rec) => {
      const id = requireId(rec);
      const name = str(rec.name).trim();
      const path = str(rec.path).trim();
      if (!id || !name || !path) return null;
      return {
        id,
        name,
        path,
        parentId: optStr(rec.parentId),
        kind: pickEnum(rec.kind, CATEGORY_KINDS, "EQUIPMENT" as CategoryKind),
        subtotalLabel: str(rec.subtotalLabel),
        sortOrder: int(rec.sortOrder, 0),
        active: bool(rec.active, true),
        createdAt: asDate(rec.createdAt),
      };
    })
    .filter((row): row is NonNullable<typeof row> => !!row);

  const map: IdMap = new Map();
  for (const row of sortByParent(parsed)) {
    const byId = await tx.catalogCategory.findUnique({ where: { id: row.id } });
    const byPath = byId
      ? null
      : await tx.catalogCategory.findUnique({ where: { path: row.path } });
    const target = byId ?? byPath;
    const parentId = row.parentId ? mapped(map, row.parentId) : null;
    const data = {
      name: row.name,
      path: row.path,
      parentId,
      kind: row.kind,
      subtotalLabel: row.subtotalLabel,
      sortOrder: row.sortOrder,
      active: row.active,
    };
    if (target) {
      map.set(row.id, target.id);
      await tx.catalogCategory.update({
        where: { id: target.id },
        data,
      });
    } else {
      map.set(row.id, row.id);
      await tx.catalogCategory.create({
        data: { id: row.id, ...data, createdAt: row.createdAt },
      });
    }
    counts.catalogCategories += 1;
  }
  if (parsed.length !== rowsOf(raw).length) {
    warnings.push("Часть категорий пропущена: нет id, названия или пути");
  }
  return map;
}

async function importCatalogItems(
  tx: Prisma.TransactionClient,
  raw: unknown[],
  categoryIds: IdMap,
  counts: DatabaseBackupCounts,
  warnings: string[],
): Promise<IdMap> {
  const map: IdMap = new Map();
  for (const rec of rowsOf(raw)) {
    const id = requireId(rec);
    const name = str(rec.name).trim();
    const categoryId = mapped(categoryIds, str(rec.categoryId));
    if (!id || !name || !categoryId) {
      warnings.push(
        `Позиция каталога «${name || id || "?"}»: нет категории, пропущена`,
      );
      continue;
    }
    let equipmentCode = optNum(rec.equipmentCode);
    if (equipmentCode != null) equipmentCode = Math.trunc(equipmentCode);

    const byId = await tx.catalogItem.findUnique({ where: { id } });
    const byCode =
      !byId && equipmentCode != null
        ? await tx.catalogItem.findFirst({ where: { equipmentCode } })
        : null;
    const target = byId ?? byCode;
    const targetId = target?.id ?? id;

    if (equipmentCode != null) {
      const clash = await tx.catalogItem.findFirst({
        where: { equipmentCode, NOT: { id: targetId } },
        select: { id: true },
      });
      if (clash) equipmentCode = null;
    }

    const data = {
      categoryId,
      name,
      model: optStr(rec.model),
      manufacturer: optStr(rec.manufacturer),
      basePrice: num(rec.basePrice, 0),
      cashlessOverride: optNum(rec.cashlessOverride),
      estimatedValue: optNum(rec.estimatedValue),
      costPrice: optNum(rec.costPrice),
      montageCost: num(rec.montageCost, 0),
      formsMontageTotal: bool(rec.formsMontageTotal, false),
      stockQty: int(rec.stockQty, 0),
      width: optNum(rec.width),
      height: optNum(rec.height),
      depth: optNum(rec.depth),
      power: optNum(rec.power),
      weight: optNum(rec.weight),
      comment: optStr(rec.comment),
      photoPath: optStr(rec.photoPath),
      equipmentCode,
      owners: ownersOf(rec.owners),
      dayMode: pickEnum(rec.dayMode, DAY_MODES, "HALF_EXTRA" as DayMode),
      itemKind: pickEnum(rec.itemKind, ITEM_KINDS, "EQUIPMENT" as ItemKind),
      active: bool(rec.active, true),
      showInCatalog: bool(rec.showInCatalog, true),
      sortOrder: int(rec.sortOrder, 0),
    };

    if (target) {
      map.set(id, target.id);
      await tx.catalogItem.update({ where: { id: target.id }, data });
    } else {
      map.set(id, id);
      await tx.catalogItem.create({
        data: { id, ...data, createdAt: asDate(rec.createdAt) },
      });
    }
    counts.catalogItems += 1;
  }
  return map;
}

async function importKits(
  tx: Prisma.TransactionClient,
  raw: unknown[],
  categoryIds: IdMap,
  counts: DatabaseBackupCounts,
  warnings: string[],
): Promise<IdMap> {
  const map: IdMap = new Map();
  for (const rec of rowsOf(raw)) {
    const id = requireId(rec);
    const name = str(rec.name).trim();
    if (!id || !name) {
      warnings.push("Пропущен комплект без id или названия");
      continue;
    }
    const dumpCategoryId = optStr(rec.categoryId);
    const categoryId = dumpCategoryId
      ? mapped(categoryIds, dumpCategoryId)
      : null;
    const data = {
      name,
      description: optStr(rec.description),
      categoryId,
      basePrice: optNum(rec.basePrice),
      active: bool(rec.active, true),
      showInCatalog: bool(rec.showInCatalog, false),
      sortOrder: int(rec.sortOrder, 0),
    };
    const existing = await tx.kit.findUnique({ where: { id } });
    if (existing) {
      map.set(id, existing.id);
      await tx.kit.update({ where: { id: existing.id }, data });
    } else {
      map.set(id, id);
      await tx.kit.create({
        data: { id, ...data, createdAt: asDate(rec.createdAt) },
      });
    }
    counts.kits += 1;
  }
  return map;
}

async function importKitComponents(
  tx: Prisma.TransactionClient,
  raw: unknown[],
  kitIds: IdMap,
  itemIds: IdMap,
  counts: DatabaseBackupCounts,
  warnings: string[],
) {
  for (const rec of rowsOf(raw)) {
    const kitId = mapped(kitIds, str(rec.kitId));
    const catalogItemId = mapped(itemIds, str(rec.catalogItemId));
    if (!kitId || !catalogItemId) {
      warnings.push("Пропущен состав комплекта: нет комплекта или позиции");
      continue;
    }
    await tx.kitComponent.upsert({
      where: { kitId_catalogItemId: { kitId, catalogItemId } },
      create: {
        kitId,
        catalogItemId,
        qty: num(rec.qty, 1),
      },
      update: { qty: num(rec.qty, 1) },
    });
    counts.kitComponents += 1;
  }
}

async function importClients(
  tx: Prisma.TransactionClient,
  raw: unknown[],
  counts: DatabaseBackupCounts,
  warnings: string[],
): Promise<IdMap> {
  const map: IdMap = new Map();
  for (const rec of rowsOf(raw)) {
    const id = requireId(rec);
    const companyName = str(rec.companyName).trim();
    if (!id || !companyName) {
      warnings.push("Пропущен клиент без id или названия");
      continue;
    }
    const data = {
      companyName,
      contactName: str(rec.contactName),
      phone: str(rec.phone),
      email: str(rec.email),
      comment: str(rec.comment),
      inn: str(rec.inn),
      legalAddress: str(rec.legalAddress),
      legalDetails: str(rec.legalDetails),
      active: bool(rec.active, true),
      ...(typeof rec.cabinetAbout === "string"
        ? { cabinetAbout: str(rec.cabinetAbout).slice(0, 2000) }
        : {}),
      ...(typeof rec.cabinetNote === "string"
        ? { cabinetNote: str(rec.cabinetNote).slice(0, 4000) }
        : {}),
    };
    const existing = await tx.client.findUnique({ where: { id } });
    if (existing) {
      map.set(id, existing.id);
      await tx.client.update({ where: { id }, data });
    } else {
      map.set(id, id);
      await tx.client.create({
        data: { id, ...data, createdAt: asDate(rec.createdAt) },
      });
    }
    counts.clients += 1;
  }
  return map;
}

async function importClientLegalEntities(
  tx: Prisma.TransactionClient,
  raw: unknown[],
  clientIds: IdMap,
  counts: DatabaseBackupCounts,
  warnings: string[],
) {
  for (const rec of rowsOf(raw)) {
    const id = requireId(rec);
    const clientId = mapped(clientIds, str(rec.clientId));
    const name = str(rec.name).trim();
    if (!id || !clientId || !name) {
      warnings.push("Пропущено юрлицо клиента: нет клиента или названия");
      continue;
    }
    const data = {
      clientId,
      name,
      inn: str(rec.inn),
      legalAddress: str(rec.legalAddress),
      legalDetails: str(rec.legalDetails),
      sortOrder: int(rec.sortOrder, 0),
    };
    const existing = await tx.clientLegalEntity.findUnique({ where: { id } });
    if (existing) {
      await tx.clientLegalEntity.update({ where: { id }, data });
    } else {
      await tx.clientLegalEntity.create({
        data: { id, ...data, createdAt: asDate(rec.createdAt) },
      });
    }
    counts.clientLegalEntities += 1;
  }

  const pending = await tx.client.findMany({
    where: {
      legalEntities: { none: {} },
      OR: [
        { inn: { not: "" } },
        { legalAddress: { not: "" } },
        { legalDetails: { not: "" } },
      ],
    },
    select: {
      id: true,
      companyName: true,
      inn: true,
      legalAddress: true,
      legalDetails: true,
    },
  });
  for (const c of pending) {
    await tx.clientLegalEntity.create({
      data: {
        clientId: c.id,
        name: c.companyName,
        inn: c.inn,
        legalAddress: c.legalAddress,
        legalDetails: c.legalDetails,
      },
    });
    counts.clientLegalEntities += 1;
  }
}

async function importSubcontractors(
  tx: Prisma.TransactionClient,
  raw: unknown[],
  counts: DatabaseBackupCounts,
  warnings: string[],
): Promise<IdMap> {
  const map: IdMap = new Map();
  const seenName = new Map<string, string>();
  for (const rec of rowsOf(raw)) {
    const id = requireId(rec);
    const name = str(rec.name).trim().replace(/\s+/g, " ");
    if (!id || !name) {
      warnings.push("Пропущен субподрядчик без id или названия");
      continue;
    }
    const data = {
      name,
      contact: str(rec.contact),
      phone: str(rec.phone),
      comment: str(rec.comment),
      active: bool(rec.active, true),
    };
    const nameKey = name.toLowerCase();
    const byId = await tx.subcontractor.findUnique({ where: { id } });
    const byName = byId
      ? null
      : await tx.subcontractor.findFirst({
          where: { name: { equals: name, mode: "insensitive" } },
        });
    const targetId = seenName.get(nameKey) ?? byName?.id ?? byId?.id ?? null;
    if (targetId) {
      map.set(id, targetId);
      seenName.set(nameKey, targetId);
      await tx.subcontractor.update({ where: { id: targetId }, data });
    } else {
      await tx.subcontractor.create({
        data: { id, ...data, createdAt: asDate(rec.createdAt) },
      });
      map.set(id, id);
      seenName.set(nameKey, id);
    }
    counts.subcontractors += 1;
  }
  return map;
}

async function importFreelancers(
  tx: Prisma.TransactionClient,
  raw: unknown[],
  counts: DatabaseBackupCounts,
  warnings: string[],
): Promise<IdMap> {
  const map: IdMap = new Map();
  const seenName = new Map<string, string>();
  for (const rec of rowsOf(raw)) {
    const id = requireId(rec);
    const name = normalizeFreelancerName(str(rec.name));
    if (!id || !name) {
      warnings.push("Пропущен фрилансер без id или ФИО");
      continue;
    }
    const data = {
      name,
      comment: str(rec.comment),
      active: bool(rec.active, true),
    };
    const nameKey = name.toLowerCase();
    const byId = await tx.freelancer.findUnique({ where: { id } });
    const byNameId =
      seenName.get(nameKey) ?? (await freelancerIdByUniqueName(tx, name));
    const targetId = byNameId ?? byId?.id ?? null;
    if (targetId) {
      map.set(id, targetId);
      seenName.set(nameKey, targetId);
      await tx.freelancer.update({ where: { id: targetId }, data });
    } else {
      await tx.freelancer.create({
        data: { id, ...data, createdAt: asDate(rec.createdAt) },
      });
      map.set(id, id);
      seenName.set(nameKey, id);
    }
    counts.freelancers += 1;
  }
  return map;
}

async function importFreelancerSpecialties(
  tx: Prisma.TransactionClient,
  raw: unknown[],
  freelancerIds: IdMap,
  specialtyIds: IdMap,
  counts: DatabaseBackupCounts,
  warnings: string[],
) {
  for (const rec of rowsOf(raw)) {
    const freelancerId = mapped(freelancerIds, str(rec.freelancerId));
    const specialtyId = mapped(specialtyIds, str(rec.specialtyId));
    if (!freelancerId || !specialtyId) {
      warnings.push(
        "Пропущена ставка фрилансера: нет фрилансера или специальности",
      );
      continue;
    }
    const data = {
      hourlyRate: num(rec.hourlyRate, 0),
      shiftRate: num(rec.shiftRate, 0),
    };
    await tx.freelancerSpecialty.upsert({
      where: { freelancerId_specialtyId: { freelancerId, specialtyId } },
      create: {
        freelancerId,
        specialtyId,
        ...data,
        createdAt: asDate(rec.createdAt),
      },
      update: data,
    });
    counts.freelancerSpecialties += 1;
  }
}

async function importVenues(
  tx: Prisma.TransactionClient,
  raw: unknown[],
  counts: DatabaseBackupCounts,
  warnings: string[],
): Promise<IdMap> {
  const map: IdMap = new Map();
  for (const rec of rowsOf(raw)) {
    const id = requireId(rec);
    const name = str(rec.name).trim();
    if (!id || !name) {
      warnings.push("Пропущена площадка без id или названия");
      continue;
    }
    const data = {
      name,
      address: str(rec.address),
      mapUrl: str(rec.mapUrl),
      comment: str(rec.comment),
      active: bool(rec.active, true),
    };
    const existing = await tx.venue.findUnique({ where: { id } });
    if (existing) {
      map.set(id, existing.id);
      await tx.venue.update({ where: { id }, data });
    } else {
      map.set(id, id);
      await tx.venue.create({
        data: { id, ...data, createdAt: asDate(rec.createdAt) },
      });
    }
    counts.venues += 1;
  }
  return map;
}

async function importVenuePhotos(
  tx: Prisma.TransactionClient,
  raw: unknown[],
  venueIds: IdMap,
  counts: DatabaseBackupCounts,
  warnings: string[],
) {
  for (const rec of rowsOf(raw)) {
    const id = requireId(rec);
    const venueId = mapped(venueIds, str(rec.venueId));
    if (!id || !venueId) {
      warnings.push("Пропущено фото площадки: нет площадки");
      continue;
    }
    const data = {
      venueId,
      filename: str(rec.filename, "photo"),
      mimeType: str(rec.mimeType, "image/jpeg"),
      size: int(rec.size, 0),
      storagePath: str(rec.storagePath),
      sortOrder: int(rec.sortOrder, 0),
    };
    if (!data.storagePath) {
      warnings.push(`Фото площадки ${id}: нет пути к файлу`);
      continue;
    }
    const existing = await tx.venuePhoto.findUnique({ where: { id } });
    if (existing) {
      await tx.venuePhoto.update({ where: { id }, data });
    } else {
      await tx.venuePhoto.create({
        data: { id, ...data, createdAt: asDate(rec.createdAt) },
      });
    }
    counts.venuePhotos += 1;
  }
}

async function importVehicles(
  tx: Prisma.TransactionClient,
  raw: unknown[],
  counts: DatabaseBackupCounts,
  warnings: string[],
) {
  for (const rec of rowsOf(raw)) {
    const id = requireId(rec);
    const plateNumber = str(rec.plateNumber).trim();
    if (!id || !plateNumber) {
      warnings.push("Пропущен транспорт без id или номера");
      continue;
    }
    const data = {
      plateNumber,
      make: str(rec.make),
      model: str(rec.model),
      series: str(rec.series),
      certificateNumber: str(rec.certificateNumber),
      fuelConsumption: num(rec.fuelConsumption, 0),
      mileage: num(rec.mileage, 0),
      operatingRules: str(rec.operatingRules),
      comment: str(rec.comment),
      active: bool(rec.active, true),
    };
    const byId = await tx.vehicle.findUnique({ where: { id } });
    const byPlate = byId
      ? null
      : await tx.vehicle.findUnique({ where: { plateNumber } });
    const target = byId ?? byPlate;
    if (target) {
      const clash = await tx.vehicle.findFirst({
        where: { plateNumber, NOT: { id: target.id } },
        select: { id: true },
      });
      await tx.vehicle.update({
        where: { id: target.id },
        data: clash ? { ...data, plateNumber: undefined } : data,
      });
    } else {
      await tx.vehicle.create({
        data: { id, ...data, createdAt: asDate(rec.createdAt) },
      });
    }
    counts.vehicles += 1;
  }
}

async function importLegalEntities(
  tx: Prisma.TransactionClient,
  raw: unknown[],
  counts: DatabaseBackupCounts,
  warnings: string[],
): Promise<IdMap> {
  const map: IdMap = new Map();
  for (const rec of rowsOf(raw)) {
    const id = requireId(rec);
    const inn = str(rec.inn).replace(/\D/g, "");
    const shortName = str(rec.shortName).trim();
    if (!id || !inn || !shortName) {
      warnings.push("Пропущено юрлицо без id, ИНН или названия");
      continue;
    }
    const catalogOwnerRaw = rec.catalogOwner;
    const catalogOwner = isCatalogOwnerValue(catalogOwnerRaw)
      ? catalogOwnerRaw
      : null;
    const data = {
      shortName,
      fullName: str(rec.fullName),
      inn,
      ogrnip: str(rec.ogrnip),
      legalAddress: str(rec.legalAddress),
      actualAddress: str(rec.actualAddress),
      phone: str(rec.phone),
      email: str(rec.email),
      catalogOwner,
      signatoryName: str(rec.signatoryName),
      sealPath: optStr(rec.sealPath),
      signaturePath: optStr(rec.signaturePath),
      active: bool(rec.active, true),
    };
    const byId = await tx.legalEntity.findUnique({ where: { id } });
    const byInn = byId
      ? null
      : await tx.legalEntity.findUnique({ where: { inn } });
    const target = byId ?? byInn;
    if (target) {
      map.set(id, target.id);
      await tx.legalEntity.update({ where: { id: target.id }, data });
    } else {
      map.set(id, id);
      await tx.legalEntity.create({
        data: { id, ...data, createdAt: asDate(rec.createdAt) },
      });
    }
    counts.legalEntities += 1;
  }
  return map;
}

async function importLegalEntityAccounts(
  tx: Prisma.TransactionClient,
  raw: unknown[],
  legalIds: IdMap,
  counts: DatabaseBackupCounts,
  warnings: string[],
) {
  for (const rec of rowsOf(raw)) {
    const id = requireId(rec);
    const legalEntityId = mapped(legalIds, str(rec.legalEntityId));
    const account = str(rec.account).replace(/\D/g, "");
    if (!id || !legalEntityId || !account) {
      warnings.push("Пропущен счёт юрлица: нет юрлица или р/с");
      continue;
    }
    const data = {
      label: str(rec.label),
      bankName: str(rec.bankName),
      account,
      corrAccount: str(rec.corrAccount),
      bik: str(rec.bik),
      isDefault: bool(rec.isDefault, false),
      sortOrder: int(rec.sortOrder, 0),
    };
    const byId = await tx.legalEntityBankAccount.findUnique({ where: { id } });
    const byPair = byId
      ? null
      : await tx.legalEntityBankAccount.findUnique({
          where: { legalEntityId_account: { legalEntityId, account } },
        });
    const target = byId ?? byPair;
    if (target) {
      await tx.legalEntityBankAccount.update({
        where: { id: target.id },
        data: { ...data, legalEntityId },
      });
    } else {
      await tx.legalEntityBankAccount.create({
        data: {
          id,
          legalEntityId,
          ...data,
          createdAt: asDate(rec.createdAt),
        },
      });
    }
    counts.legalEntityBankAccounts += 1;
  }
}

async function importEquipmentUnits(
  tx: Prisma.TransactionClient,
  raw: unknown[],
  itemIds: IdMap,
  counts: DatabaseBackupCounts,
  warnings: string[],
) {
  type UnitRow = {
    id: string;
    catalogItemId: string;
    unitNumber: number;
    qrToken: string;
    label: string | null;
    owner: CatalogOwner | null;
    active: boolean;
    inRepair: boolean;
    createdAt?: Date;
  };
  const parsed: UnitRow[] = [];
  for (const rec of rowsOf(raw)) {
    const id = requireId(rec);
    const catalogItemId = mapped(itemIds, str(rec.catalogItemId));
    const unitNumber = int(rec.unitNumber, 0);
    if (!id || !catalogItemId || unitNumber < 1) {
      warnings.push("Пропущена единица оборудования: нет позиции или номера");
      continue;
    }
    parsed.push({
      id,
      catalogItemId,
      unitNumber,
      qrToken: str(rec.qrToken).trim(),
      label: optStr(rec.label),
      owner: ownerOf(rec.owner),
      active: bool(rec.active, true),
      inRepair: bool(rec.inRepair, false),
      createdAt: asDate(rec.createdAt),
    });
  }
  if (parsed.length === 0) return;

  const existing = await tx.equipmentUnit.findMany({
    select: { id: true, catalogItemId: true, unitNumber: true, qrToken: true },
  });
  const byId = new Map(existing.map((u) => [u.id, u]));
  const byPair = new Map(
    existing.map((u) => [`${u.catalogItemId}:${u.unitNumber}`, u]),
  );
  const usedQr = new Set(
    existing.map((u) => u.qrToken).filter((token) => token.length > 0),
  );

  const toCreate: Prisma.EquipmentUnitCreateManyInput[] = [];
  const toUpdate: Array<{ id: string; data: Prisma.EquipmentUnitUpdateInput }> =
    [];

  for (const row of parsed) {
    const target = byId.get(row.id) ?? byPair.get(`${row.catalogItemId}:${row.unitNumber}`);
    const targetId = target?.id ?? row.id;
    let qrToken = row.qrToken;
    if (!qrToken || (usedQr.has(qrToken) && target?.qrToken !== qrToken)) {
      do {
        qrToken = newQrToken();
      } while (usedQr.has(qrToken));
    }
    usedQr.add(qrToken);
    const data = {
      catalogItemId: row.catalogItemId,
      unitNumber: row.unitNumber,
      qrToken,
      label: row.label,
      owner: row.owner,
      active: row.active,
      inRepair: row.inRepair,
    };
    if (target) {
      toUpdate.push({ id: target.id, data });
      byId.set(targetId, {
        id: targetId,
        catalogItemId: row.catalogItemId,
        unitNumber: row.unitNumber,
        qrToken,
      });
      byPair.set(`${row.catalogItemId}:${row.unitNumber}`, {
        id: targetId,
        catalogItemId: row.catalogItemId,
        unitNumber: row.unitNumber,
        qrToken,
      });
    } else {
      toCreate.push({
        id: row.id,
        ...data,
        createdAt: row.createdAt,
      });
      const created = {
        id: row.id,
        catalogItemId: row.catalogItemId,
        unitNumber: row.unitNumber,
        qrToken,
      };
      byId.set(row.id, created);
      byPair.set(`${row.catalogItemId}:${row.unitNumber}`, created);
    }
    counts.equipmentUnits += 1;
  }

  for (let i = 0; i < toCreate.length; i += 200) {
    await tx.equipmentUnit.createMany({
      data: toCreate.slice(i, i + 200),
    });
  }
  for (const row of toUpdate) {
    await tx.equipmentUnit.update({ where: { id: row.id }, data: row.data });
  }
}

async function importEquipmentDocuments(
  tx: Prisma.TransactionClient,
  raw: unknown[],
  itemIds: IdMap,
  userIds: IdMap,
  currentUserId: string,
  counts: DatabaseBackupCounts,
  warnings: string[],
) {
  for (const rec of rowsOf(raw)) {
    const id = requireId(rec);
    const catalogItemId = mapped(itemIds, str(rec.catalogItemId));
    const uploaderId =
      mapped(userIds, str(rec.uploaderId)) || currentUserId;
    if (!id || !catalogItemId) {
      warnings.push("Пропущен документ оборудования: нет позиции");
      continue;
    }
    const storagePath = str(rec.storagePath);
    if (!storagePath) {
      warnings.push(`Документ оборудования ${id}: нет пути к файлу`);
      continue;
    }
    const data = {
      catalogItemId,
      uploaderId,
      filename: str(rec.filename, "file"),
      mimeType: str(rec.mimeType, "application/octet-stream"),
      size: int(rec.size, 0),
      storagePath,
      description: optStr(rec.description),
    };
    const existing = await tx.equipmentDocument.findUnique({ where: { id } });
    if (existing) {
      await tx.equipmentDocument.update({ where: { id }, data });
    } else {
      await tx.equipmentDocument.create({
        data: { id, ...data, createdAt: asDate(rec.createdAt) },
      });
    }
    counts.equipmentDocuments += 1;
  }
}

async function importQuoteTemplates(
  tx: Prisma.TransactionClient,
  raw: unknown[],
  userIds: IdMap,
  currentUserId: string,
  counts: DatabaseBackupCounts,
  warnings: string[],
) {
  for (const rec of rowsOf(raw)) {
    const id = requireId(rec);
    const name = str(rec.name).trim();
    if (!id || !name) {
      warnings.push("Пропущен шаблон сметы без id или названия");
      continue;
    }
    const ownerId = mapped(userIds, str(rec.ownerId)) || currentUserId;
    const data = {
      name,
      ownerId,
      discountPercent: num(rec.discountPercent, 0),
      cashless: bool(rec.cashless, true),
      cashlessPercent: num(rec.cashlessPercent, DEFAULT_CASHLESS_PERCENT),
      notes: notesOf(rec.notes),
      payload: (rec.payload ?? {}) as Prisma.InputJsonValue,
    };
    const existing = await tx.quoteTemplate.findUnique({ where: { id } });
    if (existing) {
      await tx.quoteTemplate.update({ where: { id }, data });
    } else {
      await tx.quoteTemplate.create({
        data: { id, ...data, createdAt: asDate(rec.createdAt) },
      });
    }
    counts.quoteTemplates += 1;
  }
}

