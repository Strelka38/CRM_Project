import type { CalendarEntryKind } from "@/components/CalendarEntryFormModal";
import type { CatalogOwnerValue } from "@/lib/catalog-owner";
import { readViewMemory, writeViewMemory } from "@/lib/view-memory";

export const KIND_FILTERS = ["RENTAL", "TASK", "DAY_OFF"] as const satisfies readonly CalendarEntryKind[];

export const KIND_FILTER_LABELS: Record<CalendarEntryKind, string> = {
  RENTAL: "Аренда",
  TASK: "Задача",
  DAY_OFF: "Выходной",
};

export const FILTERS_MEMORY_KEY = "calendar.filters";

export type CalendarFilters = {
  /** Только мероприятия, где я менеджер или назначен, и мои записи. */
  mine: boolean;
  kinds: Record<CalendarEntryKind, boolean>;
  companies: Record<CatalogOwnerValue, boolean>;
};

export function defaultFilters(hideDayOffs = false): CalendarFilters {
  return {
    mine: false,
    kinds: {
      RENTAL: true,
      TASK: true,
      DAY_OFF: !hideDayOffs,
    },
    companies: {
      SHOW_MASTER: true,
      DIAKOM: true,
      NE_EVENT: true,
    },
  };
}

export function readStoredFilters(): CalendarFilters {
  const stored = readViewMemory<CalendarFilters>(FILTERS_MEMORY_KEY);
  if (!stored) return defaultFilters();
  const base = defaultFilters();
  return {
    mine: stored.mine === true,
    kinds: { ...base.kinds, ...stored.kinds },
    companies: { ...base.companies, ...stored.companies },
  };
}

export function persistFilters(next: CalendarFilters) {
  writeViewMemory(FILTERS_MEMORY_KEY, {
    mine: next.mine,
    kinds: { ...next.kinds },
    companies: { ...next.companies },
  });
}
