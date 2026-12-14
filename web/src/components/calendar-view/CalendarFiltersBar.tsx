import type { CalendarEntryKind } from "@/components/CalendarEntryFormModal";
import { OwnerTagsPicker } from "@/components/OwnerTagsPicker";
import { cn } from "@/components/ui/cn";
import { ENTRY_KIND_COLORS } from "@/lib/calendar-entries";
import {
  CATALOG_OWNER_VALUES,
  type CatalogOwnerValue,
} from "@/lib/catalog-owner";
import type { CSSProperties } from "react";
import { FilterChip } from "./FilterChip";
import {
  KIND_FILTERS,
  KIND_FILTER_LABELS,
  type CalendarFilters,
} from "./filters";

/**
 * На узком экране globals.css держит `.cal-filters` в одну строку со скроллом.
 * Инлайн перебивает это только у календаря: подписи переносятся внутри ширины.
 */
export function calendarFiltersBarStyle(
  showingDesktop: boolean,
): CSSProperties | undefined {
  if (showingDesktop) return undefined;
  return {
    flexWrap: "wrap",
    overflowX: "clip",
    maxWidth: "100%",
    minWidth: 0,
  };
}

export function CalendarFiltersBar({
  showingDesktop,
  filters,
  onToggleMine,
  onCompanies,
  onToggleKind,
}: {
  showingDesktop: boolean;
  filters: CalendarFilters;
  onToggleMine: () => void;
  onCompanies: (owners: CatalogOwnerValue[]) => void;
  onToggleKind: (kind: CalendarEntryKind) => void;
}) {
  const kinds = KIND_FILTERS.map((kind) => (
    <FilterChip
      key={kind}
      label={KIND_FILTER_LABELS[kind]}
      color={ENTRY_KIND_COLORS[kind]}
      active={filters.kinds[kind]}
      onToggle={() => onToggleKind(kind)}
      showLabel
      compact={!showingDesktop}
    />
  ));

  return (
    <div
      className={cn(
        "cal-filters flex w-full min-w-0 max-w-full shrink-0 items-center gap-y-1",
        showingDesktop ? "flex-wrap gap-x-3 px-1 pb-1.5" : "gap-x-1 px-2 pb-1",
      )}
      style={calendarFiltersBarStyle(showingDesktop)}
      role="group"
      aria-label="Фильтры календаря"
    >
      <button
        type="button"
        aria-pressed={filters.mine}
        onClick={onToggleMine}
        title="Только мои мероприятия и записи"
        className={cn(
          "inline-flex h-7 shrink-0 items-center rounded-[var(--radius-sm)] border px-2 text-caption font-medium transition-colors",
          filters.mine
            ? "border-[var(--accent)] bg-[var(--selected)] text-[var(--ink)]"
            : "border-[var(--line)] text-[var(--muted)] hover:text-[var(--ink)]",
        )}
      >
        Свои
      </button>
      <span className="mx-0.5 h-3 w-px shrink-0 bg-[var(--line)]" aria-hidden />
      <OwnerTagsPicker
        label=""
        compact
        value={CATALOG_OWNER_VALUES.filter((value) => filters.companies[value])}
        onChange={onCompanies}
      />
      <span
        className={cn(
          "cal-kind-sep mx-0.5 h-3 w-px shrink-0 bg-[var(--line)]",
          !showingDesktop && "hidden",
        )}
        aria-hidden
      />
      {showingDesktop ? (
        kinds
      ) : (
        <div className="flex w-full max-w-full shrink-0 basis-full flex-wrap items-center justify-between gap-x-1">
          {kinds}
        </div>
      )}
    </div>
  );
}
