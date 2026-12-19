import {
  resolveLineEconomics,
  type LineEconomics,
} from "@/lib/calc-line-cost";

export type SubAllocation = {
  subcontractorId: string;
  amount: number;
};

export type SubAllocationInput = {
  subcontractorId?: unknown;
  amount?: unknown;
};

const MAX_ALLOCATIONS = 40;

export function normalizeSubcontractorName(name: string): string {
  return name.trim().replace(/\s+/g, " ");
}

export const SUBCONTRACTOR_PICKER_SELECT = {
  id: true,
  name: true,
  active: true,
} as const;

export const SUBCONTRACTOR_DIRECTORY_SELECT = {
  id: true,
  name: true,
  contact: true,
  phone: true,
  comment: true,
  active: true,
  createdAt: true,
  updatedAt: true,
  _count: { select: { allocations: true } },
} as const;

/** Поиск picker без справочника — только название, без контакта/телефона/комментария. */
export function subcontractorListSearchWhere(
  q: string | undefined,
  directory: boolean,
):
  | {
      OR: Array<
        | { name: { contains: string; mode: "insensitive" } }
        | { contact: { contains: string; mode: "insensitive" } }
        | { phone: { contains: string; mode: "insensitive" } }
        | { comment: { contains: string; mode: "insensitive" } }
      >;
    }
  | undefined {
  const query = q?.trim();
  if (!query) return undefined;
  if (!directory) {
    return { OR: [{ name: { contains: query, mode: "insensitive" } }] };
  }
  return {
    OR: [
      { name: { contains: query, mode: "insensitive" } },
      { contact: { contains: query, mode: "insensitive" } },
      { phone: { contains: query, mode: "insensitive" } },
      { comment: { contains: query, mode: "insensitive" } },
    ],
  };
}

export function toSubcontractorPickerRow(row: {
  id: string;
  name: string;
  active: boolean;
}): { id: string; name: string; active: boolean } {
  return { id: row.id, name: row.name, active: row.active };
}

export function toSubcontractorDirectoryRow(row: {
  id: string;
  name: string;
  contact: string;
  phone: string;
  comment: string;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
  _count: { allocations: number };
}) {
  return {
    id: row.id,
    name: row.name,
    contact: row.contact,
    phone: row.phone,
    comment: row.comment,
    active: row.active,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    used: row._count.allocations > 0,
    allocationCount: row._count.allocations,
  };
}

export function allocationSum(
  allocations: ReadonlyArray<{ amount?: number | null }> | null | undefined,
): number {
  if (!allocations?.length) return 0;
  return allocations.reduce(
    (sum, row) => sum + Math.max(0, Number(row.amount) || 0),
    0,
  );
}

/** Распределение задано, если есть хотя бы один субподрядчик. Пустой список закуп не трогает. */
export function hasAssignedAllocations(
  allocations: ReadonlyArray<{ subcontractorId?: string | null }> | null | undefined,
): boolean {
  return Boolean(
    allocations?.some((row) => String(row.subcontractorId || "").trim()),
  );
}

/** Сумма только строк с выбранным подрядчиком. Черновик без выбора в закуп не входит. */
export function assignedAllocationSum(
  allocations: ReadonlyArray<{
    subcontractorId?: string | null;
    amount?: number | null;
  }> | null | undefined,
): number {
  if (!allocations?.length) return 0;
  return allocationSum(
    allocations.filter((row) => String(row.subcontractorId || "").trim()),
  );
}

export function incompleteSubAllocationMessage(
  lines: ReadonlyArray<{
    toSub?: boolean | null;
    subAllocations?: ReadonlyArray<{
      subcontractorId?: string | null;
      amount?: number | null;
    }> | null;
  }>,
): string | null {
  for (const line of lines) {
    if (!line.toSub) continue;
    for (const row of line.subAllocations ?? []) {
      const assigned = String(row.subcontractorId || "").trim();
      const amount = Math.max(0, Number(row.amount) || 0);
      if (!assigned && amount > 0) {
        return "Укажите субподрядчика для введённой суммы расхода";
      }
    }
  }
  return null;
}

export function previouslyAssignedOnBlock(
  rows: ReadonlyArray<{ blockId: string; subcontractorId: string }>,
  blockId: string,
): Set<string> {
  const ids = new Set<string>();
  for (const row of rows) {
    if (row.blockId === blockId && row.subcontractorId) {
      ids.add(row.subcontractorId);
    }
  }
  return ids;
}

export function parseSubAllocations(
  raw: unknown,
): { ok: true; allocations: SubAllocation[] } | { ok: false; error: string } {
  if (raw == null) return { ok: true, allocations: [] };
  if (!Array.isArray(raw)) {
    return { ok: false, error: "Распределение должно быть списком" };
  }
  if (raw.length > MAX_ALLOCATIONS) {
    return { ok: false, error: "Слишком много субподрядчиков на позиции" };
  }
  const seen = new Set<string>();
  const allocations: SubAllocation[] = [];
  for (const item of raw as SubAllocationInput[]) {
    if (!item || typeof item !== "object") {
      return { ok: false, error: "Некорректная строка распределения" };
    }
    const subcontractorId = String(item.subcontractorId ?? "").trim();
    if (!subcontractorId) {
      return { ok: false, error: "Укажите субподрядчика" };
    }
    if (seen.has(subcontractorId)) {
      return { ok: false, error: "Субподрядчик на позиции указан дважды" };
    }
    seen.add(subcontractorId);
    const amount = Number(item.amount);
    if (!Number.isFinite(amount) || amount < 0) {
      return { ok: false, error: "Сумма расхода должна быть числом не меньше 0" };
    }
    allocations.push({ subcontractorId, amount });
  }
  return { ok: true, allocations };
}

export function assertKnownSubcontractors(
  allocations: SubAllocation[],
  knownIds: ReadonlySet<string>,
  allowedInactiveIds: ReadonlySet<string> = new Set(),
  activeIds: ReadonlySet<string> = knownIds,
): string | null {
  for (const row of allocations) {
    if (!knownIds.has(row.subcontractorId)) {
      return "Субподрядчик не найден";
    }
    if (
      !activeIds.has(row.subcontractorId) &&
      !allowedInactiveIds.has(row.subcontractorId)
    ) {
      return "Нельзя назначить архивного субподрядчика";
    }
  }
  return null;
}

/**
 * Закуп строки: при Суб. и непустом распределении — сумма расхода,
 * иначе обычный закуп (override / каталог / passthrough).
 */
export function resolveLineCostWithSub(input: {
  clientTotal: number;
  qty?: number | null;
  itemKind?: string | null;
  name?: string | null;
  catalogUnitCost?: number | null;
  costOverride?: number | null;
  toSub?: boolean | null;
  allocations?: ReadonlyArray<SubAllocation> | null;
}): LineEconomics {
  const base = resolveLineEconomics(input);
  if (!input.toSub || !hasAssignedAllocations(input.allocations)) {
    return base;
  }
  const cost = assignedAllocationSum(input.allocations);
  return {
    client: base.client,
    cost,
    margin: Math.max(0, base.client - cost),
    costSource: "override",
  };
}

export function groupAllocationsByBlock(
  rows: ReadonlyArray<{
    blockId: string;
    subcontractorId: string;
    amount: number;
  }>,
): Map<string, SubAllocation[]> {
  const map = new Map<string, SubAllocation[]>();
  for (const row of rows) {
    const list = map.get(row.blockId) ?? [];
    list.push({
      subcontractorId: row.subcontractorId,
      amount: Math.max(0, Number(row.amount) || 0),
    });
    map.set(row.blockId, list);
  }
  return map;
}

/** CSV «Закуп»: при назначенном Суб. — фактический расход, иначе прежний override. */
export function csvLinePurchase(input: {
  costOverride: number | null;
  toSub?: boolean | null;
  allocations?: ReadonlyArray<SubAllocation> | null;
}): { costOverride: number | null; costTotal: number } {
  if (input.toSub && hasAssignedAllocations(input.allocations)) {
    const cost = assignedAllocationSum(input.allocations);
    return { costOverride: cost, costTotal: cost };
  }
  return { costOverride: input.costOverride, costTotal: 0 };
}

/** Импорт своего CSV не пишет расход Суб. обратно в исходный закуп строки. */
export function nextCostOverrideAfterCsvImport(input: {
  toSub?: boolean | null;
  hasCost: boolean;
  imported: number | null;
  stored: number | null;
}): number | null {
  if (input.toSub) return input.stored;
  if (!input.hasCost) return input.stored;
  return input.imported == null ? null : Math.max(0, input.imported);
}

export function totalsBySubcontractor(
  lines: ReadonlyArray<{
    toSub?: boolean;
    subAllocations?: ReadonlyArray<SubAllocation>;
  }>,
): Array<{ subcontractorId: string; amount: number }> {
  const map = new Map<string, number>();
  for (const line of lines) {
    if (!line.toSub) continue;
    for (const row of line.subAllocations ?? []) {
      const id = row.subcontractorId.trim();
      if (!id) continue;
      map.set(id, (map.get(id) ?? 0) + Math.max(0, Number(row.amount) || 0));
    }
  }
  return [...map.entries()]
    .map(([subcontractorId, amount]) => ({ subcontractorId, amount }))
    .sort((a, b) => b.amount - a.amount || a.subcontractorId.localeCompare(b.subcontractorId));
}
