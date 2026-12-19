import {
  CATALOG_OWNERS,
  normalizeOwners,
  type CatalogOwnerValue,
} from "@/lib/catalog-owner";
import { lineRecipientOwners, seedRecipientAmounts } from "@/lib/calc-line-split";
import { emptyAmounts, type LineAmountSplit } from "@/lib/quote-calculation";
import type {
  AssignmentRow,
  ExpenseRow,
  LineRow,
  ShareRow,
  SplitMode,
} from "./types";
import { payCoefValue } from "@/lib/payroll";

/** Целые суммы поровну между фирмами; остаток рубля — последней. */
export function seedAmounts(
  owners: CatalogOwnerValue[],
  lineTotal: number,
  toSub = false,
): LineAmountSplit {
  return seedRecipientAmounts(owners, lineTotal, toSub).amounts;
}

export function seedLineSplit(
  owners: CatalogOwnerValue[],
  lineTotal: number,
  toSub: boolean,
): { amounts: LineAmountSplit; amountSub: number } {
  return seedRecipientAmounts(owners, lineTotal, toSub);
}

function sameAmounts(a: LineAmountSplit, b: LineAmountSplit): boolean {
  return (
    a.SHOW_MASTER === b.SHOW_MASTER &&
    a.DIAKOM === b.DIAKOM &&
    a.NE_EVENT === b.NE_EVENT
  );
}

export function withLineOwners(
  rows: LineRow[],
  id: string,
  owners: CatalogOwnerValue[],
): LineRow[] {
  return rows.map((l) => {
    if (l.id !== id) return l;
    const nextOwners = normalizeOwners(owners);
    return {
      ...l,
      owners: nextOwners,
      ownersCustom: true,
      amounts:
        l.mode === "AMOUNT"
          ? seedLineSplit(nextOwners, l.lineTotal, Boolean(l.toSub)).amounts
          : l.amounts,
      amountSub:
        l.mode === "AMOUNT"
          ? seedLineSplit(nextOwners, l.lineTotal, Boolean(l.toSub)).amountSub
          : l.amountSub,
    };
  });
}

export function withLineMode(
  rows: LineRow[],
  id: string,
  mode: SplitMode,
): LineRow[] {
  return rows.map((l) => {
    if (l.id !== id) return l;
    if (l.mode === mode) return l;
    if (mode === "AMOUNT") {
      const owners = lineRecipientOwners(l);
      const seeded = seedLineSplit(owners, l.lineTotal, Boolean(l.toSub));
      return {
        ...l,
        mode,
        ownersCustom: l.ownersCustom || l.owners.length > 0,
        amounts: seeded.amounts,
        amountSub: seeded.amountSub,
      };
    }
    return { ...l, mode };
  });
}

export function withLineAmount(
  rows: LineRow[],
  id: string,
  company: CatalogOwnerValue,
  value: number,
): LineRow[] {
  return rows.map((l) =>
    l.id === id
      ? {
          ...l,
          mode: "AMOUNT",
          amounts: {
            ...l.amounts,
            [company]: Math.max(0, Number(value) || 0),
          },
        }
      : l,
  );
}

export function withLineAmountSub(
  rows: LineRow[],
  id: string,
  value: number,
): LineRow[] {
  return rows.map((l) =>
    l.id === id
      ? {
          ...l,
          mode: "AMOUNT",
          toSub: true,
          amountSub: Math.max(0, Number(value) || 0),
        }
      : l,
  );
}

export function withLineReset(rows: LineRow[], id: string): LineRow[] {
  return rows.map((l) =>
    l.id === id
      ? {
          ...l,
          mode: "SHARE",
          ownersCustom: false,
          owners: l.catalogOwners,
          amounts: seedAmounts(l.catalogOwners, l.lineTotal, Boolean(l.toSub)),
          amountSub: 0,
        }
      : l,
  );
}

/** Суб. — ещё один получатель. Ручные суммы не затираем. Неактивный amountSub храним. */
export function withLineSub(
  rows: LineRow[],
  id: string,
  toSub: boolean,
): LineRow[] {
  return rows.map((l) => {
    if (l.id !== id) return l;
    if (Boolean(l.toSub) === toSub) return l;
    if (l.mode !== "AMOUNT") return { ...l, toSub };
    const owners = lineRecipientOwners(l);
    const previous = seedLineSplit(owners, l.lineTotal, Boolean(l.toSub));
    const currentSub = Math.max(0, Number(l.amountSub) || 0);
    const manual =
      !sameAmounts(l.amounts, previous.amounts) ||
      (Boolean(l.toSub) && currentSub !== previous.amountSub);
    if (manual) {
      return { ...l, toSub };
    }
    const seeded = seedLineSplit(owners, l.lineTotal, toSub);
    return {
      ...l,
      toSub,
      amounts: seeded.amounts,
      amountSub: toSub ? seeded.amountSub : currentSub,
    };
  });
}

export function withLineAllocations(
  rows: LineRow[],
  id: string,
  subAllocations: NonNullable<LineRow["subAllocations"]>,
): LineRow[] {
  return rows.map((l) => (l.id === id ? { ...l, subAllocations } : l));
}

function rebased(
  a: AssignmentRow,
  rateOverride: number | null,
  payCoef: number | null,
): AssignmentRow {
  const rate = rateOverride == null ? a.defaultBase : Math.max(0, rateOverride);
  const basePay = Math.round(rate * payCoefValue(payCoef) * 100) / 100;
  return {
    ...a,
    rateOverride,
    payCoef,
    basePay,
    pay: basePay + Math.max(0, Number(a.bonus) || 0),
  };
}

/** База на мероприятие; null — ставка специальности. pay = база × коэф + премия. */
export function withAssignmentRate(
  rows: AssignmentRow[],
  id: string,
  rateOverride: number | null,
): AssignmentRow[] {
  return rows.map((a) => (a.id === id ? rebased(a, rateOverride, a.payCoef ?? null) : a));
}

/** Коэффициент смены; null — 1. */
export function withAssignmentCoef(
  rows: AssignmentRow[],
  id: string,
  payCoef: number | null,
): AssignmentRow[] {
  return rows.map((a) => (a.id === id ? rebased(a, a.rateOverride, payCoef) : a));
}

export function withAssignmentBonus(
  rows: AssignmentRow[],
  id: string,
  bonus: number,
): AssignmentRow[] {
  return rows.map((a) =>
    a.id === id
      ? {
          ...a,
          bonus: Math.max(0, bonus),
          pay: a.basePay + Math.max(0, bonus),
        }
      : a,
  );
}

export function withAssignmentMontage(
  rows: AssignmentRow[],
  id: string,
  montageAmount: number,
): AssignmentRow[] {
  return rows.map((a) =>
    a.id === id ? { ...a, montageAmount: Math.max(0, montageAmount) } : a,
  );
}

export function withAssignmentDemontage(
  rows: AssignmentRow[],
  id: string,
  demontageAmount: number,
): AssignmentRow[] {
  return rows.map((a) =>
    a.id === id ? { ...a, demontageAmount: Math.max(0, demontageAmount) } : a,
  );
}

export function withAssignmentNote(
  rows: AssignmentRow[],
  id: string,
  employeeNote: string,
): AssignmentRow[] {
  return rows.map((row) => (row.id === id ? { ...row, employeeNote } : row));
}

export function withShare(
  rows: ShareRow[],
  company: CatalogOwnerValue,
  percent: number,
): ShareRow[] {
  const exists = rows.some((s) => s.company === company);
  if (exists) {
    return rows.map((s) => (s.company === company ? { ...s, percent } : s));
  }
  return [...rows, { company, percent }];
}

/** Ручные доли: авто-доли сервера, а без них — поровну на три фирмы. */
export function initialCustomShares(autoShares: ShareRow[] | undefined): ShareRow[] {
  return autoShares?.length
    ? autoShares
    : CATALOG_OWNERS.map((o) => ({
        company: o.value,
        percent: Math.round((100 / 3) * 100) / 100,
      }));
}

export function newExpenseRow(sortOrder: number): ExpenseRow {
  return {
    clientKey: `exp-${sortOrder}-${Date.now()}`,
    name: "",
    amount: 0,
    mode: "SHARE",
    company: null,
    owners: [],
    amounts: emptyAmounts(),
    payeeKind: "NONE",
    userId: null,
    sortOrder,
  };
}

export function expenseAmountSum(row: ExpenseRow): number {
  return row.amounts.SHOW_MASTER + row.amounts.DIAKOM + row.amounts.NE_EVENT;
}

/** Переход в «Суммы»: без тегов — на все три фирмы. */
export function expenseToAmountMode(
  row: ExpenseRow,
  amountSum: number,
): ExpenseRow {
  const owners =
    row.owners.length > 0 ? row.owners : CATALOG_OWNERS.map((o) => o.value);
  return {
    ...row,
    mode: "AMOUNT",
    amounts: seedAmounts(owners, row.amount || amountSum || 0),
  };
}

export function expenseWithOwners(
  row: ExpenseRow,
  owners: CatalogOwnerValue[],
): ExpenseRow {
  return {
    ...row,
    owners: normalizeOwners(owners),
    company: owners.length === 1 ? owners[0] : null,
  };
}
