"use client";

import type { DragEvent } from "react";

export function DragHandle({
  label,
  onDragStart,
  onDragEnd,
}: {
  label: string;
  onDragStart: (e: DragEvent) => void;
  onDragEnd: () => void;
}) {
  return (
    <span
      draggable
      title={label}
      aria-label={label}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      className="mt-1 inline-flex cursor-grab select-none items-center justify-center rounded px-1 text-[var(--muted)] hover:bg-black/5 hover:text-[var(--ink)] active:cursor-grabbing"
    >
      ⠿
    </span>
  );
}

export function RowActions({ onRemove }: { onRemove: () => void }) {
  return (
    <div className="flex gap-1">
      <button
        type="button"
        className="btn-icon text-[var(--danger)]"
        onClick={onRemove}
        title="Удалить"
      >
        ×
      </button>
    </div>
  );
}

/** Линия, куда встанет позиция, перетаскиваемая из каталога. */
export function CatalogGapRow({ colSpan }: { colSpan: number }) {
  return (
    <tr className="relative h-0 border-0">
      <td colSpan={colSpan} className="relative h-0 p-0">
        <div
          className="pointer-events-none absolute inset-x-0 z-20"
          style={{ height: 0, top: 0 }}
        >
          <div className="absolute inset-x-3 top-0 h-0.5 -translate-y-1/2 bg-[var(--accent)]" />
        </div>
      </td>
    </tr>
  );
}
