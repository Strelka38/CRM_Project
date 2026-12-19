import {
  CATALOG_OWNERS,
  normalizeOwners,
  type CatalogOwnerValue,
} from "@/lib/catalog-owner";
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
): LineAmountSplit {
  const amounts = emptyAmounts();
  const list = normalizeOwners(owners);
  if (list.length === 0 || lineTotal <= 0) return amounts;
  const base = Math.floor(lineTotal / list.length);
  let left = Math.round(lineTotal);
  list.forEach((c, i) => {
    const v = i === list.length - 1 ? left : base;
    amounts[c] = v;
    left -= v;
  });
  return amounts;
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
        l.mode === "AMOUNT" ? seedAmounts(nextOwners, l.lineTotal) : l.amounts,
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
    if (mode === "AMOUNT") {
      return {
        ...l,
        mode,
        ownersCustom: l.ownersCustom || l.owners.length > 0,
        amounts: seedAmounts(
          l.owners.length ? l.owners : l.catalogOwners,
          l.lineTotal,
        ),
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

/** Свой закуп строки; null — закуп из каталога. Маржа не уходит в минус. */
export function withLineCost(
  rows: LineRow[],
  id: string,
  value: number | null,
): LineRow[] {
  return rows.map((l) =>
    l.id === id
      ? {
          ...l,
          costOverride: value == null ? null : Math.max(0, value),
          margin: Math.max(
            0,
            l.lineTotal - (value == null ? l.costTotal : Math.max(0, value)),
          ),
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
          amounts: seedAmounts(l.catalogOwners, l.lineTotal),
          costOverride: null,
        }
      : l,
  );
}

/** Суб. не трогает владельцев и обычный закуп. */
export function withLineSub(
  rows: LineRow[],
  id: string,
  toSub: boolean,
): LineRow[] {
  return rows.map((l) => (l.id === id ? { ...l, toSub } : l));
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
