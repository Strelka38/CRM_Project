import { ownerShorts, type CalcExportPayload } from "@/lib/export/calc-excel";
import { calcDiscountScale, lineRecipientOwners } from "@/lib/calc-line-split";
import { lineCost, lineIncome, type DisplayTotals } from "./totals";
import type {
  AssignmentRow,
  CalculationPayload,
  ExpenseRow,
  LineRow,
} from "./types";

export function buildExcelPayload(input: {
  data: CalculationPayload;
  totals: DisplayTotals;
  lines: LineRow[];
  expenses: ExpenseRow[];
  assignments: AssignmentRow[];
}): CalcExportPayload {
  const { data, totals, lines, expenses, assignments } = input;
  const calc = data.calculation;
  const discountScale = calcDiscountScale(calc.subtotal, calc.payable);
  return {
    proposalNumber: data.proposalNumber,
    eventName: data.eventName,
    date: data.date,
    client: data.client,
    ownerName: data.owner.name,
    payable: calc.payable,
    cogsTotal: totals.cogs,
    marginTotal: totals.margin,
    subIncomeTotal: totals.subIncome,
    subRemainder: totals.subRemainder,
    extraTotal: totals.extraOnly,
    freelanceTotal: totals.freelance,
    laborTotal: totals.laborTotal,
    montageTotal: totals.montageTotal,
    agencyTotal: totals.agencyTotal,
    netTotal: totals.netTotal,
    lines: lines.map((l) => ({
      name: l.name,
      client: l.lineTotal,
      income: lineIncome(l, discountScale),
      subExpense: lineCost(l),
      owners: ownerShorts(lineRecipientOwners(l)),
    })),
    autoExpenses: data.autoExpenses ?? [],
    extras: expenses.map((e) => ({
      name: e.name || "Расход",
      amount: e.amount,
    })),
    specialists: assignments.map((a) => ({
      name: a.userName,
      specialty: a.specialtyName,
      freelancer: Boolean(a.isFreelancer),
      pay: a.pay,
      montage: a.montageAmount,
    })),
    breakdown: (calc.breakdown ?? []).map((b) => ({
      short: b.short,
      label: b.label,
      revenue: b.revenue,
      cogs: b.cogs ?? 0,
      expenses: b.expenses,
      labor: b.laborCost ?? 0,
      montage: b.montageCost ?? 0,
      agency: b.agency ?? 0,
      net: b.net,
    })),
  };
}
