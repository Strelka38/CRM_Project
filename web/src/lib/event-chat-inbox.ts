import {
  CATALOG_OWNER_VALUES,
  type CatalogOwnerValue,
} from "@/lib/catalog-owner";
import {
  LIFECYCLE_STATUSES,
  type LifecycleStatus,
} from "@/lib/lifecycle";

export type CalendarEntryKind = "RENTAL" | "TASK" | "DAY_OFF";

/** Те же три оси, что у фильтров календаря: статус, фирма, вид записи. */
export type CalendarChatFilters = {
  lifecycles: Record<LifecycleStatus, boolean>;
  kinds: Record<CalendarEntryKind, boolean>;
  companies: Record<CatalogOwnerValue, boolean>;
};

export type EventChatKind = "quote" | "task";

export type EventChatRow = {
  id: string;
  kind: EventChatKind;
  title: string;
  preview: string;
  at: string | null;
  unread: number;
  companies: CatalogOwnerValue[];
  lifecycle: LifecycleStatus;
  paid: boolean;
};

export function defaultCalendarChatFilters(): CalendarChatFilters {
  return {
    lifecycles: {
      CALCULATED: true,
      CONFIRMED: true,
      CANCELLED: true,
      COMPLETED: false,
    },
    kinds: {
      RENTAL: true,
      TASK: true,
      DAY_OFF: true,
    },
    companies: {
      SHOW_MASTER: true,
      DIAKOM: true,
      NE_EVENT: true,
    },
  };
}

export function mergeCalendarChatFilters(
  stored: Partial<CalendarChatFilters> | null | undefined,
): CalendarChatFilters {
  const base = defaultCalendarChatFilters();
  if (!stored) return base;
  return {
    lifecycles: { ...base.lifecycles, ...stored.lifecycles },
    kinds: { ...base.kinds, ...stored.kinds },
    companies: { ...base.companies, ...stored.companies },
  };
}

/**
 * Кто видит один тред. Ведущий (владелец сметы или автор задачи) попадает
 * в тот же набор, без второй строки, если он же назначен или сам написал.
 */
export function chatVisibleTo(
  userId: string,
  row: {
    leadId: string | null;
    assigneeIds: Array<string | null | undefined>;
    authorIds: Array<string | null | undefined>;
    hasMessages: boolean;
  },
): boolean {
  const assignees = new Set(row.assigneeIds.filter((id): id is string => Boolean(id)));
  const authors = new Set(row.authorIds.filter((id): id is string => Boolean(id)));
  if (assignees.has(userId) || authors.has(userId)) return true;
  const live = assignees.size > 0 || authors.size > 0 || row.hasMessages;
  return Boolean(live && row.leadId && row.leadId === userId);
}

/** Один id треда на событие, даже если человек и ведущий, и исполнитель. */
export function uniqueVisibleThreadIds(
  userId: string,
  rows: Array<{
    id: string;
    leadId: string | null;
    assigneeIds: Array<string | null | undefined>;
    authorIds: Array<string | null | undefined>;
    hasMessages: boolean;
  }>,
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const row of rows) {
    if (seen.has(row.id) || !chatVisibleTo(userId, row)) continue;
    seen.add(row.id);
    out.push(row.id);
  }
  return out;
}

/** Фильтр прячет только чужие фирмы. «Посчитано» и отменённые остаются в списке. */
export function quoteChatPassesFilters(
  row: Pick<EventChatRow, "lifecycle" | "paid" | "companies">,
  filters: CalendarChatFilters,
): boolean {
  if (
    row.companies.length > 0 &&
    !row.companies.some((company) => filters.companies[company])
  ) {
    return false;
  }
  return true;
}

export function eventChatPassesFilters(
  row: EventChatRow,
  filters: CalendarChatFilters,
): boolean {
  if (row.kind === "task") return filters.kinds.TASK;
  return quoteChatPassesFilters(row, filters);
}

export function isLifecycleStatus(value: string): value is LifecycleStatus {
  return (LIFECYCLE_STATUSES as readonly string[]).includes(value);
}

export function isOwnerList(values: readonly string[]): CatalogOwnerValue[] {
  return CATALOG_OWNER_VALUES.filter((owner) => values.includes(owner));
}
