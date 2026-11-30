"use client";

import { Fragment, useRef, useState, type DragEvent } from "react";
import type { PickedCatalogItem } from "@/components/CatalogPicker";
import { StockHeaderCells, type StockInfo } from "@/components/StockMarks";
import { TableColumns } from "@/components/ui";
import { cn } from "@/lib/cn";
import { QuoteGroupRow, QuoteItemRow, type RowDragProps } from "./QuoteEstimateRows";
import { CatalogGapRow } from "./row-controls";
import type { CalcLine, EditableBlock, KitPart } from "./types";
import { useCatalogTableDrop } from "./use-catalog-table-drop";

export type QuoteTableOps = {
  onUpdate: (key: string, patch: Partial<EditableBlock>) => void;
  onRemove: (key: string) => void;
  onDropBlock: (fromKey: string, toKey: string) => void;
  onReplaceFromCatalog: (key: string, item: PickedCatalogItem) => void;
  onInsertFromCatalogAt: (index: number, item: PickedCatalogItem, qty: number) => void;
  onAddFromCatalog: (item: PickedCatalogItem, qty: number) => void;
};

/** Таблица листа сметы (десктоп): перестановка строк и вставка из каталога. */
export function QuoteEstimateTable({
  blocks,
  canEdit,
  calcByKey,
  sectionSubtotal,
  stockMap,
  neededByItem,
  cashless,
  selectedKeys,
  onToggleSelected,
  onSelectRange,
  kitsOpen,
  kitParts,
  ops,
}: {
  blocks: EditableBlock[];
  canEdit: boolean;
  calcByKey: Map<string, CalcLine>;
  sectionSubtotal: (title: string | null | undefined) => number;
  stockMap: Record<string, StockInfo | null>;
  neededByItem: Map<string, number>;
  cashless: boolean;
  selectedKeys: Set<string>;
  onToggleSelected: (key: string, shiftKey: boolean) => void;
  onSelectRange: (fromId: string, toId: string) => void;
  kitsOpen: boolean;
  kitParts: Record<string, KitPart[]>;
  ops: QuoteTableOps;
}) {
  const tableRef = useRef<HTMLDivElement>(null);
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [dropKey, setDropKey] = useState<string | null>(null);
  const catalog = useCatalogTableDrop({
    tableRef,
    enabled: canEdit,
    onInsertAt: ops.onInsertFromCatalogAt,
    onAppend: ops.onAddFromCatalog,
  });

  function keepTableScroll(run: () => void) {
    const x = window.scrollX;
    const y = window.scrollY;
    const shell = tableRef.current;
    const left = shell?.scrollLeft ?? 0;
    const top = shell?.scrollTop ?? 0;
    run();
    requestAnimationFrame(() => {
      if (window.scrollX !== x || window.scrollY !== y) window.scrollTo(x, y);
      if (!shell) return;
      if (shell.scrollLeft !== left) shell.scrollLeft = left;
      if (shell.scrollTop !== top) shell.scrollTop = top;
    });
  }

  function catalogGap(index: number) {
    if (!canEdit || !catalog.over || catalog.gapIndex !== index) return null;
    return <CatalogGapRow key={`gap-${index}`} colSpan={canEdit ? 11 : 9} />;
  }

  function rowDragProps(key: string): RowDragProps {
    if (!canEdit) return {};
    return {
      onDragOver: (e) => {
        if (catalog.onDragOver(e)) return;
        if (!dragKey || dragKey === key) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        if (dropKey !== key) setDropKey(key);
      },
      onDragLeave: (e) => {
        const related = e.relatedTarget as Node | null;
        if (related && (e.currentTarget as HTMLElement).contains(related)) {
          return;
        }
        setDropKey((k) => (k === key ? null : k));
      },
      onDrop: (e) => {
        if (catalog.onDrop(e)) return;
        e.preventDefault();
        const from = e.dataTransfer.getData("text/plain") || dragKey;
        setDragKey(null);
        setDropKey(null);
        if (from) ops.onDropBlock(from, key);
      },
    };
  }

  function startDrag(key: string) {
    return (e: DragEvent) => {
      e.dataTransfer.setData("text/plain", key);
      e.dataTransfer.effectAllowed = "move";
      setDragKey(key);
    };
  }

  function endDrag() {
    setDragKey(null);
    setDropKey(null);
  }

  return (
    <div
      ref={tableRef}
      className={cn(
        "data-table-shell quote-estimate-table-wrap hidden min-h-0 md:block md:flex-1",
        catalog.over && "ring-2 ring-inset ring-[var(--accent)]",
      )}
      onDragOver={canEdit ? catalog.onDragOver : undefined}
      onDragLeave={canEdit ? catalog.onDragLeave : undefined}
      onDrop={canEdit ? catalog.onDrop : undefined}
      onPointerDown={(event) => {
        const target = event.target;
        if (!(target instanceof HTMLInputElement) || target.type !== "number") return;
        if (document.activeElement === target) return;
        event.preventDefault();
        target.focus({ preventScroll: true });
      }}
    >
      <TableColumns tableId="quote.estimate">
        <table
          className={cn(
            "data-table quote-estimate-table w-full min-w-[880px] table-fixed text-xs",
            canEdit && "data-table--editable",
          )}
        >
          <colgroup>
            <col />
            <col className="w-14" />
            {canEdit ? <col className="w-10" /> : null}
            <col className="w-20" />
            <col className="w-24" />
            <col className="w-14" />
            <col className="w-8" />
            <col className="w-8" />
            <col className="w-8" />
            <col className="w-24" />
            {canEdit ? <col className="w-9" /> : null}
          </colgroup>
          <thead className="bg-[var(--table-head)] text-caption text-[var(--muted)] font-medium">
            <tr>
              <th data-col="name" data-label="Тип / название" className="px-1.5 py-1.5 text-left">Тип / название</th>
              <th data-col="qty" data-label="Кол-во" className="px-1.5 py-1.5">Кол-во</th>
              {canEdit ? (
                <th
                  data-col="swap"
                  data-label="Замена"
                  className="px-1 py-1.5 text-center"
                  title="Замена из каталога"
                >
                  ⇄
                </th>
              ) : null}
              <th data-col="price" data-label="Цена" className="px-1.5 py-1.5">Цена</th>
              <th data-col="day" data-label="Режим дня" className="px-1.5 py-1.5">Режим дня</th>
              <th data-col="coef" data-label="Коэф" className="px-1.5 py-1.5">Коэф</th>
              <StockHeaderCells />
              <th data-col="sum" data-label="Сумма" className="px-1.5 py-1.5 text-right">Сумма</th>
              {canEdit ? <th className="px-1 py-1.5" /> : null}
            </tr>
          </thead>
          <tbody>
            {canEdit ? catalogGap(0) : null}
            {blocks.map((block, index) => {
              const shared = {
                block,
                canEdit,
                selected: selectedKeys.has(block.key),
                onToggleSelected: (shiftKey: boolean) =>
                  onToggleSelected(block.key, shiftKey),
                onSelectRange,
                dragProps: rowDragProps(block.key),
                isDragging: dragKey === block.key,
                isDropTarget: dropKey === block.key && dragKey !== block.key,
                onDragStart: startDrag(block.key),
                onDragEnd: endDrag,
                onUpdate: (patch: Partial<EditableBlock>) =>
                  ops.onUpdate(block.key, patch),
                onRemove: () => ops.onRemove(block.key),
              };
              if (block.type === "SECTION" || block.type === "KIT_HEADER") {
                return (
                  <Fragment key={block.key}>
                    <QuoteGroupRow
                      {...shared}
                      sectionSubtotal={sectionSubtotal(block.title)}
                    />
                    {canEdit ? catalogGap(index + 1) : null}
                  </Fragment>
                );
              }
              const itemId = block.catalogItemId || null;
              return (
                <Fragment key={block.key}>
                  <QuoteItemRow
                    {...shared}
                    line={calcByKey.get(block.key)}
                    stock={itemId ? stockMap[itemId] : null}
                    needed={itemId ? neededByItem.get(itemId) || 0 : 0}
                    kitParts={kitsOpen && block.kitId ? kitParts[block.kitId] ?? null : null}
                    cashless={cashless}
                    keepScroll={keepTableScroll}
                    onReplace={(item) => ops.onReplaceFromCatalog(block.key, item)}
                    onReplaceDragActive={catalog.reset}
                  />
                  {canEdit ? catalogGap(index + 1) : null}
                </Fragment>
              );
            })}
            {blocks.length === 0 && (
              <tr>
                <td
                  colSpan={canEdit ? 11 : 9}
                  className="px-4 py-8 text-center text-[var(--muted)]"
                >
                  {canEdit
                    ? "Добавьте позицию из каталога слева, перетащите её в таблицу или создайте раздел вручную"
                    : "В этой зоне пока нет позиций"}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </TableColumns>
    </div>
  );
}
