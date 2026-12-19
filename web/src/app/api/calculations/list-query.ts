import type { Prisma } from "@prisma/client";
import { applyManagerAgency } from "@/lib/calc-agency";
import {
  buildFreelancerExpenseInputs,
  buildLaborAndMontageBreakdown,
} from "@/lib/calc-labor";
import { buildCalcLines } from "@/lib/calc-lines";
import type { CatalogOwnerValue } from "@/lib/catalog-owner";
import {
  allocateExpenseInputs,
  buildSummaryPeople,
} from "@/lib/export/calc-summary";
import { blocksInActiveZones } from "@/lib/quote-calc";
import { montageBudgetFromBlocks } from "@/lib/quote-assignment-slots";
import {
  amountsFromOverride,
  attachCogsToBreakdown,
  computeQuoteCalculation,
} from "@/lib/quote-calculation";
import { blockItemKind } from "@/lib/quote-defaults";

/** Порядок строк списка: ближайшая дата мероприятия, затем более новая смета. */
export const calculationListOrderBy = [
  { eventDate: "desc" as const },
  { createdAt: "desc" as const },
] satisfies Prisma.QuoteOrderByWithRelationInput[];

/**
 * Колонки GET /api/calculations.
 * Формулы и JSON ответа читают этот набор; текст ТЗ, табель и служебные поля сметы сюда не входят.
 */
export const calculationListSelect = {
  id: true,
  proposalNumber: true,
  eventName: true,
  date: true,
  eventDate: true,
  createdAt: true,
  client: true,
  lifecycle: true,
  paid: true,
  cashlessPercent: true,
  durationDays: true,
  discountPercent: true,
  sharesCustom: true,
  owner: {
    select: { id: true, name: true, owners: true, agencyPercent: true },
  },
  zones: {
    orderBy: { sortOrder: "asc" as const },
    select: {
      id: true,
      active: true,
      workingDayIndexes: true,
      pricing: true,
    },
  },
  blocks: {
    orderBy: { sortOrder: "asc" as const },
    select: {
      id: true,
      type: true,
      zoneId: true,
      title: true,
      name: true,
      qty: true,
      unitPrice: true,
      cashlessOverride: true,
      dayMode: true,
      dayCoefOverride: true,
      itemKind: true,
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
  calcShares: {
    select: { company: true, percent: true },
  },
  extraExpenses: {
    orderBy: { sortOrder: "asc" as const },
    select: {
      id: true,
      name: true,
      amount: true,
      mode: true,
      company: true,
      owners: true,
      amountShowMaster: true,
      amountDiakom: true,
      amountNeEvent: true,
      payeeKind: true,
      userId: true,
      user: { select: { name: true, firstName: true, lastName: true } },
    },
  },
  calcLineOverrides: {
    select: {
      blockId: true,
      mode: true,
      ownersCustom: true,
      owners: true,
      amountShowMaster: true,
      amountDiakom: true,
      amountNeEvent: true,
      amountSub: true,
      costOverride: true,
      toSub: true,
    },
  },
  calcLineSubAllocations: {
    select: {
      blockId: true,
      subcontractorId: true,
      amount: true,
    },
  },
  assignments: {
    select: {
      id: true,
      userId: true,
      specialtyId: true,
      payMode: true,
      hours: true,
      rateOverride: true,
      payCoef: true,
      bonus: true,
      montageAmount: true,
      demontageAmount: true,
      isFreelancer: true,
      freelancerName: true,
      owners: true,
      kind: true,
      zoneId: true,
      onMount: true,
      onDemount: true,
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
} satisfies Prisma.QuoteSelect;

export type CalculationListQuote = Prisma.QuoteGetPayload<{
  select: typeof calculationListSelect;
}>;

export function calculationListTotals(
  rows: ReadonlyArray<{
    payable: number;
    expensesTotal: number;
    laborTotal: number;
    agencyTotal: number;
    netTotal: number;
  }>,
) {
  return {
    payable: rows.reduce((s, r) => s + r.payable, 0),
    expensesTotal: rows.reduce((s, r) => s + r.expensesTotal, 0),
    laborTotal: rows.reduce((s, r) => s + r.laborTotal, 0),
    agencyTotal: rows.reduce((s, r) => s + r.agencyTotal, 0),
    netTotal: rows.reduce((s, r) => s + r.netTotal, 0),
  };
}

export function mapCalculationListQuote(q: CalculationListQuote) {
  const activeBlocks = blocksInActiveZones(q.zones, q.blocks);
  const activeAssignments = blocksInActiveZones(q.zones, q.assignments);
  const lines = buildCalcLines(
    activeBlocks,
    q.calcLineOverrides,
    q.calcLineSubAllocations,
  );
  const freelancerExpenses = buildFreelancerExpenseInputs(activeAssignments);
  const baseCalc = computeQuoteCalculation({
    cashless: false,
    cashlessPercent: q.cashlessPercent,
    durationDays: q.durationDays,
    discountPercent: q.discountPercent,
    lines,
    expenses: [
      ...q.extraExpenses.map((e) => ({
        ...e,
        owners: e.owners as CatalogOwnerValue[],
        amounts: amountsFromOverride(e),
      })),
      ...freelancerExpenses,
    ],
    sharesCustom: q.sharesCustom,
    customShares: q.calcShares,
    zones: q.zones,
  });

  const revenueByCompany: Partial<Record<CatalogOwnerValue, number>> = {};
  const expensesByCompany: Partial<Record<CatalogOwnerValue, number>> = {};
  for (const b of baseCalc.breakdown) {
    revenueByCompany[b.company] = b.revenue;
    expensesByCompany[b.company] = b.expenses;
  }

  const laborMontage = buildLaborAndMontageBreakdown({
    assignments: activeAssignments,
    revenueByCompany,
    expensesByCompany,
    montageBudget: montageBudgetFromBlocks(
      activeBlocks.map((b) => ({
        type: b.type,
        name: b.name,
        title: b.title,
        qty: b.qty,
        unitPrice: b.unitPrice,
        dayMode: b.dayMode,
        dayCoefOverride: b.dayCoefOverride,
        itemKind: blockItemKind(b),
        catalogName: b.catalogItem?.name ?? null,
        zoneId: b.zoneId,
        montageCost: b.catalogItem?.montageCost ?? null,
        formsMontageTotal: b.catalogItem?.formsMontageTotal ?? false,
        kitComponents: (b.kit?.components ?? []).map((part) => ({
          qty: part.qty,
          montageCost: part.catalogItem?.montageCost ?? null,
        })),
      })),
      q.durationDays,
    ),
  });

  const withPercents = laborMontage.breakdown.map((row) => {
    const base = baseCalc.breakdown.find((b) => b.company === row.company);
    return {
      ...row,
      autoPercent: base?.autoPercent ?? 0,
      percent: base?.percent ?? 0,
    };
  });

  const { breakdown, agency, agencyDeductedTotal } = applyManagerAgency(
    withPercents,
    q.owner.owners as CatalogOwnerValue[],
    q.owner.agencyPercent,
  );
  const breakdownWithCogs = attachCogsToBreakdown(breakdown, baseCalc);
  const extraByCompany = allocateExpenseInputs(
    q.extraExpenses.map((e) => ({
      name: e.name,
      amount: e.amount,
      mode: e.mode,
      owners: e.owners as CatalogOwnerValue[],
      company: e.company,
      amounts: amountsFromOverride(e),
    })),
    revenueByCompany,
  );
  const people = buildSummaryPeople(
    laborMontage.assignmentRows,
    revenueByCompany,
  );

  return {
    id: q.id,
    proposalNumber: q.proposalNumber,
    eventName: q.eventName,
    date: q.date,
    eventDate: q.eventDate,
    createdAt: q.createdAt,
    client: q.client,
    lifecycle: q.lifecycle,
    paid: q.paid,
    owner: {
      id: q.owner.id,
      name: q.owner.name,
      owners: q.owner.owners as CatalogOwnerValue[],
      agencyPercent: q.owner.agencyPercent,
    },
    expensesCount: q.extraExpenses.length,
    ...baseCalc,
    breakdown: breakdownWithCogs,
    laborTotal: laborMontage.laborTotal,
    montageTotal: laborMontage.montageTotal,
    montageBudget: laborMontage.montageBudget,
    montageActual: laborMontage.montageActual,
    montageOverage: laborMontage.montageOverage,
    agencyTotal: agency.total,
    agencyDeductedTotal,
    agency,
    netTotal: Math.round(
      baseCalc.payable -
        baseCalc.cogsTotal -
        baseCalc.expensesTotal -
        laborMontage.laborTotal -
        laborMontage.montageTotal -
        agencyDeductedTotal,
    ),
    sharesCustom: q.sharesCustom,
    extraByCompany,
    people,
    expenseItems: q.extraExpenses.map((expense) => ({
      key: expense.id,
      name: expense.name.trim() || "Расход",
      byCompany: allocateExpenseInputs(
        [
          {
            name: expense.name,
            amount: expense.amount,
            mode: expense.mode,
            owners: expense.owners as CatalogOwnerValue[],
            company: expense.company,
            amounts: amountsFromOverride(expense),
          },
        ],
        revenueByCompany,
      ),
      personKey:
        (expense.payeeKind === "RENTAL" || expense.payeeKind === "COMPENSATION") &&
        expense.userId
          ? `st:${expense.userId}`
          : null,
      personName: expense.user
        ? [expense.user.lastName, expense.user.firstName].filter(Boolean).join(" ") ||
          expense.user.name
        : "",
    })),
  };
}
