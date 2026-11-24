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
};

/** Месяц выборки: стрелки листают соседние месяцы, поле — прыжок на любой. */
export function MonthStepper({
  value,
  onChange,
  label = "Месяц",
  labelClassName = "text-xs text-[var(--muted)]",
}: Props) {
  return (
    <div className="flex items-end gap-1">
      <button
        type="button"
        className="field !w-auto shrink-0 px-2.5"
        aria-label="Предыдущий месяц"
        onClick={() => onChange(shiftYearMonth(value, -1))}
      >
        ←
      </button>
      <label className="block text-sm">
        <span className={labelClassName}>{label}</span>
        <input
          type="month"
          className="field mt-1 min-w-[9rem]"
          value={toYearMonthParam(value)}
          onChange={(e) => onChange(parseYearMonth(e.target.value || null))}
        />
      </label>
      <button
        type="button"
        className="field !w-auto shrink-0 px-2.5"
        aria-label="Следующий месяц"
        onClick={() => onChange(shiftYearMonth(value, 1))}
      >
        →
      </button>
    </div>
  );
}
