import { Button } from "@/components/ui";
import { cn } from "@/lib/cn";
import { CATALOG_OWNERS, type CatalogOwnerValue } from "@/lib/catalog-owner";
import { OWNER_FILL } from "@/lib/event-color";
import {
  ROSTER_KIND_COLORS,
  ROSTER_KIND_LABELS,
  type RosterKind,
} from "@/lib/roster";
import { FilterChip } from "./FilterChip";
import { KIND_ORDER } from "./layout";

/** Заголовок периода, навигация по дням и фильтры видов / фирм. */
export function RosterToolbar({
  rangeLabel,
  showingDesktop,
  kinds,
  ownerFilter,
  onToday,
  onShiftDays,
  onToggleKind,
  onToggleOwner,
}: {
  rangeLabel: string;
  showingDesktop: boolean;
  kinds: Record<RosterKind, boolean>;
  ownerFilter: Record<CatalogOwnerValue, boolean>;
  onToday: () => void;
  onShiftDays: (delta: number) => void;
  onToggleKind: (kind: RosterKind) => void;
  onToggleOwner: (owner: CatalogOwnerValue) => void;
}) {
  return (
    <>
      <header
        className={cn(
          "flex items-center justify-between gap-2 py-2",
          showingDesktop ? "px-1" : "px-4",
        )}
      >
        <div className="min-w-0">
          <h1 className="font-display text-2xl tracking-tight first-letter:uppercase text-[var(--ink)]">
            {rangeLabel}
          </h1>
          <p className="mt-0.5 text-xs text-[var(--muted)]">
            Срост — кто занят на мероприятии, аренде и задаче. Перетащите
            сотрудника, потяните край слота или снимите человека крестиком.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <Button type="button" variant="ghost" size="sm" onClick={onToday}>
            Сегодня
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="size-8 rounded-full !px-0"
            onClick={() => onShiftDays(-1)}
            aria-label="На день назад"
          >
            ←
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="size-8 rounded-full !px-0"
            onClick={() => onShiftDays(1)}
            aria-label="На день вперёд"
          >
            →
          </Button>
        </div>
      </header>

      <div
        className={cn(
          "flex flex-wrap items-center gap-x-3 gap-y-1 pb-1.5",
          showingDesktop ? "px-1" : "px-3",
        )}
        role="group"
        aria-label="Фильтры сроста"
      >
        {KIND_ORDER.map((kind) => (
          <FilterChip
            key={kind}
            label={ROSTER_KIND_LABELS[kind]}
            color={ROSTER_KIND_COLORS[kind]}
            active={kinds[kind]}
            onToggle={() => onToggleKind(kind)}
          />
        ))}
        <span className="mx-1 hidden h-3 w-px bg-[var(--line)] sm:inline-block" />
        {CATALOG_OWNERS.map((owner) => (
          <FilterChip
            key={owner.value}
            label={owner.short}
            color={OWNER_FILL[owner.value]}
            active={ownerFilter[owner.value]}
            title={`Мероприятия менеджеров ${owner.label}`}
            onToggle={() => onToggleOwner(owner.value)}
          />
        ))}
      </div>
    </>
  );
}
