import { staffAssignmentTotal } from "@/lib/calc-labor";
import {
  calcDiscountScale,
  discountedIncome,
  lineDisplayIncome,
  lineRecipientOwners,
  splitLineRecipients,
} from "@/lib/calc-line-split";
import { assignedAllocationSum } from "@/lib/calc-subcontract";
import type { LineAmountSplit } from "@/lib/quote-calculation";
import { rentabilityRatio } from "@/lib/rentability";
import type {
  AgencyInfo,
  AssignmentRow,
  AutoExpense,
  CalculationTotals,
  ExpenseRow,
  LineRow,
} from "./types";

const nonNegative = (value: unknown) => Math.max(0, Number(value) || 0);

/** Фактический субподряд строки: выплаты назначенным подрядчикам. */
export function lineCost(
  l: Pick<LineRow, "toSub" | "subAllocations">,
): number {
  if (!l.toSub) return 0;
  return assignedAllocationSum(l.subAllocations);
}

export function lineIncome(
  l: Pick<
    LineRow,
    | "lineTotal"
    | "mode"
    | "owners"
    | "catalogOwners"
    | "amounts"
    | "toSub"
    | "amountSub"
  > & { ownersCustom?: boolean },
  discountScale = 1,
): number {
  return discountedIncome(
    lineDisplayIncome({
      lineTotal: l.lineTotal,
      mode: l.mode,
      owners: lineRecipientOwners(l),
      amounts: l.amounts,
      toSub: l.toSub,
      amountSub: l.toSub ? l.amountSub : 0,
    }),
    discountScale,
  );
}

export function lineSubIncome(
  l: Pick<
    LineRow,
    | "lineTotal"
    | "mode"
    | "owners"
    | "catalogOwners"
    | "amounts"
    | "toSub"
    | "amountSub"
  > & { ownersCustom?: boolean },
  discountScale = 1,
): number {
  if (!l.toSub) return 0;
  return discountedIncome(
    splitLineRecipients({
      lineTotal: l.lineTotal,
      mode: l.mode,
      owners: lineRecipientOwners(l),
      amounts: l.amounts,
      toSub: l.toSub,
      amountSub: l.amountSub,
    }).sub,
    discountScale,
  );
}

/** Сумма рублей, уже разложенная по фирмам и Суб. */
export function lineAmountSum(
  amounts: LineAmountSplit,
  amountSub = 0,
): number {
  return (
    amounts.SHOW_MASTER +
    amounts.DIAKOM +
    amounts.NE_EVENT +
    Math.max(0, Number(amountSub) || 0)
  );
}

/** Сколько не сходится с суммой клиенту. 0 — раскладка закрыта. */
export function lineAmountGap(lineTotal: number, amountSum: number): number {
  return Math.round(lineTotal - amountSum);
}

/** ЗП штата за шоу: база + премия. Без фриланса и монтажников. */
export function staffLaborTotal(assignments: AssignmentRow[]): number {
  return assignments
    .filter((a) => !a.isFreelancer && a.kind !== "MOUNT")
    .reduce((s, a) => s + a.basePay + nonNegative(a.bonus), 0);
}

/** Монтажные: монтажники целиком, у штата — только монтаж/демонтаж. */
export function staffMontageTotal(assignments: AssignmentRow[]): number {
  return assignments.reduce((s, a) => {
    if (a.kind === "MOUNT") {
      return (
        s + a.pay + nonNegative(a.montageAmount) + nonNegative(a.demontageAmount)
      );
    }
    if (a.isFreelancer) return s;
    return s + nonNegative(a.montageAmount) + nonNegative(a.demontageAmount);
  }, 0);
}

export function staffPayableTotal(assignments: AssignmentRow[]): number {
  return assignments.reduce((s, a) => s + staffAssignmentTotal(a), 0);
}

export function freelanceTotal(assignments: AssignmentRow[]): number {
  return assignments
    .filter((a) => a.isFreelancer)
    .reduce(
      (s, a) =>
        s +
        a.basePay +
        nonNegative(a.bonus) +
        nonNegative(a.montageAmount) +
        nonNegative(a.demontageAmount),
      0,
    );
}

/** Доля строки в ЗП штата, %, с одним знаком. */
export function laborPercent(
  a: Pick<AssignmentRow, "basePay" | "bonus">,
  laborTotal: number,
): number {
  const laborPay = a.basePay + (Number(a.bonus) || 0);
  return laborTotal > 0 ? Math.round((laborPay / laborTotal) * 1000) / 10 : 0;
}

/** Аренда считается один раз на человека, даже если у него несколько строк. */
export function rentalTotal(assignments: AssignmentRow[]): number {
  return [
    ...new Map(
      assignments
        .filter((a) => a.userId)
        .map((a) => [a.userId, a.rentalAmount ?? 0]),
    ).values(),
  ].reduce((s, n) => s + n, 0);
}

export function linesCogsTotal(lines: LineRow[]): number {
  return lines.reduce((s, l) => s + Math.max(0, lineCost(l)), 0);
}

export function linesSubIncomeTotal(lines: LineRow[], discountScale = 1): number {
  return lines.reduce((s, l) => s + Math.max(0, lineSubIncome(l, discountScale)), 0);
}

export function extraExpensesTotal(expenses: ExpenseRow[]): number {
  return expenses.reduce((s, e) => s + nonNegative(e.amount), 0);
}

export type CompanyCosts = {
  cogs?: number;
  expenses?: number;
  laborCost?: number;
  montageCost?: number;
  agency?: number;
};

export function companyExpenses(breakdown: CompanyCosts | undefined): number {
  if (!breakdown) return 0;
  return (
    (breakdown.cogs ?? 0) +
    (breakdown.expenses ?? 0) +
    (breakdown.laborCost ?? 0) +
    (breakdown.montageCost ?? 0) +
    (breakdown.agency ?? 0)
  );
}

export type LocalStaffTotals = {
  labor: number;
  montage: number;
  payable: number;
  freelance: number;
};

export function localStaffTotals(assignments: AssignmentRow[]): LocalStaffTotals {
  return {
    labor: staffLaborTotal(assignments),
    montage: staffMontageTotal(assignments),
    payable: staffPayableTotal(assignments),
    freelance: freelanceTotal(assignments),
  };
}

export type DisplayTotals = {
  extraOnly: number;
  laborTotal: number;
  montageTotal: number;
  cogs: number;
  freelance: number;
  agencyTotal: number;
  agencyDeducted: number;
  /** Доход фирм плюс разница Суб. */
  margin: number;
  subIncome: number;
  subRemainder: number;
  netTotal: number;
  projectExpenses: number;
  rentability: number | null;
};

/**
 * Итоги шапки по локальным правкам. Пока строк/назначений нет — берём
 * серверные цифры. Агентские с фирм менеджера режут нетто, остальные — нет.
 */
export function displayTotals(input: {
  calc: CalculationTotals;
  lines: LineRow[];
  expenses: ExpenseRow[];
  assignments: AssignmentRow[];
  autoExpenses: AutoExpense[] | undefined;
  agency: AgencyInfo | undefined;
  staff: LocalStaffTotals;
  linesCogs: number;
}): DisplayTotals {
  const { calc, lines, expenses, assignments, staff } = input;
  const hasStaff = assignments.length > 0;
  const extraOnly = extraExpensesTotal(expenses);
  const laborTotal = hasStaff ? staff.labor : (calc.laborTotal ?? 0);
  const montageTotal = hasStaff ? staff.montage : (calc.montageTotal ?? 0);
  const cogs = lines.length > 0 ? input.linesCogs : (calc.cogsTotal ?? 0);
  const discountScale = calcDiscountScale(calc.subtotal, calc.payable);
  const subIncome =
    lines.length > 0
      ? linesSubIncomeTotal(lines, discountScale)
      : (calc.subIncomeTotal ?? 0);
  const subRemainder = Math.round(subIncome - cogs);
  const freelance = hasStaff
    ? staff.freelance
    : (input.autoExpenses ?? []).reduce((s, e) => s + e.amount, 0);
  const agencyDeducted = input.agency?.deductedTotal ?? 0;
  const agencyTotal = input.agency?.total ?? 0;
  const margin = Math.round(calc.payable - cogs);
  const netTotal = Math.round(
    calc.payable -
      cogs -
      extraOnly -
      freelance -
      laborTotal -
      montageTotal -
      agencyDeducted,
  );
  const projectExpenses =
    cogs + extraOnly + freelance + laborTotal + montageTotal + agencyTotal;
  return {
    extraOnly,
    laborTotal,
    montageTotal,
    cogs,
    freelance,
    agencyTotal,
    agencyDeducted,
    margin,
    subIncome: Math.round(subIncome),
    subRemainder,
    netTotal,
    projectExpenses,
    rentability: rentabilityRatio(margin, projectExpenses),
  };
}
