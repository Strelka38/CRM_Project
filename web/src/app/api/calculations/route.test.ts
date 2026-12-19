import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Prisma, PrismaClient } from "@prisma/client";
import {
  calculationListOrderBy,
  calculationListSelect,
  calculationListTotals,
  mapCalculationListQuote,
  type CalculationListQuote,
} from "./list-query";

const RESPONSE_KEYS = [
  "agency",
  "agencyDeductedTotal",
  "agencyTotal",
  "autoShares",
  "breakdown",
  "client",
  "cogsTotal",
  "companiesPresent",
  "createdAt",
  "date",
  "discount",
  "eventDate",
  "eventName",
  "expenseItems",
  "expensesCount",
  "expensesTotal",
  "extraByCompany",
  "id",
  "laborTotal",
  "lifecycle",
  "marginTotal",
  "montageActual",
  "montageBudget",
  "montageOverage",
  "montageTotal",
  "netTotal",
  "owner",
  "paid",
  "payable",
  "people",
  "proposalNumber",
  "sharesCustom",
  "subExpenseTotal",
  "subIncomeTotal",
  "subRemainder",
  "subtotal",
  "unassignedRevenue",
];

/** Предыдущая выборка списка: include тащил все скаляры сметы, строк и назначений. */
const listIncludeBefore = {
  owner: {
    select: { id: true, name: true, owners: true, agencyPercent: true },
  },
  zones: {
    orderBy: { sortOrder: "asc" as const },
    select: {
      id: true,
      name: true,
      sortOrder: true,
      active: true,
      workingDayIndexes: true,
      pricing: true,
    },
  },
  blocks: {
    orderBy: { sortOrder: "asc" as const },
    include: {
      catalogItem: {
        select: {
          name: true,
          itemKind: true,
          owners: true,
          costPrice: true,
          montageCost: true,
          formsMontageTotal: true,
        },
      },
      kit: {
        select: {
          components: {
            select: {
              qty: true,
              catalogItem: { select: { owners: true, montageCost: true } },
            },
          },
        },
      },
    },
  },
  calcShares: true,
  extraExpenses: {
    orderBy: { sortOrder: "asc" as const },
    include: {
      user: { select: { id: true, name: true, firstName: true, lastName: true } },
    },
  },
  calcLineOverrides: true,
  calcLineSubAllocations: true,
  assignments: {
    include: {
      specialty: { select: { id: true, name: true } },
      user: {
        select: {
          id: true,
          name: true,
          firstName: true,
          lastName: true,
          owners: true,
          specialties: {
            select: {
              specialtyId: true,
              hourlyRate: true,
              shiftRate: true,
            },
          },
        },
      },
    },
  },
} satisfies Prisma.QuoteInclude;

function jsonBytes(value: unknown): number {
  return Buffer.byteLength(JSON.stringify(value));
}

function projectSelect(value: unknown, select: Record<string, unknown>): unknown {
  if (value == null) return value;
  if (Array.isArray(value)) return value.map((item) => projectSelect(item, select));
  if (typeof value !== "object") return value;
  const out: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(select)) {
    const source = (value as Record<string, unknown>)[key];
    if (child === true) {
      out[key] = source;
      continue;
    }
    if (child && typeof child === "object" && "select" in child) {
      out[key] = projectSelect(
        source,
        (child as { select: Record<string, unknown> }).select,
      );
    }
  }
  return out;
}

function syntheticFullQuote() {
  const hall = "zone-hall";
  const street = "zone-street";
  const equipment = "block-equipment";
  const catalogCost = "block-catalog-cost";
  const zoom = "block-zoom";
  const kit = "block-kit";
  const service = "block-service";
  return {
    id: "quote-synth",
    proposalNumber: "9102",
    eventName: "Синтетика",
    date: "15.06.2026",
    eventDate: new Date("2026-06-15T00:00:00.000Z"),
    createdAt: new Date("2026-06-01T00:00:00.000Z"),
    client: "Синтетика",
    lifecycle: "CONFIRMED",
    paid: false,
    cashless: true,
    cashlessPercent: 18,
    durationDays: 4,
    discountPercent: 10,
    sharesCustom: true,
    brief: "b".repeat(24_000),
    clientBrief: "c".repeat(24_000),
    notes: ["n".repeat(12_000)],
    estimateDisclaimer: "d".repeat(8_000),
    assignmentImportWatermark: { pad: "w".repeat(12_000) },
    specLineOrder: Array.from({ length: 40 }, () => "s".repeat(80)),
    paymentComment: "p".repeat(4_000),
    owner: {
      id: "owner",
      name: "Менеджер Проба",
      owners: ["SHOW_MASTER"],
      agencyPercent: 7,
      passwordHash: "not-loaded",
      comment: "k".repeat(8_000),
    },
    zones: [
      {
        id: hall,
        name: "Зал",
        sortOrder: 0,
        active: true,
        workingDayIndexes: [1],
        pricing: { discountEquipment: 25, coefEquipment: 1 },
        createdAt: new Date("2026-01-01T00:00:00.000Z"),
      },
      {
        id: street,
        name: "Улица",
        sortOrder: 1,
        active: false,
        workingDayIndexes: [],
        pricing: {},
      },
    ],
    blocks: [
      {
        id: equipment,
        type: "ITEM",
        zoneId: hall,
        title: null,
        name: "Массив",
        qty: 2,
        unitPrice: 10_000,
        cashlessOverride: 99,
        dayMode: "FULL_DAYS",
        dayCoefOverride: null,
        itemKind: null,
        quoteId: "quote-synth",
        createdAt: new Date("2026-01-01T00:00:00.000Z"),
        catalogItem: {
          name: "Линейный массив",
          itemKind: "EQUIPMENT",
          owners: ["SHOW_MASTER", "DIAKOM"],
          costPrice: 1800,
          montageCost: 300,
          formsMontageTotal: false,
          comment: "x".repeat(4_000),
        },
        kit: null,
      },
      {
        id: catalogCost,
        type: "ITEM",
        zoneId: hall,
        title: null,
        name: "Монитор",
        qty: 2,
        unitPrice: 4_000,
        cashlessOverride: null,
        dayMode: "FIXED1",
        dayCoefOverride: 1,
        itemKind: null,
        catalogItem: {
          name: "Монитор",
          itemKind: "EQUIPMENT",
          owners: ["SHOW_MASTER"],
          costPrice: 900,
          montageCost: 0,
          formsMontageTotal: false,
        },
        kit: null,
      },
      {
        id: zoom,
        type: "ITEM",
        zoneId: hall,
        title: null,
        name: "Подпись строки",
        qty: 1,
        unitPrice: 2_000,
        cashlessOverride: null,
        dayMode: "FIXED1",
        dayCoefOverride: 1,
        itemKind: null,
        catalogItem: {
          name: "Zoom лицензия",
          itemKind: "CONSUMABLE",
          owners: ["NE_EVENT"],
          costPrice: null,
          montageCost: 0,
          formsMontageTotal: false,
        },
        kit: null,
      },
      {
        id: kit,
        type: "KIT_HEADER",
        zoneId: hall,
        title: "Комплект",
        name: "Комплект",
        qty: 1,
        unitPrice: 5_000,
        cashlessOverride: null,
        dayMode: "FIXED1",
        dayCoefOverride: 1,
        itemKind: null,
        catalogItem: null,
        kit: {
          description: "y".repeat(4_000),
          components: [
            {
              qty: 2,
              catalogItem: { owners: ["DIAKOM"], montageCost: 50, comment: "z" },
            },
          ],
        },
      },
      {
        id: service,
        type: "ITEM",
        zoneId: hall,
        title: null,
        name: "Услуга",
        qty: 1,
        unitPrice: 8_000,
        cashlessOverride: null,
        dayMode: "FIXED1",
        dayCoefOverride: 1,
        itemKind: null,
        catalogItem: {
          name: "Монтаж",
          itemKind: "SERVICE",
          owners: ["SHOW_MASTER"],
          costPrice: null,
          montageCost: 0,
          formsMontageTotal: true,
        },
        kit: null,
      },
      {
        id: "block-hidden",
        type: "ITEM",
        zoneId: street,
        title: null,
        name: "Скрытая зона",
        qty: 1,
        unitPrice: 1_000_000,
        cashlessOverride: null,
        dayMode: "FIXED1",
        dayCoefOverride: 1,
        itemKind: "EQUIPMENT",
        catalogItem: null,
        kit: null,
      },
      {
        id: "block-note",
        type: "NOTE",
        zoneId: hall,
        title: "Заметка",
        name: null,
        qty: 0,
        unitPrice: 0,
        cashlessOverride: null,
        dayMode: "HALF_EXTRA",
        dayCoefOverride: null,
        itemKind: null,
        catalogItem: null,
        kit: null,
      },
    ],
    calcShares: [
      { id: "share-1", quoteId: "quote-synth", company: "SHOW_MASTER", percent: 30, createdAt: new Date() },
      { id: "share-2", quoteId: "quote-synth", company: "DIAKOM", percent: 70, createdAt: new Date() },
    ],
    extraExpenses: [
      {
        id: "exp-transport",
        name: "Транспорт",
        amount: 1_500,
        mode: "SHARE",
        company: null,
        owners: ["DIAKOM"],
        amountShowMaster: 0,
        amountDiakom: 0,
        amountNeEvent: 0,
        payeeKind: "NONE",
        userId: null,
        user: null,
        quoteId: "quote-synth",
        createdAt: new Date(),
      },
      {
        id: "exp-food",
        name: "Питание",
        amount: 0,
        mode: "AMOUNT",
        company: null,
        owners: [],
        amountShowMaster: 400,
        amountDiakom: 100,
        amountNeEvent: 0,
        payeeKind: "NONE",
        userId: null,
        user: null,
      },
      {
        id: "exp-rent",
        name: "Аренда пульта",
        amount: 700,
        mode: "SHARE",
        company: null,
        owners: ["SHOW_MASTER"],
        amountShowMaster: 0,
        amountDiakom: 0,
        amountNeEvent: 0,
        payeeKind: "RENTAL",
        userId: "payee",
        user: { id: "payee", name: "Иван", firstName: "Иван", lastName: "Сотрудник" },
      },
    ],
    calcLineOverrides: [
      {
        id: "ov-1",
        quoteId: "quote-synth",
        blockId: equipment,
        mode: "SHARE",
        ownersCustom: false,
        owners: [],
        amountShowMaster: 0,
        amountDiakom: 0,
        amountNeEvent: 0,
        costOverride: 5_000,
        toSub: true,
        amountSub: 0,
        montageAmount: 77_777,
      },
      {
        id: "ov-2",
        blockId: zoom,
        mode: "AMOUNT",
        ownersCustom: false,
        owners: [],
        amountShowMaster: 0,
        amountDiakom: 0,
        amountNeEvent: 2_000,
        costOverride: null,
        toSub: false,
        amountSub: 0,
        montageAmount: 0,
      },
    ],
    calcLineSubAllocations: [
      {
        blockId: equipment,
        subcontractorId: "sub-1",
        amount: 5_000,
      },
    ],
    assignments: [
      {
        id: "as-shift",
        quoteId: "quote-synth",
        userId: "payee",
        specialtyId: "sp",
        payMode: "SHIFT",
        hours: null,
        rateOverride: null,
        payCoef: 2,
        bonus: 500,
        montageAmount: 200,
        demontageAmount: 40,
        fuelAmount: 99_999,
        employeeNote: "e".repeat(8_000),
        employeeReport: "r".repeat(24_000),
        briefSeenHash: "h".repeat(4_000),
        montageRequest: 12_345,
        isFreelancer: false,
        freelancerName: "",
        owners: [],
        kind: "EVENT",
        zoneId: hall,
        onMount: true,
        onDemount: true,
        specialty: { id: "sp", name: "Звукорежиссёр" },
        user: {
          id: "payee",
          name: "Иван",
          firstName: "Иван",
          lastName: "Сотрудник",
          owners: ["DIAKOM"],
          email: "hidden@local.test",
          specialties: [{ specialtyId: "sp", hourlyRate: 600, shiftRate: 4_500 }],
        },
      },
      {
        id: "as-hourly",
        userId: "payee",
        specialtyId: "sp",
        payMode: "HOURLY",
        hours: 3,
        rateOverride: null,
        payCoef: null,
        bonus: 0,
        montageAmount: 0,
        demontageAmount: 0,
        isFreelancer: false,
        freelancerName: "",
        owners: [],
        kind: "EVENT",
        zoneId: hall,
        onMount: true,
        onDemount: true,
        specialty: { id: "sp", name: "Звукорежиссёр" },
        user: {
          id: "payee",
          name: "Иван",
          firstName: "Иван",
          lastName: "Сотрудник",
          owners: ["DIAKOM"],
          specialties: [{ specialtyId: "sp", hourlyRate: 600, shiftRate: 4_500 }],
        },
      },
      {
        id: "as-freelance",
        userId: null,
        specialtyId: "sp",
        payMode: "SHIFT",
        hours: null,
        rateOverride: 3_200,
        payCoef: null,
        bonus: 0,
        montageAmount: 0,
        demontageAmount: 0,
        isFreelancer: true,
        freelancerName: "Петр Фриланс",
        owners: ["NE_EVENT"],
        kind: "EVENT",
        zoneId: hall,
        onMount: true,
        onDemount: true,
        specialty: { id: "sp", name: "Звукорежиссёр" },
        user: null,
      },
      {
        id: "as-mount",
        userId: "payee",
        specialtyId: "sp",
        payMode: "SHIFT",
        hours: null,
        rateOverride: 1_000,
        payCoef: null,
        bonus: 0,
        montageAmount: 999,
        demontageAmount: 80,
        isFreelancer: false,
        freelancerName: "",
        owners: [],
        kind: "MOUNT",
        zoneId: hall,
        onMount: false,
        onDemount: true,
        specialty: { id: "sp", name: "Монтаж" },
        user: {
          id: "payee",
          name: "Иван",
          firstName: "Иван",
          lastName: "Сотрудник",
          owners: ["DIAKOM"],
          specialties: [{ specialtyId: "sp", hourlyRate: 600, shiftRate: 4_500 }],
        },
      },
      {
        id: "as-hidden",
        userId: "payee",
        specialtyId: "sp",
        payMode: "SHIFT",
        hours: null,
        rateOverride: 0,
        payCoef: null,
        bonus: 50_000,
        montageAmount: 0,
        demontageAmount: 0,
        isFreelancer: false,
        freelancerName: "",
        owners: [],
        kind: "EVENT",
        zoneId: street,
        onMount: true,
        onDemount: true,
        specialty: { id: "sp", name: "Звукорежиссёр" },
        user: {
          id: "payee",
          name: "Иван",
          firstName: "Иван",
          lastName: "Сотрудник",
          owners: ["DIAKOM"],
          specialties: [{ specialtyId: "sp", hourlyRate: 600, shiftRate: 4_500 }],
        },
      },
    ],
  };
}

function assertSensitiveRow(row: ReturnType<typeof mapCalculationListQuote>) {
  assert.deepEqual(Object.keys(row).sort(), RESPONSE_KEYS);
  assert.deepEqual(Object.keys(row.owner).sort(), [
    "agencyPercent",
    "id",
    "name",
    "owners",
  ]);
  assert.ok(row.payable > 0);
  assert.ok(row.payable < 500_000);
  assert.ok(row.cogsTotal > 0);
  assert.ok(row.expensesTotal > 0);
  assert.ok(row.laborTotal > 0);
  assert.ok(row.laborTotal < 40_000);
  assert.ok(row.agencyTotal > 0);
  assert.ok(row.montageBudget > 0);
  assert.equal(row.expensesCount, 3);
  assert.equal(row.expenseItems.length, 3);
  assert.equal(
    row.expenseItems.find((item) => item.name === "Аренда пульта")?.personName,
    "Сотрудник Иван",
  );
  assert.ok(row.people.some((person) => person.name === "Сотрудник Иван"));
  assert.ok(row.people.some((person) => person.name === "Петр Фриланс"));
  assert.equal(Number.isFinite(row.netTotal), true);
}

test("list order stays event date, then created time", () => {
  assert.deepEqual(calculationListOrderBy, [
    { eventDate: "desc" },
    { createdAt: "desc" },
  ]);
});

test("list select keeps formula columns and leaves the brief behind", () => {
  assert.equal(calculationListSelect.id, true);
  assert.equal(calculationListSelect.cashlessPercent, true);
  assert.equal(calculationListSelect.durationDays, true);
  assert.equal(calculationListSelect.discountPercent, true);
  assert.equal(calculationListSelect.sharesCustom, true);
  assert.equal(calculationListSelect.paid, true);
  assert.equal("brief" in calculationListSelect, false);
  assert.equal("clientBrief" in calculationListSelect, false);
  assert.equal("notes" in calculationListSelect, false);
  assert.equal("estimateDisclaimer" in calculationListSelect, false);
  assert.equal("assignmentImportWatermark" in calculationListSelect, false);
  assert.equal("specLineOrder" in calculationListSelect, false);
  assert.equal("cashless" in calculationListSelect, false);
  assert.equal(calculationListSelect.zones.select.active, true);
  assert.equal(calculationListSelect.zones.select.workingDayIndexes, true);
  assert.equal(calculationListSelect.zones.select.pricing, true);
  assert.equal("name" in calculationListSelect.zones.select, false);
  assert.equal(calculationListSelect.blocks.select.qty, true);
  assert.equal(calculationListSelect.blocks.select.dayMode, true);
  assert.equal(calculationListSelect.blocks.select.dayCoefOverride, true);
  assert.equal(calculationListSelect.blocks.select.cashlessOverride, true);
  assert.equal("createdAt" in calculationListSelect.blocks.select, false);
  assert.equal(calculationListSelect.blocks.select.catalogItem.select.costPrice, true);
  assert.equal(calculationListSelect.blocks.select.catalogItem.select.formsMontageTotal, true);
  assert.equal(calculationListSelect.calcLineOverrides.select.costOverride, true);
  assert.equal(calculationListSelect.calcLineOverrides.select.toSub, true);
  assert.equal(calculationListSelect.calcLineOverrides.select.amountSub, true);
  assert.equal(calculationListSelect.calcLineSubAllocations.select.amount, true);
  assert.equal(calculationListSelect.calcLineOverrides.select.amountNeEvent, true);
  assert.equal("montageAmount" in calculationListSelect.calcLineOverrides.select, false);
  assert.equal(calculationListSelect.assignments.select.payMode, true);
  assert.equal(calculationListSelect.assignments.select.payCoef, true);
  assert.equal(calculationListSelect.assignments.select.onMount, true);
  assert.equal(calculationListSelect.assignments.select.kind, true);
  assert.equal("employeeReport" in calculationListSelect.assignments.select, false);
  assert.equal("employeeNote" in calculationListSelect.assignments.select, false);
  assert.equal("fuelAmount" in calculationListSelect.assignments.select, false);
  assert.equal("briefSeenHash" in calculationListSelect.assignments.select, false);
});

test("GET /api/calculations reads the narrow select", () => {
  const src = readFileSync(new URL("./route.ts", import.meta.url), "utf8");
  assert.match(src, /select: calculationListSelect/);
  assert.match(src, /orderBy: calculationListOrderBy/);
  assert.match(src, /mapCalculationListQuote/);
  assert.match(src, /calculationListTotals/);
  assert.doesNotMatch(src, /\binclude\s*:/);
});

test("projected select matches the full quote on synthetic rows", () => {
  const full = syntheticFullQuote();
  const narrow = projectSelect(
    full,
    calculationListSelect as unknown as Record<string, unknown>,
  );
  const fullRow = mapCalculationListQuote(full as unknown as CalculationListQuote);
  const narrowRow = mapCalculationListQuote(narrow as CalculationListQuote);
  assert.equal(fullRow.subExpenseTotal, 5000);
  assert.equal(fullRow.subIncomeTotal, 4500);
  assert.equal(fullRow.subRemainder, -500);
  assert.equal(narrowRow.subExpenseTotal, 5000);
  assert.equal(narrowRow.subIncomeTotal, 4500);
  assert.equal(narrowRow.subRemainder, -500);
  assert.deepEqual(narrowRow, fullRow);
  assert.deepEqual(
    calculationListTotals([narrowRow]),
    calculationListTotals([fullRow]),
  );
  assertSensitiveRow(narrowRow);
  const fullBytes = jsonBytes(full);
  const narrowBytes = jsonBytes(narrow);
  assert.ok(fullBytes - narrowBytes >= 20_000);
  console.log(
    `in-memory calculations select ${fullBytes} -> ${narrowBytes} bytes, totals ${JSON.stringify(calculationListTotals([narrowRow]))}`,
  );
});

function readDotEnvDatabaseUrl(): string {
  try {
    const envPath = join(dirname(fileURLToPath(import.meta.url)), "../../../../.env");
    const line = readFileSync(envPath, "utf8")
      .split("\n")
      .find((row) => row.startsWith("DATABASE_URL="));
    if (!line) return "";
    let value = line.slice("DATABASE_URL=".length).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    return value;
  } catch {
    return "";
  }
}

function isLocalDatabase(url: string): boolean {
  try {
    const host = new URL(url).hostname;
    return host === "localhost" || host === "127.0.0.1" || host === "::1";
  } catch {
    return false;
  }
}

function localDatabaseUrl(): string | null {
  for (const candidate of [process.env.DATABASE_URL, readDotEnvDatabaseUrl()]) {
    if (candidate && isLocalDatabase(candidate)) return candidate;
  }
  return null;
}

class ProbeRollback extends Error {
  constructor(readonly report: string) {
    super("rollback");
  }
}

let prismaRef: PrismaClient | null = null;

test.after(async () => {
  if (!prismaRef) return;
  await prismaRef.$disconnect();
});

test("local synthetic quotes: narrow select matches include totals and shrinks the payload", async (t) => {
  const url = localDatabaseUrl();
  if (!url) {
    t.skip("local database url is not configured");
    return;
  }
  process.env.DATABASE_URL = url;
  const { prisma } = await import("@/lib/db");
  prismaRef = prisma;
  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch {
    t.skip("local postgres is not reachable");
    return;
  }

  const marker = `synth-calc-${randomUUID()}`;
  const emails = [`${marker}@local.test`, `${marker}-payee@local.test`] as const;
  let report = "";
  try {
    await prisma.$transaction(
      async (tx) => {
        report = await compareSeed(tx, marker, emails);
        throw new ProbeRollback(report);
      },
      { timeout: 20_000, maxWait: 10_000 },
    );
    throw new Error("synthetic transaction committed");
  } catch (error) {
    if (!(error instanceof ProbeRollback)) throw error;
    report = error.report;
  } finally {
    await prisma.user.deleteMany({ where: { email: { in: [...emails] } } });
    await prisma.specialty.deleteMany({ where: { name: marker } });
    await prisma.kit.deleteMany({ where: { name: marker } });
    await prisma.catalogCategory.deleteMany({ where: { path: marker } });
  }
  console.log(report);
});

async function compareSeed(
  tx: Prisma.TransactionClient,
  marker: string,
  emails: readonly [string, string],
): Promise<string> {
  const owner = await tx.user.create({
    data: {
      email: emails[0],
      name: "Менеджер Проба",
      firstName: "Проба",
      lastName: "Менеджер",
      passwordHash: "synth-not-used",
      owners: ["SHOW_MASTER"],
      agencyPercent: 7,
    },
    select: { id: true },
  });
  const payee = await tx.user.create({
    data: {
      email: emails[1],
      name: "Иван",
      firstName: "Иван",
      lastName: "Сотрудник",
      passwordHash: "synth-not-used",
      owners: ["DIAKOM"],
    },
    select: { id: true },
  });
  const specialty = await tx.specialty.create({
    data: { name: marker, shiftRate: 4_000, hourlyRate: 500 },
    select: { id: true },
  });
  await tx.userSpecialty.create({
    data: {
      userId: payee.id,
      specialtyId: specialty.id,
      shiftRate: 4_500,
      hourlyRate: 600,
    },
  });
  const category = await tx.catalogCategory.create({
    data: { name: marker, path: marker },
    select: { id: true },
  });
  const arrayItem = await tx.catalogItem.create({
    data: {
      categoryId: category.id,
      name: "Линейный массив",
      itemKind: "EQUIPMENT",
      owners: ["SHOW_MASTER", "DIAKOM"],
      costPrice: 1800,
      montageCost: 300,
      basePrice: 10_000,
    },
    select: { id: true },
  });
  const monitor = await tx.catalogItem.create({
    data: {
      categoryId: category.id,
      name: "Монитор",
      itemKind: "EQUIPMENT",
      owners: ["SHOW_MASTER"],
      costPrice: 900,
      basePrice: 4_000,
    },
    select: { id: true },
  });
  const zoom = await tx.catalogItem.create({
    data: {
      categoryId: category.id,
      name: "Zoom лицензия",
      itemKind: "CONSUMABLE",
      owners: ["NE_EVENT"],
      basePrice: 2_000,
    },
    select: { id: true },
  });
  const part = await tx.catalogItem.create({
    data: {
      categoryId: category.id,
      name: "Компонент",
      itemKind: "COMPONENT",
      owners: ["DIAKOM"],
      montageCost: 50,
      basePrice: 100,
    },
    select: { id: true },
  });
  const mountItem = await tx.catalogItem.create({
    data: {
      categoryId: category.id,
      name: "Монтаж",
      itemKind: "SERVICE",
      owners: ["SHOW_MASTER"],
      formsMontageTotal: true,
      basePrice: 8_000,
    },
    select: { id: true },
  });
  const kit = await tx.kit.create({
    data: {
      name: marker,
      components: { create: [{ catalogItemId: part.id, qty: 2 }] },
    },
    select: { id: true },
  });

  const later = await tx.quote.create({
    data: {
      ownerId: owner.id,
      proposalNumber: "9102",
      eventName: "Синтетика",
      date: "15.06.2026",
      eventDate: new Date("2026-06-15T00:00:00.000Z"),
      client: "Синтетика",
      lifecycle: "CONFIRMED",
      paid: false,
      cashless: true,
      cashlessPercent: 18,
      durationDays: 4,
      discountPercent: 10,
      sharesCustom: true,
      brief: "b".repeat(24_000),
      clientBrief: "c".repeat(24_000),
      notes: ["n".repeat(12_000)],
      estimateDisclaimer: "d".repeat(8_000),
      assignmentImportWatermark: { pad: "w".repeat(12_000) },
      specLineOrder: Array.from({ length: 40 }, () => "s".repeat(80)),
      paymentComment: "p".repeat(4_000),
      zones: {
        create: [
          {
            name: "Зал",
            sortOrder: 0,
            active: true,
            workingDayIndexes: [1],
            pricing: { discountEquipment: 25, coefEquipment: 1 },
          },
          {
            name: "Улица",
            sortOrder: 1,
            active: false,
            pricing: {},
          },
        ],
      },
    },
    select: { id: true, zones: { orderBy: { sortOrder: "asc" }, select: { id: true } } },
  });
  const [hall, street] = later.zones;
  const equipment = await tx.quoteBlock.create({
    data: {
      quoteId: later.id,
      zoneId: hall.id,
      type: "ITEM",
      sortOrder: 0,
      name: "Массив",
      qty: 2,
      unitPrice: 10_000,
      cashlessOverride: 99,
      dayMode: "FULL_DAYS",
      catalogItemId: arrayItem.id,
    },
    select: { id: true },
  });
  await tx.quoteBlock.create({
    data: {
      quoteId: later.id,
      zoneId: hall.id,
      type: "ITEM",
      sortOrder: 1,
      name: "Монитор",
      qty: 2,
      unitPrice: 4_000,
      dayMode: "FIXED1",
      dayCoefOverride: 1,
      catalogItemId: monitor.id,
    },
  });
  const zoomBlock = await tx.quoteBlock.create({
    data: {
      quoteId: later.id,
      zoneId: hall.id,
      type: "ITEM",
      sortOrder: 2,
      name: "Подпись строки",
      qty: 1,
      unitPrice: 2_000,
      dayMode: "FIXED1",
      dayCoefOverride: 1,
      catalogItemId: zoom.id,
    },
    select: { id: true },
  });
  await tx.quoteBlock.create({
    data: {
      quoteId: later.id,
      zoneId: hall.id,
      type: "KIT_HEADER",
      sortOrder: 3,
      name: "Комплект",
      title: "Комплект",
      qty: 1,
      unitPrice: 5_000,
      dayMode: "FIXED1",
      dayCoefOverride: 1,
      kitId: kit.id,
    },
  });
  await tx.quoteBlock.create({
    data: {
      quoteId: later.id,
      zoneId: hall.id,
      type: "ITEM",
      sortOrder: 4,
      name: "Услуга",
      qty: 1,
      unitPrice: 8_000,
      dayMode: "FIXED1",
      dayCoefOverride: 1,
      catalogItemId: mountItem.id,
    },
  });
  await tx.quoteBlock.create({
    data: {
      quoteId: later.id,
      zoneId: street.id,
      type: "ITEM",
      sortOrder: 5,
      name: "Скрытая зона",
      qty: 1,
      unitPrice: 1_000_000,
      dayMode: "FIXED1",
      dayCoefOverride: 1,
      itemKind: "EQUIPMENT",
    },
  });
  await tx.quoteBlock.create({
    data: {
      quoteId: later.id,
      zoneId: hall.id,
      type: "NOTE",
      sortOrder: 6,
      title: "Заметка",
    },
  });
  await tx.quoteCalcLineOverride.create({
    data: {
      quoteId: later.id,
      blockId: equipment.id,
      mode: "SHARE",
      costOverride: 5_000,
      toSub: true,
      montageAmount: 77_777,
    },
  });
  const sub = await tx.subcontractor.create({
    data: { name: marker },
  });
  await tx.quoteCalcLineSubAllocation.create({
    data: {
      quoteId: later.id,
      blockId: equipment.id,
      subcontractorId: sub.id,
      amount: 5_000,
    },
  });
  await tx.quoteCalcLineOverride.create({
    data: {
      quoteId: later.id,
      blockId: zoomBlock.id,
      mode: "AMOUNT",
      amountNeEvent: 2_000,
    },
  });
  await tx.quoteCalcShare.createMany({
    data: [
      { quoteId: later.id, company: "SHOW_MASTER", percent: 30 },
      { quoteId: later.id, company: "DIAKOM", percent: 70 },
    ],
  });
  await tx.quoteExtraExpense.createMany({
    data: [
      {
        quoteId: later.id,
        name: "Транспорт",
        amount: 1_500,
        mode: "SHARE",
        owners: ["DIAKOM"],
        sortOrder: 0,
      },
      {
        quoteId: later.id,
        name: "Питание",
        amount: 0,
        mode: "AMOUNT",
        amountShowMaster: 400,
        amountDiakom: 100,
        sortOrder: 1,
      },
      {
        quoteId: later.id,
        name: "Аренда пульта",
        amount: 700,
        mode: "SHARE",
        owners: ["SHOW_MASTER"],
        payeeKind: "RENTAL",
        userId: payee.id,
        sortOrder: 2,
      },
    ],
  });
  await tx.quoteAssignment.createMany({
    data: [
      {
        quoteId: later.id,
        userId: payee.id,
        specialtyId: specialty.id,
        payMode: "SHIFT",
        payCoef: 2,
        bonus: 500,
        montageAmount: 200,
        demontageAmount: 40,
        fuelAmount: 99_999,
        employeeNote: "e".repeat(8_000),
        employeeReport: "r".repeat(24_000),
        briefSeenHash: "h".repeat(4_000),
        montageRequest: 12_345,
        kind: "EVENT",
        zoneId: hall.id,
        onMount: true,
        onDemount: true,
      },
      {
        quoteId: later.id,
        userId: payee.id,
        specialtyId: specialty.id,
        payMode: "HOURLY",
        hours: 3,
        dayIndex: 1,
        kind: "EVENT",
        zoneId: hall.id,
      },
      {
        quoteId: later.id,
        specialtyId: specialty.id,
        payMode: "SHIFT",
        rateOverride: 3_200,
        isFreelancer: true,
        freelancerName: "Петр Фриланс",
        owners: ["NE_EVENT"],
        kind: "EVENT",
        zoneId: hall.id,
      },
      {
        quoteId: later.id,
        userId: payee.id,
        specialtyId: specialty.id,
        payMode: "SHIFT",
        rateOverride: 1_000,
        montageAmount: 999,
        demontageAmount: 80,
        kind: "MOUNT",
        zoneId: hall.id,
        onMount: false,
        onDemount: true,
      },
      {
        quoteId: later.id,
        userId: payee.id,
        specialtyId: specialty.id,
        payMode: "SHIFT",
        rateOverride: 0,
        bonus: 50_000,
        kind: "EVENT",
        zoneId: street.id,
      },
    ],
  });

  const earlier = await tx.quote.create({
    data: {
      ownerId: owner.id,
      proposalNumber: "9101",
      eventName: "Раньше",
      date: "01.05.2026",
      eventDate: new Date("2026-05-01T00:00:00.000Z"),
      client: "Второй",
      lifecycle: "COMPLETED",
      paid: true,
      durationDays: 1,
      discountPercent: 0,
      sharesCustom: false,
      zones: {
        create: [{ name: "Зал", sortOrder: 0, active: true, pricing: {} }],
      },
    },
    select: { id: true, zones: { select: { id: true } } },
  });
  await tx.quoteBlock.create({
    data: {
      quoteId: earlier.id,
      zoneId: earlier.zones[0].id,
      type: "ITEM",
      sortOrder: 0,
      name: "Стойка",
      qty: 1,
      unitPrice: 1_000,
      dayMode: "FIXED1",
      dayCoefOverride: 1,
      catalogItemId: monitor.id,
    },
  });
  await tx.quoteAssignment.create({
    data: {
      quoteId: earlier.id,
      userId: payee.id,
      specialtyId: specialty.id,
      payMode: "SHIFT",
      kind: "EVENT",
      zoneId: earlier.zones[0].id,
    },
  });

  const where = { id: { in: [later.id, earlier.id] } };
  const [full, narrow] = await Promise.all([
    tx.quote.findMany({
      where,
      orderBy: calculationListOrderBy,
      include: listIncludeBefore,
    }),
    tx.quote.findMany({
      where,
      orderBy: calculationListOrderBy,
      select: calculationListSelect,
    }),
  ]);

  const fullRows = full.map((quote) =>
    mapCalculationListQuote(quote as unknown as CalculationListQuote),
  );
  const narrowRows = narrow.map((quote) => mapCalculationListQuote(quote));
  assert.equal(fullRows[0].subExpenseTotal, 5000);
  assert.equal(fullRows[0].subIncomeTotal, 4500);
  assert.equal(fullRows[0].subRemainder, -500);
  assert.equal(narrowRows[0].subExpenseTotal, 5000);
  assert.equal(narrowRows[0].subIncomeTotal, 4500);
  assert.equal(narrowRows[0].subRemainder, -500);
  assert.deepEqual(narrowRows, fullRows);
  assert.deepEqual(narrowRows.map((row) => row.proposalNumber), ["9102", "9101"]);
  assert.deepEqual(calculationListTotals(narrowRows), calculationListTotals(fullRows));
  assertSensitiveRow(narrowRows[0]);
  assert.equal(narrowRows[1].paid, true);
  assert.equal(narrowRows[1].lifecycle, "COMPLETED");
  assert.ok(calculationListTotals(narrowRows).payable > narrowRows[0].payable);

  const fullQuote = full[0];
  const narrowQuote = narrow[0];
  assert.ok(fullQuote.brief.length >= 24_000);
  assert.equal("brief" in narrowQuote, false);
  assert.ok(fullQuote.blocks.every((block) => block.createdAt instanceof Date));
  assert.ok(narrowQuote.blocks.every((block) => !("createdAt" in block)));
  assert.ok(
    fullQuote.assignments.some((row) => row.employeeReport.length >= 24_000),
  );
  assert.ok(narrowQuote.assignments.every((row) => !("employeeReport" in row)));

  const fullBytes = jsonBytes(full);
  const narrowBytes = jsonBytes(narrow);
  assert.ok(fullBytes - narrowBytes >= 20_000);
  const totals = calculationListTotals(narrowRows);
  return `db calculations select ${fullBytes} -> ${narrowBytes} bytes (−${Math.round((1 - narrowBytes / fullBytes) * 1000) / 10}%), rows ${narrowRows.length}, totals ${JSON.stringify(totals)}`;
}
