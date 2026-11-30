import type { CalendarEntryKind } from "@/components/CalendarEntryFormModal";
import type { LifecycleStatus } from "@/components/ui/Badge";
import type { CatalogOwnerValue } from "@/lib/catalog-owner";
import { readViewMemory, writeViewMemory } from "@/lib/view-memory";

export const LIFE_FILTERS = ["CALCULATED", "CANCELLED"] as const satisfies readonly LifecycleStatus[];

export const KIND_FILTERS = ["RENTAL", "TASK", "DAY_OFF"] as const satisfies readonly CalendarEntryKind[];

export const KIND_FILTER_LABELS: Record<CalendarEntryKind, string> = {
  RENTAL: "Аренда",
  TASK: "Задача",
  DAY_OFF: "Выходной",
};

export const FILTERS_MEMORY_KEY = "calendar.filters";

export type CalendarFilters = {
  lifecycles: Record<LifecycleStatus, boolean>;
  kinds: Record<CalendarEntryKind, boolean>;
  companies: Record<CatalogOwnerValue, boolean>;
};

export function defaultFilters(hideDayOffs = false): CalendarFilters {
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
    lifecycles: { ...base.lifecycles, ...stored.lifecycles },
    kinds: { ...base.kinds, ...stored.kinds },
    companies: { ...base.companies, ...stored.companies },
  };
}

export function persistFilters(next: CalendarFilters) {
  writeViewMemory(FILTERS_MEMORY_KEY, {
    lifecycles: { ...next.lifecycles },
    kinds: { ...next.kinds },
    companies: { ...next.companies },
  });
}
