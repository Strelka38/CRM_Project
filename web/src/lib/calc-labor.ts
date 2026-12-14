import {
  allocateByRevenueShare,
  allocateLaborByEmployeeOwners,
  CATALOG_OWNERS,
  CATALOG_OWNER_VALUES,
  emptyOwnerAmounts,
  roundOwnerTotals,
  splitAmongOwners,
  type CatalogOwnerValue,
} from "@/lib/catalog-owner";
import {
  calcAssignmentBasePay,
  calcAssignmentPay,
  countedDemontageAmount,
  countedMontageAmount,
} from "@/lib/payroll";
import type { CalcExpenseInput } from "@/lib/quote-calculation";
import {
  assignmentDisplayName,
  assignmentKind,
  assignmentOwners,
  assignmentRates,
  isFreelancerAssignment,
  type AssignmentLike,
} from "@/lib/quote-assignments";

export function buildAssignmentLaborRows(assignments: AssignmentLike[]) {
  return assignments.map((a) => {
    const rates = assignmentRates(a);
    const rateOverride =
      a.rateOverride == null || Number.isNaN(Number(a.rateOverride))
        ? null
        : Math.max(0, Number(a.rateOverride));
    const defaultBase = calcAssignmentBasePay({
      payMode: a.payMode,
      hours: a.hours,
      rateOverride: null,
      hourlyRate: rates.hourlyRate,
      shiftRate: rates.shiftRate,
    });
    const basePay = calcAssignmentBasePay({
      payMode: a.payMode,
      hours: a.hours,
      rateOverride,
      payCoef: a.payCoef,
      hourlyRate: rates.hourlyRate,
      shiftRate: rates.shiftRate,
    });
    const bonus = Math.max(0, Number(a.bonus) || 0);
    const montageAmount = countedMontageAmount(a);
    // Отдельная сумма демонтажа входит в калькуляцию, даже если маркер «Д»
    // не проставлен. Иначе факт монтажных её теряет и страница может считать
    // смену неполной.
    const demontageAmount = Math.max(
      countedDemontageAmount(a),
      Math.max(0, Number(a.demontageAmount) || 0),
    );
    const pay = calcAssignmentPay({
      payMode: a.payMode,
      hours: a.hours,
      rateOverride,
      payCoef: a.payCoef,
      hourlyRate: rates.hourlyRate,
      shiftRate: rates.shiftRate,
      bonus,
    });
    const owners = assignmentOwners(a);
    return {
      id: a.id,
      userId: a.userId ?? a.user?.id ?? "",
      userName: assignmentDisplayName(a) || "не назначен",
      specialtyId: a.specialtyId,
      specialtyName: a.specialty?.name ?? "",
      kind: assignmentKind(a),
      onMount: a.onMount ?? null,
      onDemount: a.onDemount ?? null,
      payMode: a.payMode,
      hours: a.hours,
      owners,
      isFreelancer: isFreelancerAssignment(a),
      vacant: !a.userId && !isFreelancerAssignment(a),
      basePay: Math.round(basePay),
      defaultBase: Math.round(defaultBase),
      payCoef: a.payCoef ?? null,
      rateOverride,
      bonus: Math.round(bonus),
      montageAmount: Math.round(montageAmount),
      demontageAmount: Math.round(demontageAmount),
      pay: Math.round(pay),
      hourlyRate: rates.hourlyRate,
      shiftRate: rates.shiftRate,
      employeeNote: a.employeeNote ?? "",
      employeeReport: a.employeeReport ?? "",
      montageRequest: Math.round(Math.max(0, Number(a.montageRequest) || 0)),
    };
  });
}

/** Allocate amounts to companies by employee firm tags. */
export function allocateByEmployeeOwners(
  items: Array<{ amount: number; owners: CatalogOwnerValue[] | null | undefined }>,
): {
  byCompany: Record<CatalogOwnerValue, number>;
  untagged: number;
  total: number;
} {
  const byCompany = emptyOwnerAmounts();
  let untagged = 0;
  let total = 0;
  for (const item of items) {
    const amount = Math.max(0, Number(item.amount) || 0);
    if (amount <= 0) continue;
    total += amount;
    const split = splitAmongOwners(amount, item.owners);
    const keys = Object.keys(split) as CatalogOwnerValue[];
    if (keys.length === 0) {
      untagged += amount;
      continue;
    }
    for (const k of keys) {
      byCompany[k] += split[k] ?? 0;
    }
  }
  return { byCompany, untagged, total };
}

export function montageActualFromAssignments(assignments: AssignmentLike[]): number {
  const rows = buildAssignmentLaborRows(assignments);
  let actual = 0;
  for (const r of rows) {
    if (r.kind === "MOUNT") {
      actual += r.pay + r.montageAmount + r.demontageAmount;
    } else if (!r.isFreelancer) {
      actual += r.montageAmount + r.demontageAmount;
    }
  }
  return Math.round(actual);
}

export function montageOverage(budget: number, actual: number): number {
  return Math.max(0, Math.round(actual) - Math.round(budget));
}

export type FirmMoney = {
  total: number;
  byCompany: Record<CatalogOwnerValue, number>;
  untagged: number;
};

export type PaySplitRow = {
  kind?: string | null;
  isFreelancer?: boolean;
  pay: number;
  montageAmount?: number | null;
  demontageAmount?: number | null;
  owners: CatalogOwnerValue[] | null | undefined;
};

export function emptyFirmMoney(): FirmMoney {
  return { total: 0, byCompany: emptyOwnerAmounts(), untagged: 0 };
}

export function firmMoney(
  total: number,
  byCompany?: Partial<Record<CatalogOwnerValue, number>> | null,
  untagged = 0,
): FirmMoney {
  const amounts = emptyOwnerAmounts();
  for (const company of CATALOG_OWNER_VALUES) {
    amounts[company] = Math.max(0, Math.round(Number(byCompany?.[company]) || 0));
  }
  return {
    total: Math.max(0, Math.round(Number(total) || 0)),
    byCompany: amounts,
    untagged: Math.max(0, Math.round(Number(untagged) || 0)),
  };
}

/** Факт монтажа: монтажники целиком и монтажные доплаты остальных. */
export function montagePayItems(rows: PaySplitRow[]) {
  const items: Array<{ amount: number; owners: CatalogOwnerValue[] | null | undefined }> = [];
  for (const row of rows) {
    const montage =
      Math.max(0, Number(row.montageAmount) || 0) +
      Math.max(0, Number(row.demontageAmount) || 0);
    if (row.kind === "MOUNT") {
      items.push({ amount: Math.max(0, row.pay) + montage, owners: row.owners });
    } else if (!row.isFreelancer && montage > 0) {
      items.push({ amount: montage, owners: row.owners });
    }
  }
  return items;
}

/** Факт смен: ЗП участников шоу, включая фриланс. Без монтажников. */
export function shiftPayItems(rows: PaySplitRow[]) {
  return rows
    .filter((row) => row.kind !== "MOUNT")
    .map((row) => ({
      amount: Math.max(0, Number(row.pay) || 0),
      owners: row.owners,
    }));
}

export function actualByCompany(
  items: Array<{ amount: number; owners: CatalogOwnerValue[] | null | undefined }>,
  revenueByCompany: Partial<Record<CatalogOwnerValue, number>>,
): FirmMoney {
  const alloc = allocateByEmployeeOwners(items);
  const fallback = allocateByRevenueShare(alloc.untagged, revenueByCompany);
  const raw = emptyOwnerAmounts();
  let fallbackSum = 0;
  for (const company of CATALOG_OWNER_VALUES) {
    const share = fallback[company] ?? 0;
    raw[company] = (alloc.byCompany[company] ?? 0) + share;
    fallbackSum += share;
  }
  return roundOwnerTotals(raw, alloc.untagged - fallbackSum, alloc.total);
}

export function overageByCompany(budget: FirmMoney, actual: FirmMoney): FirmMoney {
  const byCompany = emptyOwnerAmounts();
  let total = 0;
  for (const company of CATALOG_OWNER_VALUES) {
    byCompany[company] = montageOverage(
      budget.byCompany[company] ?? 0,
      actual.byCompany[company] ?? 0,
    );
    total += byCompany[company];
  }
  const untagged = montageOverage(budget.untagged, actual.untagged);
  return { total: total + untagged, byCompany, untagged };
}

/** Итого строки сотрудника: база + премия + монтажные. Не входит в laborTotal. */
export function staffAssignmentTotal(row: {
  basePay: number;
  bonus?: number | null;
  montageAmount?: number | null;
  demontageAmount?: number | null;
}): number {
  return Math.round(
    Math.max(0, Number(row.basePay) || 0) +
      Math.max(0, Number(row.bonus) || 0) +
      Math.max(0, Number(row.montageAmount) || 0) +
      Math.max(0, Number(row.demontageAmount) || 0),
  );
}

export function buildLaborAndMontageBreakdown(input: {
  assignments: AssignmentLike[];
  revenueByCompany: Partial<Record<CatalogOwnerValue, number>>;
  expensesByCompany: Partial<Record<CatalogOwnerValue, number>>;
  montageBudget?: number;
  montageBudgetByCompany?: Partial<Record<CatalogOwnerValue, number>> | null;
  montageBudgetUntagged?: number;
  shiftBudget?: number;
  shiftBudgetByCompany?: Partial<Record<CatalogOwnerValue, number>> | null;
  shiftBudgetUntagged?: number;
}) {
  const assignmentRows = buildAssignmentLaborRows(input.assignments);
  const eventStaff = assignmentRows.filter(
    (a) => !a.isFreelancer && a.kind !== "MOUNT",
  );
  const mountStaff = assignmentRows.filter(
    (a) => !a.isFreelancer && a.kind === "MOUNT",
  );
  const laborAlloc = allocateLaborByEmployeeOwners(
    eventStaff.map((a) => ({ pay: a.pay, owners: a.owners })),
  );
  const untaggedLabor = allocateByRevenueShare(
    laborAlloc.untagged,
    input.revenueByCompany,
  );

  const montageItems = [
    ...eventStaff.map((a) => ({
      amount: a.montageAmount + a.demontageAmount,
      owners: a.owners,
    })),
    ...mountStaff.map((a) => ({
      amount: a.pay + a.montageAmount + a.demontageAmount,
      owners: a.owners,
    })),
    ...assignmentRows
      .filter((a) => a.isFreelancer && a.kind === "MOUNT")
      .map((a) => ({
        amount: a.pay + a.montageAmount + a.demontageAmount,
        owners: a.owners,
      })),
  ];
  const montageAlloc = allocateByEmployeeOwners(montageItems);
  const untaggedMontage = allocateByRevenueShare(
    montageAlloc.untagged,
    input.revenueByCompany,
  );

  const montageBudget = Math.max(0, Math.round(Number(input.montageBudget) || 0));
  const montageActual = montageActualFromAssignments(input.assignments);
  const overage = montageOverage(montageBudget, montageActual);
  const overageShare = allocateByRevenueShare(overage, input.revenueByCompany);
  const montageBudgetSplit = firmMoney(
    montageBudget,
    input.montageBudgetByCompany,
    input.montageBudgetUntagged,
  );
  const montageActualSplit = actualByCompany(montageItems, input.revenueByCompany);
  const montageOverageSplit = overageByCompany(montageBudgetSplit, montageActualSplit);
  const shiftBudgetSplit = firmMoney(
    input.shiftBudget ?? 0,
    input.shiftBudgetByCompany,
    input.shiftBudgetUntagged,
  );
  const shiftActualSplit = actualByCompany(
    shiftPayItems(assignmentRows),
    input.revenueByCompany,
  );
  const shiftOverageSplit = overageByCompany(shiftBudgetSplit, shiftActualSplit);

  const breakdown = CATALOG_OWNERS.map((c) => {
    const revenue = input.revenueByCompany[c.value] ?? 0;
    const expenses = input.expensesByCompany[c.value] ?? 0;
    const laborCost = Math.round(
      (laborAlloc.byCompany[c.value] ?? 0) + (untaggedLabor[c.value] ?? 0),
    );
    const montageCost = Math.round(
      (montageAlloc.byCompany[c.value] ?? 0) +
        (untaggedMontage[c.value] ?? 0),
    );
    if (
      revenue <= 0 &&
      expenses <= 0 &&
      laborCost <= 0 &&
      montageCost <= 0
    ) {
      return null;
    }
    return {
      company: c.value,
      label: c.label,
      short: c.short,
      revenue,
      expenses,
      laborCost,
      montageCost,
      montageOverage: Math.round(overageShare[c.value] ?? 0),
      net: Math.round(revenue - expenses - laborCost - montageCost),
    };
  }).filter(Boolean) as Array<{
    company: CatalogOwnerValue;
    label: string;
    short: string;
    revenue: number;
    expenses: number;
    laborCost: number;
    montageCost: number;
    montageOverage: number;
    net: number;
  }>;

  return {
    assignmentRows,
    laborTotal: Math.round(laborAlloc.total),
    montageTotal: Math.round(montageAlloc.total),
    montageBudget,
    montageActual,
    montageOverage: overage,
    montageSplit: {
      budget: montageBudgetSplit,
      actual: montageActualSplit,
      overage: montageOverageSplit,
    },
    shiftSplit: {
      budget: shiftBudgetSplit,
      actual: shiftActualSplit,
      overage: shiftOverageSplit,
    },
    breakdown,
    netTotal: breakdown.reduce((s, b) => s + b.net, 0),
  };
}

/** Фрилансеры EVENT — в расход. MOUNT-фриланс входит в факт монтажа, не дублируем. */
export function buildFreelancerExpenseInputs(
  assignments: AssignmentLike[],
): CalcExpenseInput[] {
  const rows = buildAssignmentLaborRows(assignments).filter(
    (a) => a.isFreelancer && a.kind !== "MOUNT",
  );
  const out: CalcExpenseInput[] = [];
  let sort = 10_000;
  for (const r of rows) {
    if (r.pay > 0) {
      out.push({
        name: `Фриланс: ${r.userName}${
          r.specialtyName ? ` · ${r.specialtyName}` : ""
        }`,
        amount: r.pay,
        owners: r.owners,
        mode: "SHARE",
        freelance: true,
        sortOrder: sort++,
      });
    }
    if (r.montageAmount + r.demontageAmount > 0) {
      out.push({
        name: `Монтаж (фриланс): ${r.userName}`,
        amount: r.montageAmount + r.demontageAmount,
        owners: r.owners,
        mode: "SHARE",
        freelance: true,
        sortOrder: sort++,
      });
    }
  }
  return out;
}
