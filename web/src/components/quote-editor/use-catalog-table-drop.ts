"use client";

import { useState, type DragEvent, type RefObject } from "react";
import type { PickedCatalogItem } from "@/components/CatalogPicker";
import {
  isCatalogDrag,
  nearestInsertGap,
  parseCatalogDrag,
  relatedTargetStillInside,
} from "@/lib/catalog-dnd";

/**
 * Перетаскивание позиции из каталога в таблицу сметы: подсветка таблицы
 * и линия между строками, куда встанет позиция.
 */
export function useCatalogTableDrop({
  tableRef,
  enabled,
  onInsertAt,
  onAppend,
}: {
  tableRef: RefObject<HTMLDivElement | null>;
  enabled: boolean;
  onInsertAt: (index: number, item: PickedCatalogItem, qty: number) => void;
  onAppend: (item: PickedCatalogItem, qty: number) => void;
}) {
  const [over, setOver] = useState(false);
  const [gapIndex, setGapIndex] = useState<number | null>(null);

  function updateInsertHint(clientY: number) {
    const root = tableRef.current;
    if (!root || !enabled) return;
    const rows = root.querySelectorAll<HTMLElement>("[data-quote-row]");
    const best = nearestInsertGap(rows, clientY, gapIndex);
    setGapIndex((prev) => (prev === best ? prev : best));
  }

  /** `true` — событие было про каталог и уже обработано. */
  function onDragOver(e: DragEvent) {
    if (!enabled || !isCatalogDrag(e.dataTransfer)) return false;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = "copy";
    if (!over) setOver(true);
    updateInsertHint(e.clientY);
    return true;
  }

  function onDragLeave(e: DragEvent) {
    if (!isCatalogDrag(e.dataTransfer)) return;
    if (relatedTargetStillInside(e.currentTarget, e.relatedTarget)) return;
    setOver(false);
    setGapIndex(null);
  }

  /** `true` — событие было про каталог и уже обработано. */
  function onDrop(e: DragEvent) {
    if (!enabled || !isCatalogDrag(e.dataTransfer)) return false;
    e.preventDefault();
    e.stopPropagation();
    const payload = parseCatalogDrag(e.dataTransfer);
    setOver(false);
    if (!payload) {
      setGapIndex(null);
      return true;
    }
    const rows = tableRef.current?.querySelectorAll<HTMLElement>("[data-quote-row]");
    if (rows && rows.length > 0) {
      const index = nearestInsertGap(rows, e.clientY, gapIndex);
      onInsertAt(index, payload.item, payload.qty);
    } else {
      onAppend(payload.item, payload.qty);
    }
    setGapIndex(null);
    return true;
  }

  function reset() {
    setOver(false);
    setGapIndex(null);
  }

  return { over, gapIndex, onDragOver, onDragLeave, onDrop, reset };
}
