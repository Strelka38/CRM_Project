"use client";

import { cn } from "@/lib/cn";
import type { CustomLineKind } from "./block-ops";

const LINE_KINDS = [
  ["rental", "Аренда"],
  ["service", "Услуга"],
] as const;

/** Кнопки под листом: каталог (в шите на мобильном), раздел, своя позиция. */
export function QuoteAddLineBar({
  catalogInSheet,
  onOpenCatalog,
  onAddSection,
  onAddItem,
  lineKind,
  onLineKindChange,
}: {
  catalogInSheet: boolean;
  onOpenCatalog: () => void;
  onAddSection: () => void;
  onAddItem: () => void;
  lineKind: CustomLineKind;
  onLineKindChange: (kind: CustomLineKind) => void;
}) {
  return (
    <div className="quote-dense flex flex-wrap gap-1">
      {catalogInSheet ? (
        <button
          type="button"
          onClick={onOpenCatalog}
          className="min-h-11 w-full rounded-sm border border-[var(--accent)]/40 px-2 py-2 text-[11px] text-[var(--accent)] md:min-h-0 md:rounded-md md:px-2.5 md:py-1.5 md:text-xs"
        >
          Добавить из каталога
        </button>
      ) : null}
      <button
        type="button"
        onClick={onAddSection}
        className="min-h-11 flex-1 rounded-sm border border-[var(--line)] px-2 py-2 text-[11px] md:min-h-0 md:flex-none md:rounded-md md:px-2.5 md:py-1.5 md:text-xs"
      >
        + Раздел
      </button>
      <div className="flex min-h-11 flex-1 items-stretch gap-1 md:min-h-0 md:flex-none">
        <button
          type="button"
          onClick={onAddItem}
          title={lineKind === "service" ? "Добавить услугу" : "Добавить арендную позицию"}
          className="min-h-11 flex-1 rounded-sm border border-[var(--line)] px-2 py-2 text-[11px] md:min-h-0 md:flex-none md:rounded-md md:px-2.5 md:py-1.5 md:text-xs"
        >
          + Позиция
        </button>
        <div
          role="group"
          aria-label="Тип новой позиции"
          className="flex shrink-0 items-center rounded-md border border-[var(--line)] p-0.5"
        >
          {LINE_KINDS.map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={lineKind === value}
              onClick={() => onLineKindChange(value)}
              className={cn(
                "rounded-[5px] px-2 py-1 text-[11px] md:text-xs",
                lineKind === value
                  ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                  : "text-[var(--muted)] hover:text-[var(--ink)]",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
