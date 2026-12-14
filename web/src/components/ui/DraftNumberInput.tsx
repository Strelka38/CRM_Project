"use client";

import { useState } from "react";
import { cn } from "@/lib/cn";

type Props = {
  /** Сохранённое число. null — показать placeholderValue, пока поле не редактируют. */
  value: number | null;
  onChange: (value: number | null) => void;
  /** Что видно, пока своего числа нет. */
  placeholderValue?: number;
  /** Пустое поле при уходе: null сбрасывает override, число записывает его. */
  emptyAs?: number | null;
  min?: number;
  max?: number;
  className?: string;
  disabled?: boolean;
  placeholder?: string;
  title?: string;
  "aria-label"?: string;
};

function parseTyping(raw: string): number | null | "partial" {
  const t = raw.trim().replace(/\s/g, "").replace(",", ".");
  if (t === "") return null;
  if (t === "." || t.endsWith(".")) return "partial";
  const n = Number(t);
  return Number.isFinite(n) ? n : "partial";
}

function parseCommit(raw: string): number | null {
  const t = raw.trim().replace(/\s/g, "").replace(",", ".");
  if (t === "" || t === ".") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

function clamp(n: number, min?: number, max?: number) {
  let x = n;
  if (min != null) x = Math.max(min, x);
  if (max != null) x = Math.min(max, x);
  return x;
}

/**
 * Число в ячейке таблицы. Пока поле в фокусе, его можно стереть и набрать заново:
 * значение не подставляется обратно на каждый Backspace.
 */
export function DraftNumberInput({
  value,
  onChange,
  placeholderValue,
  emptyAs = 0,
  min,
  max,
  className,
  disabled,
  placeholder,
  title,
  "aria-label": ariaLabel,
}: Props) {
  const idle =
    value != null
      ? String(value)
      : placeholderValue != null
        ? String(placeholderValue)
        : "";
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? idle;

  function commit(raw: string) {
    const parsed = parseCommit(raw);
    if (parsed == null) {
      onChange(emptyAs);
      return;
    }
    const next = clamp(parsed, min, max);
    if (value == null && placeholderValue != null && next === placeholderValue) {
      onChange(null);
      return;
    }
    onChange(next);
  }

  return (
    <input
      type="text"
      inputMode="decimal"
      autoComplete="off"
      spellCheck={false}
      aria-label={ariaLabel}
      disabled={disabled}
      placeholder={placeholder}
      title={title}
      className={cn("field tabular-nums", className)}
      value={shown}
      onFocus={() => setDraft(shown)}
      onChange={(e) => {
        const raw = e.target.value;
        if (raw !== "" && !/^[\d\s.,]*$/.test(raw)) return;
        setDraft(raw);
        const parsed = parseTyping(raw);
        if (typeof parsed !== "number") return;
        const next = clamp(parsed, min, max);
        if (value == null && placeholderValue != null && next === placeholderValue) return;
        if (next !== value) onChange(next);
      }}
      onBlur={(e) => {
        commit(e.currentTarget.value);
        setDraft(null);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          e.currentTarget.blur();
        }
      }}
    />
  );
}
