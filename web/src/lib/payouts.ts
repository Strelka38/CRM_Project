import {
  CATALOG_OWNER_VALUES,
  CATALOG_OWNERS,
  normalizeOwners,
  type CatalogOwnerValue,
} from "@/lib/catalog-owner";
import {
  shiftYearMonth,
  toYearMonthParam,
  type YearMonth,
} from "@/lib/period";

export type PayoutKindValue =
  | "STAFF_MONTH"
  | "FREELANCER_EVENT"
  | "EVENT_EXPENSE";

export type ExpensePayeeKindValue = "NONE" | "RENTAL" | "COMPENSATION";

export const STAFF_MONTH_LOOKBACK = 24;

export function staffMonthSourceKey(userId: string, periodYm: string) {
  return `staff:${userId}:${periodYm}`;
}

export function freelancerAssignmentSourceKey(assignmentId: string) {
  return `freelancer:${assignmentId}`;
}

export function parseStaffMonthSourceKey(
  key: string,
): { userId: string; periodYm: string } | null {
  const m = /^staff:([^:]+):(\d{4}-\d{2})$/.exec(key);
  if (!m) return null;
  return { userId: m[1], periodYm: m[2] };
}

export function parseFreelancerSourceKey(
  key: string,
): { assignmentId: string } | null {
  const m = /^freelancer:(.+)$/.exec(key);
  if (!m) return null;
  return { assignmentId: m[1] };
}

export function expenseSourceKey(expenseId: string, company: string | null) {
  return `expense:${expenseId}:${company ?? "pool"}`;
}

export function compensationSourceKey(expenseId: string) {
  return `compensation:${expenseId}`;
}

export function parseCompensationSourceKey(
  key: string,
): { expenseId: string } | null {
  const match = /^compensation:(.+)$/.exec(key);
  if (!match) return null;
  return { expenseId: match[1] };
}

export function parseExpenseSourceKey(
  key: string,
): { expenseId: string; company: string | null } | null {
  const m = /^expense:([^:]+):([^:]+)$/.exec(key);
  if (!m) return null;
  return { expenseId: m[1], company: m[2] === "pool" ? null : m[2] };
}

export function ownerShort(company: string | null) {
  if (!company) return "по долям выручки";
  return CATALOG_OWNERS.find((c) => c.value === company)?.short ?? company;
}

export function expensePayeeLabel(kind: string) {
  if (kind === "RENTAL") return "аренда";
  if (kind === "COMPENSATION") return "компенсация расходов";
  return "";
}

/** Доля доп. расхода на каждую фирму — отдельная строка к оплате. */
export function expenseCompanyParts(input: {
  id: string;
  amount: number;
  mode: string;
  owners: string[];
  company: string | null;
  amountShowMaster: number;
  amountDiakom: number;
  amountNeEvent: number;
}): Array<{
  company: CatalogOwnerValue | null;
  amount: number;
  sourceKey: string;
}> {
  if (input.mode === "AMOUNT") {
    const byCompany: Record<CatalogOwnerValue, number> = {
      SHOW_MASTER: Math.max(0, input.amountShowMaster),
      DIAKOM: Math.max(0, input.amountDiakom),
      NE_EVENT: Math.max(0, input.amountNeEvent),
    };
    return CATALOG_OWNERS.flatMap((c) => {
      const amount = byCompany[c.value];
      if (amount <= 0) return [];
      return [
        {
          company: c.value,
          amount,
          sourceKey: expenseSourceKey(input.id, c.value),
        },
      ];
    });
  }
  const owners = (
    input.owners.length > 0
      ? input.owners
      : input.company
        ? [input.company]
        : []
  ) as CatalogOwnerValue[];
  const total = Math.round(Math.max(0, input.amount) * 100) / 100;
  if (total <= 0) return [];
  if (owners.length === 0) {
    return [
      {
        company: null,
        amount: total,
        sourceKey: expenseSourceKey(input.id, null),
      },
    ];
  }
  const base = Math.round((total / owners.length) * 100) / 100;
  let left = total;
  return owners
    .map((company, i) => {
      const amount =
        i === owners.length - 1 ? Math.round(left * 100) / 100 : base;
      left -= amount;
      return {
        company,
        amount,
        sourceKey: expenseSourceKey(input.id, company),
      };
    })
    .filter((part) => part.amount > 0);
}

export function previousYearMonth(now = new Date()): YearMonth {
  return shiftYearMonth(
    { year: now.getFullYear(), month: now.getMonth() },
    -1,
  );
}

/** Completed months newest-first, excluding the current month. */
export function completedMonthsBack(
  count = STAFF_MONTH_LOOKBACK,
  now = new Date(),
): YearMonth[] {
  const prev = previousYearMonth(now);
  const months: YearMonth[] = [];
  for (let i = 0; i < count; i++) {
    months.push(shiftYearMonth(prev, -i));
  }
  return months;
}

export function dateToYearMonth(d: Date): YearMonth {
  return { year: d.getFullYear(), month: d.getMonth() };
}

export function dateToYmParam(d: Date): string {
  return toYearMonthParam(dateToYearMonth(d));
}

/** True if the user already existed before the month ended. */
export function userExistedInMonth(createdAt: Date, ym: YearMonth): boolean {
  const monthEnd = new Date(ym.year, ym.month + 1, 1);
  return createdAt.getTime() < monthEnd.getTime();
}

export type StaffMonthBreakdown = {
  monthlySalary: number;
  assignmentPay: number;
  montage: number;
  /** Заработок с аренды своего оборудования. Входит в сумму строки ЗП. */
  rental: number;
  agency: number;
  /** ГСМ по мероприятиям. В калькуляцию не входит. */
  fuel?: number;
};

export function emptyStaffBreakdown(): StaffMonthBreakdown {
  return {
    monthlySalary: 0,
    assignmentPay: 0,
    montage: 0,
    rental: 0,
    agency: 0,
    fuel: 0,
  };
}

export function staffMonthAmount(b: StaffMonthBreakdown): number {
  return (
    Math.max(0, Number(b.monthlySalary) || 0) +
    Math.max(0, Number(b.assignmentPay) || 0) +
    Math.max(0, Number(b.montage) || 0) +
    Math.max(0, Number(b.rental) || 0) +
    Math.max(0, Number(b.agency) || 0) +
    Math.max(0, Number(b.fuel) || 0)
  );
}

/** Сумма строки в истории. Старая выплата хранит только оклад; аренда дописывается сверху. Частичная выплата не раздувается. */
export function staffHistoryAmount(
  paidAmount: number,
  breakdown: StaffMonthBreakdown | null,
): number {
  if (!breakdown) return paidAmount;
  const full = staffMonthAmount(breakdown);
  const rental = Math.max(0, Number(breakdown.rental) || 0);
  const withoutRental = full - rental;
  if (rental > 0 && Math.abs(paidAmount - withoutRental) < 0.01) return full;
  return paidAmount;
}

/**
 * Фирмы строки ЗП за месяц. Оклад сам по себе без фирмы;
 * принадлежность — теги сотрудника (User.owners, ими же calc
 * относит смены штатных) и теги смен (QuoteAssignment.owners).
 * Пустой список остаётся только в фильтре «все».
 */
export function collectStaffFirmOwners(
  lists: Array<CatalogOwnerValue[] | null | undefined>,
): CatalogOwnerValue[] {
  const set = new Set<CatalogOwnerValue>();
  for (const list of lists) {
    for (const owner of normalizeOwners(list)) set.add(owner);
  }
  return CATALOG_OWNER_VALUES.filter((owner) => set.has(owner));
}

export function staffRowMatchesFirm(
  owners: CatalogOwnerValue[] | null | undefined,
  firm: CatalogOwnerValue | "all",
): boolean {
  if (firm === "all") return true;
  return normalizeOwners(owners).includes(firm);
}

export function parseStaffBreakdown(value: unknown): StaffMonthBreakdown | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const rec = value as Record<string, unknown>;
  return {
    monthlySalary: Math.max(0, Number(rec.monthlySalary) || 0),
    assignmentPay: Math.max(0, Number(rec.assignmentPay) || 0),
    montage: Math.max(0, Number(rec.montage) || 0),
    rental: Math.max(0, Number(rec.rental) || 0),
    agency: Math.max(0, Number(rec.agency) || 0),
    fuel: Math.max(0, Number(rec.fuel) || 0),
  };
}

type RentalName = {
  lastName?: string | null;
  firstName?: string | null;
  patronymic?: string | null;
  name?: string | null;
};

/** Names that the expense line can show for this person («Овчаров Илья» without patronymic). */
function rentalPayeeNames(user: RentalName): Set<string> {
  const names = new Set<string>();
  for (const label of [
    staffDisplayName(user),
    staffDisplayName({ ...user, patronymic: "" }),
    (user.name || "").trim(),
  ]) {
    if (label && label !== "Сотрудник") names.add(label);
  }
  return names;
}

/**
 * Whose rental this expense is.
 * userId wins. If it was stored empty, match the payee user behind the line label.
 * Ambiguous names stay unassigned.
 */
export function resolveRentalStaffId(
  expense: {
    userId: string | null;
    user?: RentalName | null;
  },
  staff: Array<RentalName & { id: string }>,
): string | null {
  if (expense.userId) return expense.userId;
  const person = expense.user ? staffDisplayName(expense.user) : "";
  if (!person || person === "Сотрудник") return null;
  const hits = staff.filter((user) => rentalPayeeNames(user).has(person));
  return hits.length === 1 ? hits[0].id : null;
}

/** Подставляет живую аренду в снимок уже выплаченной ЗП. */
export function withLiveRental(
  stored: StaffMonthBreakdown | null,
  live: StaffMonthBreakdown | null | undefined,
): StaffMonthBreakdown | null {
  const rental = Math.max(0, Number(live?.rental) || 0);
  if (rental <= 0) return stored;
  return { ...(stored ?? emptyStaffBreakdown()), rental };
}

export type LivePayable = {
  sourceKey: string;
  kind: PayoutKindValue;
  periodYm: string;
  payeeName: string;
  userId: string | null;
  assignmentId: string | null;
  quoteId: string | null;
  quoteName: string;
  quoteDate: string;
  specialtyName: string;
  amount: number;
  breakdown: StaffMonthBreakdown | null;
  /** Фирмы месяца для фильтра ЗП. На сумму «К оплате» не влияет. */
  owners?: CatalogOwnerValue[];
  /** Компенсация сотруднику не входит в очередь подрядчиков. */
  expenseClass?: "compensation" | "vendor";
};

export type PayoutMark = {
  id: string;
  sourceKey: string;
  kind: PayoutKindValue;
  periodYm: string;
  payeeName: string;
  userId: string | null;
  assignmentId: string | null;
  quoteId: string | null;
  amount: number;
  breakdown: StaffMonthBreakdown | null;
  paid: boolean;
  paidAt: string | null;
  paidByName: string | null;
  /** Удалена из истории: скрыта и в очереди, и в выплаченных. */
  voided: boolean;
};

export function mergePayouts(live: LivePayable[], marks: PayoutMark[]) {
  const markByKey = new Map(marks.map((m) => [m.sourceKey, m]));
  const liveByKey = new Map(live.map((row) => [row.sourceKey, row]));

  const history: Array<
    PayoutMark & {
      liveAmount: number | null;
      quoteName: string;
      quoteDate: string;
      specialtyName: string;
    }
  > = [];
  for (const mark of marks) {
    if (mark.voided || !mark.paid) continue;
    const row = liveByKey.get(mark.sourceKey);
    const breakdown =
      mark.kind === "STAFF_MONTH"
        ? withLiveRental(mark.breakdown, row?.breakdown)
        : mark.breakdown;
    history.push({
      ...mark,
      amount:
        mark.kind === "STAFF_MONTH"
          ? staffHistoryAmount(mark.amount, breakdown)
          : mark.amount,
      breakdown,
      liveAmount: row?.amount ?? null,
      quoteName: row?.quoteName ?? "",
      quoteDate: row?.quoteDate ?? "",
      specialtyName: row?.specialtyName ?? "",
    });
  }

  const queue: Array<LivePayable & { paid: false; payoutId: string | null }> =
    [];
  for (const row of live) {
    const mark = markByKey.get(row.sourceKey);
    if (mark?.paid || mark?.voided) continue;
    if (row.amount <= 0) continue;
    queue.push({ ...row, paid: false, payoutId: mark?.id ?? null });
  }

  queue.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === "STAFF_MONTH" ? -1 : 1;
    if (a.periodYm !== b.periodYm) return a.periodYm > b.periodYm ? -1 : 1;
    return a.payeeName.localeCompare(b.payeeName, "ru");
  });

  history.sort((a, b) => {
    const at = a.paidAt || "";
    const bt = b.paidAt || "";
    if (at !== bt) return bt.localeCompare(at);
    return a.payeeName.localeCompare(b.payeeName, "ru");
  });

  return { queue, history };
}

export function staffDisplayName(u: {
  lastName?: string | null;
  firstName?: string | null;
  patronymic?: string | null;
  name?: string | null;
}): string {
  const fio = [u.lastName, u.firstName, u.patronymic]
    .map((x) => (x || "").trim())
    .filter(Boolean)
    .join(" ");
  return fio || (u.name || "").trim() || "Сотрудник";
}
