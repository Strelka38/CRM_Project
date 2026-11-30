"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";

export const RU_MONTHS = [
  "январь",
  "февраль",
  "март",
  "апрель",
  "май",
  "июнь",
  "июль",
  "август",
  "сентябрь",
  "октябрь",
  "ноябрь",
  "декабрь",
] as const;

export function CalendarMonthYearJump({
  year,
  month,
  onJump,
}: {
  year: number;
  month: number;
  onJump: (year: number, month: number) => void;
}) {
  const [open, setOpen] = useState<null | "month" | "year">(null);
  const [yearFrom, setYearFrom] = useState(year - 4);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onDoc(e: Event) {
      if (boxRef.current?.contains(e.target as Node)) return;
      setOpen(null);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(null);
    }
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const monthName = RU_MONTHS[month] ?? "";
  const years = Array.from({ length: 12 }, (_, i) => yearFrom + i);

  return (
    <div ref={boxRef} className="relative flex flex-wrap items-baseline gap-x-2">
      <h1 className="font-display flex flex-wrap items-baseline gap-x-2 text-lg tracking-tight text-[var(--ink)] md:text-2xl">
        <button
          type="button"
          className="capitalize underline-offset-4 hover:underline"
          aria-expanded={open === "month"}
          aria-haspopup="listbox"
          onClick={() => setOpen((v) => (v === "month" ? null : "month"))}
        >
          {monthName}
        </button>
        <button
          type="button"
          className="underline-offset-4 hover:underline"
          aria-expanded={open === "year"}
          aria-haspopup="listbox"
          onClick={() => {
            setYearFrom(year - 4);
            setOpen((v) => (v === "year" ? null : "year"));
          }}
        >
          {year} г.
        </button>
      </h1>

      {open === "month" ? (
        <div
          role="listbox"
          aria-label="Месяц"
          className="absolute left-0 top-full z-40 mt-1.5 grid w-[17.5rem] grid-cols-3 gap-1 rounded-xl border border-[var(--line)] bg-[var(--panel)] p-2 shadow-xl"
        >
          {RU_MONTHS.map((label, i) => (
            <button
              key={label}
              type="button"
              role="option"
              aria-selected={i === month}
              className={cn(
                "rounded-lg px-2 py-1.5 text-left text-sm capitalize hover:bg-[var(--ink)]/10",
                i === month && "bg-[var(--ink)]/10 font-medium text-[var(--ink)]",
              )}
              onClick={() => {
                onJump(year, i);
                setOpen(null);
              }}
            >
              {label}
            </button>
          ))}
        </div>
      ) : null}

      {open === "year" ? (
        <div
          role="listbox"
          aria-label="Год"
          className="absolute left-0 top-full z-40 mt-1.5 w-[17.5rem] rounded-xl border border-[var(--line)] bg-[var(--panel)] p-2 shadow-xl"
        >
          <div className="mb-1 flex items-center justify-between px-1">
            <button
              type="button"
              className="flex size-7 items-center justify-center rounded-full text-[var(--muted)] hover:bg-[var(--ink)]/10 hover:text-[var(--ink)]"
              aria-label="Предыдущие годы"
              onClick={() => setYearFrom((v) => v - 12)}
            >
              ←
            </button>
            <span className="text-xs text-[var(--muted)]">
              {years[0]}–{years[years.length - 1]}
            </span>
            <button
              type="button"
              className="flex size-7 items-center justify-center rounded-full text-[var(--muted)] hover:bg-[var(--ink)]/10 hover:text-[var(--ink)]"
              aria-label="Следующие годы"
              onClick={() => setYearFrom((v) => v + 12)}
            >
              →
            </button>
          </div>
          <div className="grid grid-cols-3 gap-1">
            {years.map((y) => (
              <button
                key={y}
                type="button"
                role="option"
                aria-selected={y === year}
                className={cn(
                  "rounded-lg px-2 py-1.5 text-sm tabular-nums hover:bg-[var(--ink)]/10",
                  y === year && "bg-[var(--ink)]/10 font-medium text-[var(--ink)]",
                )}
                onClick={() => {
                  onJump(y, month);
                  setOpen(null);
                }}
              >
                {y}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
