"use client";

import { useMemo, useState } from "react";
import { cn } from "./cn";
import { IconCaretDownFilled, IconCaretUpFilled, IconSelector } from "./icons";
import {
  hasViewMemory,
  readViewMemory,
  writeViewMemory,
} from "@/lib/view-memory";
import {
  nextSortState,
  sortRows,
  type SortDir,
  type SortState,
} from "@/lib/table-sort";

/** Память вида живёт только в браузере и пуста при загрузке — гидрация совпадает. */
function rememberedSort(memoryKey: string | undefined): SortState | null {
  if (!memoryKey || !hasViewMemory(memoryKey)) return null;
  return readViewMemory<SortState | null>(memoryKey) ?? null;
}

export function useTableSort<T>(
  rows: T[],
  getValue: (row: T, key: string) => unknown,
  memoryKey?: string,
) {
  const [state, setState] = useState(() => ({
    key: memoryKey,
    sort: rememberedSort(memoryKey),
  }));
  let sort = state.sort;
  if (state.key !== memoryKey) {
    sort = rememberedSort(memoryKey);
    setState({ key: memoryKey, sort });
  }
  const sorted = useMemo(
    () => sortRows(rows, sort, getValue),
    [rows, sort, getValue],
  );
  function onSort(key: string) {
    setState((prev) => {
      const next = nextSortState(prev.sort, key);
      if (memoryKey) writeViewMemory(memoryKey, next);
      return { key: memoryKey, sort: next };
    });
  }
  return { sorted, sort, onSort };
}

function SortCaret({ active, dir }: { active: boolean; dir: SortDir | null }) {
  const Icon = active && dir === "desc" ? IconCaretDownFilled : IconCaretUpFilled;
  return (
    <span
      className={cn("data-table-sort-caret", active && "is-active")}
      aria-hidden
    >
      {active ? <Icon size={10} /> : <IconSelector size={12} />}
    </span>
  );
}

export function SortableTh({
  label,
  sortKey,
  state,
  onSort,
  className,
  align = "left",
}: {
  label: string;
  sortKey: string;
  state: SortState | null;
  onSort: (key: string) => void;
  className?: string;
  align?: "left" | "right" | "center";
}) {
  const active = state?.key === sortKey;
  const dir = active ? state?.dir ?? null : null;
  const ariaSort = !active ? "none" : dir === "asc" ? "ascending" : "descending";
  return (
    <th
      data-col={sortKey}
      data-label={label}
      className={cn(
        align === "right" && "text-right",
        align === "center" && "text-center",
        align === "left" && "text-left",
        className,
      )}
      aria-sort={ariaSort}
    >
      <button
        type="button"
        className="data-table-sort"
        onClick={() => onSort(sortKey)}
        title={
          !active
            ? `Сортировать по полю «${label}»`
            : dir === "asc"
              ? "По убыванию"
              : "Сбросить сортировку"
        }
      >
        {label}
        <SortCaret active={active} dir={dir} />
      </button>
    </th>
  );
}
