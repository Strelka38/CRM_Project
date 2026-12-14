"use client";

import {
  parseYearMonth,
  shiftYearMonth,
  toYearMonthParam,
  type YearMonth,
} from "@/lib/period";

type Props = {
  value: YearMonth;
  onChange: (next: YearMonth) => void;
  label?: string;
  labelClassName?: string;
  className?: string;
};

/** Месяц выборки: стрелки листают соседние месяцы, поле — прыжок на любой. */
export function MonthStepper({
  value,
  onChange,
  label = "Месяц",
  labelClassName = "text-xs text-[var(--muted)]",
  className = "",
}: Props) {
  return (
    <div
      className={`month-stepper grid max-w-full grid-cols-[auto_minmax(0,1fr)_auto] items-end gap-2 md:gap-1 ${className}`}
    >
      <button
        type="button"
        className="field tap-target inline-flex !w-auto shrink-0 items-center justify-center px-2.5"
        aria-label="Предыдущий месяц"
        onClick={() => onChange(shiftYearMonth(value, -1))}
      >
        ←
      </button>
      <label className="block min-w-0 overflow-hidden text-sm">
        <span className={labelClassName}>{label}</span>
        <input
          type="month"
          className="field mt-1 !w-full min-w-0 max-w-full md:min-w-[9rem]"
          value={toYearMonthParam(value)}
          onChange={(e) => onChange(parseYearMonth(e.target.value || null))}
        />
      </label>
      <button
        type="button"
        className="field tap-target inline-flex !w-auto shrink-0 items-center justify-center px-2.5"
        aria-label="Следующий месяц"
        onClick={() => onChange(shiftYearMonth(value, 1))}
      >
        →
      </button>
    </div>
  );
}
