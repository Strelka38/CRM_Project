import { CATALOG_OWNERS, normalizeOwners } from "@/lib/catalog-owner";
import { stripMontageRequestSentence } from "@/lib/staff-note";
import type {
  AssignmentRow,
  CalculationDraft,
  CalculationPatch,
  CalculationPayload,
  ExpenseRow,
  LineRow,
  ShareRow,
  StaffPerson,
} from "./types";

export function expensePayload(rows: ExpenseRow[]) {
  return rows.map((e, i) => ({
    ...(e.id ? { id: e.id } : {}),
    name: e.name.trim() || "Расход",
    amount: Math.max(0, Number(e.amount) || 0),
    mode: e.mode,
    company: e.owners.length === 1 ? e.owners[0] : null,
    owners: e.owners,
    amounts: e.amounts,
    payeeKind: e.payeeKind ?? "NONE",
    userId: e.payeeKind && e.payeeKind !== "NONE" ? e.userId : null,
    sortOrder: i,
  }));
}

export function assignmentPayload(rows: AssignmentRow[]) {
  return rows.map((a) => ({
    id: a.id,
    bonus: Math.max(0, Number(a.bonus) || 0),
    montageAmount: Math.max(0, Number(a.montageAmount) || 0),
    demontageAmount: Math.max(0, Number(a.demontageAmount) || 0),
    rateOverride: a.rateOverride,
    payCoef: a.payCoef ?? null,
    employeeNote: stripMontageRequestSentence(a.employeeNote ?? ""),
    employeeReport: stripMontageRequestSentence(a.employeeReport ?? ""),
    montageRequest: Math.max(0, Number(a.montageRequest) || 0),
    rentalAmount: Math.max(0, Number(a.rentalAmount) || 0),
  }));
}

export function lineOverridesPayload(rows: LineRow[]) {
  return rows.map((l) => ({
    blockId: l.id,
    mode: l.mode,
    ownersCustom: l.ownersCustom,
    owners: l.owners,
    amounts: l.amounts,
    amountSub: Math.max(0, Number(l.amountSub) || 0),
    toSub: Boolean(l.toSub),
    subAllocations: (l.subAllocations ?? [])
      .filter((row) => row.subcontractorId)
      .map((row) => ({
        subcontractorId: row.subcontractorId,
        amount: Math.max(0, Number(row.amount) || 0),
      })),
  }));
}

/** Тело PATCH /api/calculations/[id]. */
export function buildSaveBody(
  next: CalculationPatch | undefined,
  current: Omit<CalculationDraft, "estimateBlocks">,
): Record<string, unknown> {
  const body: Record<string, unknown> = {};

  // Отправляем только изменённые блоки — иначе сохранение премий ломает доли
  if (next?.sharesCustom !== undefined || next?.shares !== undefined) {
    body.sharesCustom = next.sharesCustom ?? current.sharesCustom;
    body.shares = next.shares ?? current.shares;
  }
  if (next?.expenses !== undefined) {
    body.expenses = expensePayload(next.expenses);
  }
  if (next?.lines !== undefined) {
    body.lineOverrides = lineOverridesPayload(next.lines);
  }
  if (next?.assignments !== undefined) {
    body.assignmentPay = assignmentPayload(next.assignments);
  }

  // Полное сохранение (кнопки без next.*) — все блоки.
  if (
    next?.sharesCustom === undefined &&
    next?.shares === undefined &&
    next?.expenses === undefined &&
    next?.lines === undefined &&
    next?.assignments === undefined
  ) {
    body.sharesCustom = current.sharesCustom;
    if (current.sharesCustom) body.shares = current.shares;
    body.expenses = expensePayload(current.expenses);
    body.lineOverrides = lineOverridesPayload(current.lines);
    body.assignmentPay = assignmentPayload(current.assignments);
  }
  return body;
}

/** Раскладывает ответ API в редактируемые строки с нормализованными числами. */
export function draftFromPayload(json: CalculationPayload): CalculationDraft {
  return {
    sharesCustom: json.sharesCustom,
    shares: json.sharesCustom
      ? json.shares
      : json.calculation.autoShares.length > 0
        ? json.calculation.autoShares
        : CATALOG_OWNERS.map((o) => ({ company: o.value, percent: 0 })),
    expenses: json.expenses.map((e, i) => ({
      ...e,
      mode: e.mode ?? "SHARE",
      company: e.company ?? null,
      owners: normalizeOwners(e.owners ?? (e.company ? [e.company] : [])),
      amounts: {
        SHOW_MASTER: e.amounts?.SHOW_MASTER ?? 0,
        DIAKOM: e.amounts?.DIAKOM ?? 0,
        NE_EVENT: e.amounts?.NE_EVENT ?? 0,
      },
      payeeKind: e.payeeKind ?? "NONE",
      userId: e.userId ?? null,
      sortOrder: e.sortOrder ?? i,
    })),
    lines: (json.lineDetails ?? []).map((l) => ({
      ...l,
      costTotal: Number(l.costTotal) || 0,
      margin: Number(l.margin) || 0,
      costOverride: l.costOverride == null ? null : Number(l.costOverride),
      regularCostTotal:
        l.regularCostTotal == null ? undefined : Number(l.regularCostTotal) || 0,
      toSub: Boolean(l.toSub),
      amountSub: Math.max(0, Number(l.amountSub) || 0),
      subIncome: Math.max(0, Number(l.subIncome) || 0),
      subAllocations: (l.subAllocations ?? []).map((row) => ({
        subcontractorId: String(row.subcontractorId || ""),
        amount: Math.max(0, Number(row.amount) || 0),
      })),
      owners: normalizeOwners(l.owners),
      catalogOwners: normalizeOwners(l.catalogOwners),
      amounts: {
        SHOW_MASTER: l.amounts?.SHOW_MASTER ?? 0,
        DIAKOM: l.amounts?.DIAKOM ?? 0,
        NE_EVENT: l.amounts?.NE_EVENT ?? 0,
      },
    })),
    assignments: (json.assignments ?? []).map((a) => ({
      ...a,
      owners: normalizeOwners(a.owners),
      isFreelancer: Boolean(a.isFreelancer),
      bonus: Math.max(0, Number(a.bonus) || 0),
      montageAmount: Math.max(0, Number(a.montageAmount) || 0),
      demontageAmount: Math.max(0, Number(a.demontageAmount) || 0),
      basePay: Math.max(0, Number(a.basePay) || 0),
      defaultBase: Math.max(0, Number(a.defaultBase) || 0),
      rateOverride:
        a.rateOverride == null || Number.isNaN(Number(a.rateOverride))
          ? null
          : Math.max(0, Number(a.rateOverride)),
      payCoef:
        a.payCoef == null || !(Number(a.payCoef) > 0) ? null : Number(a.payCoef),
      pay: Math.max(0, Number(a.pay) || 0),
      employeeNote: stripMontageRequestSentence(a.employeeNote ?? ""),
      employeeReport: stripMontageRequestSentence(a.employeeReport ?? ""),
      montageRequest: Math.max(0, Number(a.montageRequest) || 0),
      rentalAmount: Math.max(0, Number(a.rentalAmount) || 0),
      rentalComment: a.rentalComment ?? "",
    })),
    estimateBlocks: json.estimateBlocks ?? [],
  };
}

export function isFullCalculationPatch(next: CalculationPatch | undefined): boolean {
  return next == null;
}

/** Сохраняем clientKey, чтобы фокус новой строки расхода не сбрасывался после PATCH. */
export function mergeExpenseDrafts(
  current: ExpenseRow[],
  incoming: ExpenseRow[],
): ExpenseRow[] {
  return incoming.map((row, index) => ({
    ...row,
    clientKey:
      current[index]?.clientKey ??
      current.find((item) => item.id && item.id === row.id)?.clientKey,
  }));
}

/** Неполные распределения остаются в черновике: сервер их не хранит. */
export function mergeLineDrafts(current: LineRow[], incoming: LineRow[]): LineRow[] {
  const localById = new Map(current.map((line) => [line.id, line]));
  return incoming.map((line) => {
    const local = localById.get(line.id);
    if (!local) return line;
    const incomplete = (local.subAllocations ?? []).filter(
      (row) => !String(row.subcontractorId || "").trim(),
    );
    if (incomplete.length === 0) return line;
    return {
      ...line,
      subAllocations: [...(line.subAllocations ?? []), ...incomplete],
    };
  });
}

/** После частичного PATCH оставляем несохранённые срезы экрана. */
export function mergeDraftAfterSave(
  current: Omit<CalculationDraft, "estimateBlocks">,
  incoming: CalculationDraft,
  patch: CalculationPatch | undefined,
): Omit<CalculationDraft, "estimateBlocks"> {
  if (isFullCalculationPatch(patch)) {
    return {
      sharesCustom: incoming.sharesCustom,
      shares: incoming.shares,
      expenses: mergeExpenseDrafts(current.expenses, incoming.expenses),
      lines: mergeLineDrafts(current.lines, incoming.lines),
      assignments: incoming.assignments,
    };
  }
  const savedShares =
    patch?.sharesCustom !== undefined || patch?.shares !== undefined;
  return {
    sharesCustom: savedShares ? incoming.sharesCustom : current.sharesCustom,
    shares: savedShares ? incoming.shares : current.shares,
    expenses:
      patch?.expenses !== undefined
        ? mergeExpenseDrafts(current.expenses, incoming.expenses)
        : current.expenses,
    lines:
      patch?.lines !== undefined
        ? mergeLineDrafts(current.lines, incoming.lines)
        : current.lines,
    assignments:
      patch?.assignments !== undefined ? incoming.assignments : current.assignments,
  };
}

export function sharesForSave(
  sharesCustom: boolean,
  shares: ShareRow[],
): CalculationPatch {
  return sharesCustom
    ? { sharesCustom: true, shares }
    : { sharesCustom: false, shares: [] };
}

type ApiUser = {
  id?: unknown;
  email?: unknown;
  name?: unknown;
  active?: unknown;
  lastName?: unknown;
  firstName?: unknown;
  patronymic?: unknown;
};

/** Активные сотрудники для выбора получателя расхода, по ФИО. */
export function staffPeopleFromUsers(list: unknown[]): StaffPerson[] {
  return (list as Array<ApiUser | null | undefined>)
    .filter((u): u is ApiUser => Boolean(u && u.active !== false && u.id))
    .map((u) => ({
      id: String(u.id),
      email: String(u.email || ""),
      name:
        [u.lastName, u.firstName, u.patronymic]
          .map((x) => String(x || "").trim())
          .filter(Boolean)
          .join(" ") || String(u.name || "Сотрудник"),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "ru"));
}
