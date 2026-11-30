"use client";

import { Button } from "@/components/ui";
import { PayoutsEventsLedger } from "@/components/payouts-events/PayoutsEventsLedger";
import { cn } from "@/lib/cn";
import { CATALOG_OWNERS, type CatalogOwnerValue } from "@/lib/catalog-owner";
import {
  formatYearMonthLabel,
  parseYearMonth,
  shiftYearMonth,
  toYearMonthParam,
} from "@/lib/period";
import { useRememberedState } from "@/lib/use-view-memory";

const FIRMS: Array<{ value: CatalogOwnerValue | "all"; label: string }> = [
  { value: "all", label: "Все" },
  ...CATALOG_OWNERS.map((owner) => ({ value: owner.value, label: owner.short })),
];

/** Срост сеткой: мероприятия сверху вниз, дни слева направо, без сумм. */
export function RosterBoard({
  showingDesktop,
  viewToggle,
}: {
  showingDesktop: boolean;
  viewToggle: React.ReactNode;
}) {
  const [ym, setYm] = useRememberedState("roster.board.ym", () =>
    toYearMonthParam(parseYearMonth(null)),
  );
  const [firm, setFirm] = useRememberedState<CatalogOwnerValue | "all">(
    "roster.board.firm",
    "all",
  );
  const [query, setQuery] = useRememberedState("roster.board.query", "");
  const month = parseYearMonth(ym || null);

  return (
    <div className={cn("w-full", showingDesktop ? "px-4 pt-5 md:px-6" : "px-3 pb-20 pt-2")}>
      <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h1 className="font-display text-2xl tracking-tight first-letter:uppercase text-[var(--ink)]">
            {formatYearMonthLabel(month)}
          </h1>
          <p className="mt-0.5 text-xs text-[var(--muted)]">
            Срост — кто где работает: мероприятия по дням, вакансии и монтажники.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {viewToggle}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setYm(toYearMonthParam(parseYearMonth(null)))}
          >
            Сегодня
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="size-8 !px-0"
            aria-label="Предыдущий месяц"
            onClick={() => setYm(toYearMonthParam(shiftYearMonth(month, -1)))}
          >
            ←
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="size-8 !px-0"
            aria-label="Следующий месяц"
            onClick={() => setYm(toYearMonthParam(shiftYearMonth(month, 1)))}
          >
            →
          </Button>
        </div>
      </header>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="ui-segmented" role="group" aria-label="Фирма">
          {FIRMS.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={firm === option.value}
              onClick={() => setFirm(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>
        <input
          className="field w-48"
          placeholder="Поиск"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>

      <PayoutsEventsLedger
        mode="roster"
        ym={toYearMonthParam(month)}
        firm={firm}
        query={query}
        onChanged={() => {}}
      />
    </div>
  );
}

/** Переключатель вида сроста. */
export function RosterViewToggle({
  value,
  onChange,
}: {
  value: "board" | "lanes";
  onChange: (next: "board" | "lanes") => void;
}) {
  return (
    <div className="ui-segmented" role="group" aria-label="Вид сроста">
      <button type="button" aria-pressed={value === "board"} onClick={() => onChange("board")}>
        Сетка
      </button>
      <button
        type="button"
        aria-pressed={value === "lanes"}
        title="Прежний вид: аренда, задачи, перетаскивание и растяжение слотов"
        onClick={() => onChange("lanes")}
      >
        Полосы
      </button>
    </div>
  );
}
