"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  daysInclusive,
  endDateFromDuration,
  formatRuDate,
  parseEventDate,
  startOfDay,
} from "@/lib/dates";
import { cn } from "@/lib/cn";

const WEEKDAYS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
const MONTHS = [
  "Январь",
  "Февраль",
  "Март",
  "Апрель",
  "Май",
  "Июнь",
  "Июль",
  "Август",
  "Сентябрь",
  "Октябрь",
  "Ноябрь",
  "Декабрь",
];

type Props = {
  date: string;
  durationDays: number;
  onChange: (date: string, durationDays: number) => void;
  disabled?: boolean;
  className?: string;
  /** Field label above the control. */
  label?: string;
  /** Empty-state button text when no date selected. */
  emptyLabel?: string;
  /** Always show calendar (e.g. inside a modal). Default: floating popup. */
  inline?: boolean;
  /** Tighter label and field spacing. */
  dense?: boolean;
  /** Label + date in one line, no field chrome — for peek rows. */
  bare?: boolean;
  allowClear?: boolean;
};

function sameDay(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function DateRangePicker({
  date,
  durationDays,
  onChange,
  disabled,
  className,
  label: fieldLabel = "Даты мероприятия",
  emptyLabel = "Выберите даты…",
  inline = false,
  dense = false,
  bare = false,
  allowClear = true,
}: Props) {
  const start = parseEventDate(date);
  const end = start
    ? endDateFromDuration(start, durationDays || 1)
    : null;

  const initialMonth = start || new Date();
  const [view, setView] = useState(
    () => new Date(initialMonth.getFullYear(), initialMonth.getMonth(), 1),
  );
  const [pickingEnd, setPickingEnd] = useState(false);
  const [anchor, setAnchor] = useState<Date | null>(null);
  const [open, setOpen] = useState(inline);
  const [popup, setPopup] = useState<{ top: number; left: number } | null>(
    null,
  );
  const rootRef = useRef<HTMLDivElement>(null);
  const calRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const [prevInline, setPrevInline] = useState(inline);
  if (prevInline !== inline) {
    setPrevInline(inline);
    if (inline) setOpen(true);
  }

  function closePopup() {
    if (inline) return;
    setOpen(false);
    setPopup(null);
    setPickingEnd(false);
    setAnchor(null);
  }

  function placePopup() {
    const el = triggerRef.current ?? rootRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const calW = 232;
    const calH = 280;
    let left = r.left;
    if (left + calW > window.innerWidth - 8) {
      left = Math.max(8, window.innerWidth - calW - 8);
    }
    let top = r.bottom + 6;
    if (top + calH > window.innerHeight - 8) {
      top = Math.max(8, r.top - calH - 6);
    }
    setPopup({ top, left });
  }

  function openPopup() {
    if (disabled || inline) return;
    if (open) {
      closePopup();
      return;
    }
    const d = parseEventDate(date) || new Date();
    setView(new Date(d.getFullYear(), d.getMonth(), 1));
    placePopup();
    setOpen(true);
  }

  useEffect(() => {
    if (inline || !open) return;
    function onDoc(e: MouseEvent) {
      const node = e.target as Node;
      if (rootRef.current?.contains(node)) return;
      if (calRef.current?.contains(node)) return;
      setOpen(false);
      setPopup(null);
      setPickingEnd(false);
      setAnchor(null);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      setOpen(false);
      setPickingEnd(false);
      setAnchor(null);
    }
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [inline, open]);

  const cells = useMemo(() => {
    const year = view.getFullYear();
    const month = view.getMonth();
    const first = new Date(year, month, 1);
    const startPad = (first.getDay() + 6) % 7;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const items: Array<{ key: string; day: Date | null }> = [];
    for (let i = 0; i < startPad; i++) {
      items.push({ key: `pad-${i}`, day: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const day = new Date(year, month, d, 12);
      items.push({ key: formatRuDate(day), day });
    }
    return items;
  }, [view]);

  const rangeStart = pickingEnd && anchor ? startOfDay(anchor) : start;
  const rangeEnd = pickingEnd && anchor ? null : end;

  function handleDayClick(day: Date) {
    if (disabled) return;
    const clicked = startOfDay(day);

    if (!pickingEnd || !anchor) {
      setAnchor(clicked);
      setPickingEnd(true);
      onChange(formatRuDate(clicked), 1);
      return;
    }

    const a = startOfDay(anchor);
    const b = clicked;
    const from = a.getTime() <= b.getTime() ? a : b;
    const to = a.getTime() <= b.getTime() ? b : a;
    onChange(formatRuDate(from), daysInclusive(from, to));
    setPickingEnd(false);
    setAnchor(null);
    if (!inline) setOpen(false);
  }

  function inRange(day: Date) {
    if (!rangeStart) return false;
    const t = startOfDay(day).getTime();
    if (pickingEnd && anchor) {
      return sameDay(day, anchor);
    }
    if (!rangeEnd) return sameDay(day, rangeStart);
    const a = startOfDay(rangeStart).getTime();
    const b = startOfDay(rangeEnd).getTime();
    return t >= Math.min(a, b) && t <= Math.max(a, b);
  }

  function isEdge(day: Date) {
    if (!rangeStart) return false;
    if (pickingEnd && anchor) return sameDay(day, anchor);
    if (sameDay(day, rangeStart)) return true;
    if (rangeEnd && sameDay(day, rangeEnd)) return true;
    return false;
  }

  const valueLabel = !start
    ? emptyLabel
    : durationDays <= 1
      ? formatRuDate(start)
      : `${formatRuDate(start)} — ${formatRuDate(endDateFromDuration(start, durationDays))}${
          bare ? "" : ` (${durationDays} дн.)`
        }`;

  const calendar = (
    <div
      ref={calRef}
      className={cn(
        "rounded-lg border border-[var(--line)] bg-[var(--panel)] p-2 shadow-lg",
        !inline && "w-[232px]",
      )}
    >
      <div className="mb-1.5 flex items-center justify-between">
        <button
          type="button"
          className="btn-icon h-6 w-6 text-sm"
          disabled={disabled}
          onClick={() =>
            setView((v) => new Date(v.getFullYear(), v.getMonth() - 1, 1))
          }
          aria-label="Предыдущий месяц"
        >
          ‹
        </button>
        <span className="text-xs font-medium">
          {MONTHS[view.getMonth()]} {view.getFullYear()}
        </span>
        <button
          type="button"
          className="btn-icon h-6 w-6 text-sm"
          disabled={disabled}
          onClick={() =>
            setView((v) => new Date(v.getFullYear(), v.getMonth() + 1, 1))
          }
          aria-label="Следующий месяц"
        >
          ›
        </button>
      </div>

      <div className="grid grid-cols-7 gap-px text-center text-caption text-[var(--muted)]">
        {WEEKDAYS.map((w) => (
          <div key={w} className="py-0.5">
            {w}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-px">
        {cells.map(({ key, day }) => {
          if (!day) {
            return <div key={key} className="h-7" />;
          }
          const selected = inRange(day);
          const edge = isEdge(day);
          const today = sameDay(day, new Date());
          return (
            <button
              key={key}
              type="button"
              disabled={disabled}
              onClick={() => handleDayClick(day)}
              className={cn(
                "flex h-7 items-center justify-center rounded text-xs tabular-nums transition-colors",
                "hover:bg-[var(--accent)]/15 disabled:opacity-40",
                today && !selected && "ring-1 ring-[var(--line)]",
                selected && !edge && "bg-[var(--accent)]/20 text-[var(--ink)]",
                edge && "bg-[var(--accent)] font-medium text-white",
              )}
            >
              {day.getDate()}
            </button>
          );
        })}
      </div>

      <p className="mt-1.5 text-caption leading-snug text-[var(--muted)]">
        {pickingEnd
          ? "Выберите конечную дату"
          : "Клик — начало, ещё раз — конец"}
      </p>

      {start && !disabled && allowClear && (
        <button
          type="button"
          className="mt-0.5 text-caption text-[var(--accent-deep)] hover:underline"
          onClick={() => {
            onChange("", 1);
            setPickingEnd(false);
            setAnchor(null);
          }}
        >
          Очистить
        </button>
      )}
    </div>
  );

  if (inline) {
    return (
      <div className={cn("text-sm", className)}>
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <span className="text-[var(--muted)]">{fieldLabel}</span>
          <span className="tabular-nums text-[var(--ink)]">{valueLabel}</span>
        </div>
        {calendar}
      </div>
    );
  }

  const popupNode =
    open && popup && typeof document !== "undefined"
      ? createPortal(
          <div
            className="fixed z-[90]"
            style={{ top: popup.top, left: popup.left }}
          >
            {calendar}
          </div>,
          document.body,
        )
      : null;

  if (bare) {
    return (
      <div ref={rootRef} className={cn("text-sm", className)}>
        <button
          ref={triggerRef}
          type="button"
          disabled={disabled}
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-label={`${fieldLabel}: ${valueLabel}`}
          onClick={openPopup}
          className={cn(
            "inline-flex min-h-8 max-w-full items-baseline gap-1 text-left",
            disabled
              ? "cursor-default"
              : "rounded-[var(--radius-sm)] hover:bg-[var(--ink)]/6",
          )}
        >
          <span className="text-[var(--muted)]">{fieldLabel}:</span>
          <span
            className={cn(
              "tabular-nums",
              start ? "text-[var(--ink)]" : "text-[var(--muted)]",
              !disabled && "underline decoration-[var(--line)] underline-offset-4",
            )}
          >
            {start ? valueLabel : "—"}
          </span>
        </button>
        {popupNode}
      </div>
    );
  }

  return (
    <div ref={rootRef} className={cn("relative text-sm", className)}>
      <span className={cn(dense && "text-caption", "text-[var(--muted)]")}>
        {fieldLabel}
      </span>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-expanded={open}
        aria-haspopup="dialog"
        className={cn(
          "field flex w-full items-center justify-between gap-2 text-left",
          dense ? "mt-0.5" : "mt-1",
          !start && "text-[var(--muted)]",
        )}
        onClick={openPopup}
      >
        <span className="truncate tabular-nums">{valueLabel}</span>
        <span className="shrink-0 text-[var(--muted)]" aria-hidden>
          ▾
        </span>
      </button>

      {popupNode ??
        (open && !popup ? (
          <div className="absolute left-0 top-full z-40 mt-1">{calendar}</div>
        ) : null)}
    </div>
  );
}
