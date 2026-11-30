"use client";

import type { DragEvent, HTMLAttributes } from "react";
import type { PickedCatalogItem } from "@/components/CatalogPicker";
import { CatalogReplaceDropTarget } from "@/components/CatalogReplaceDropTarget";
import { DAY_MODE_OPTIONS } from "@/components/QuoteEstimateCards";
import { StockMarks, type StockInfo } from "@/components/StockMarks";
import { PriceInput } from "@/components/ui/PriceInput";
import { RowCheckbox } from "@/components/ui";
import { cn } from "@/lib/cn";
import { formatMoney, formatNumber } from "@/lib/format";
import { isGroupHeader } from "@/lib/quote-block-groups";
import { DragHandle, RowActions } from "./row-controls";
import type { CalcLine, EditableBlock, KitPart } from "./types";

export type RowDragProps = Pick<
  HTMLAttributes<HTMLTableRowElement>,
  "onDragOver" | "onDragLeave" | "onDrop"
>;

type RowBaseProps = {
  block: EditableBlock;
  canEdit: boolean;
  selected: boolean;
  onToggleSelected: (shiftKey: boolean) => void;
  onSelectRange: (fromId: string, toId: string) => void;
  dragProps: RowDragProps;
  isDragging: boolean;
  isDropTarget: boolean;
  onDragStart: (e: DragEvent) => void;
  onDragEnd: () => void;
  onUpdate: (patch: Partial<EditableBlock>) => void;
  onRemove: () => void;
};

function resizeItemNameField(element: HTMLTextAreaElement | null) {
  if (!element) return;
  const maxHeight = 104;
  element.style.height = "auto";
  element.style.height = `${Math.min(element.scrollHeight, maxHeight)}px`;
  element.style.overflowY =
    element.scrollHeight > maxHeight ? "auto" : "hidden";
}

/** Строка раздела или шапки комплекта. */
export function QuoteGroupRow({
  block,
  canEdit,
  selected,
  onToggleSelected,
  onSelectRange,
  dragProps,
  isDragging,
  isDropTarget,
  onDragStart,
  onDragEnd,
  onUpdate,
  onRemove,
  sectionSubtotal,
}: RowBaseProps & { sectionSubtotal: number }) {
  return (
    <tr
      data-quote-row
      data-select-key={block.key}
      {...dragProps}
      className={cn(
        block.type === "SECTION"
          ? "bg-[var(--selected)]"
          : "bg-[var(--selected)]/35",
        isDragging && "opacity-50",
        isDropTarget && "ring-2 ring-inset ring-[var(--accent)]",
      )}
    >
      <td className="px-1.5 py-1" colSpan={canEdit ? 9 : 8}>
        <div
          className={cn(
            "flex items-center gap-2",
            block.type === "KIT_HEADER" && "pl-5",
          )}
        >
          {canEdit ? (
            <RowCheckbox
              checked={selected}
              label="Выделить строку"
              selectId={block.key}
              className="shrink-0"
              onToggle={onToggleSelected}
              onRange={onSelectRange}
            />
          ) : null}
          {canEdit ? (
            <DragHandle
              label={
                isGroupHeader(block.type)
                  ? "Перетащить раздел со всеми позициями"
                  : "Перетащить"
              }
              onDragStart={onDragStart}
              onDragEnd={onDragEnd}
            />
          ) : null}
          <input
            className={cn(
              "field",
              block.type === "SECTION" ? "text-sm font-bold" : "text-xs font-semibold",
            )}
            value={block.title || ""}
            onChange={(e) => onUpdate({ title: e.target.value })}
          />
        </div>
      </td>
      <td data-col="sum" className="px-1.5 py-1 text-right font-semibold tabular-nums">
        {block.type === "SECTION" ? formatMoney(sectionSubtotal) : ""}
      </td>
      {canEdit ? (
        <td className="px-1 py-1">
          <RowActions onRemove={onRemove} />
        </td>
      ) : null}
    </tr>
  );
}

/** Строка позиции: количество, замена, цена, режим дня, склад, сумма. */
export function QuoteItemRow({
  block,
  canEdit,
  selected,
  onToggleSelected,
  onSelectRange,
  dragProps,
  isDragging,
  isDropTarget,
  onDragStart,
  onDragEnd,
  onUpdate,
  onRemove,
  line,
  stock,
  needed,
  kitParts,
  cashless,
  keepScroll,
  onReplace,
  onReplaceDragActive,
}: RowBaseProps & {
  line: CalcLine | undefined;
  stock: StockInfo | null;
  needed: number;
  kitParts: KitPart[] | null;
  cashless: boolean;
  keepScroll: (run: () => void) => void;
  onReplace: (item: PickedCatalogItem) => void;
  onReplaceDragActive: () => void;
}) {
  const isKit = Boolean(block.kitId && !block.catalogItemId);
  const shortfall =
    !isKit && stock && !stock.unlimited && needed > stock.available
      ? needed - stock.available
      : 0;
  return (
    <tr
      data-quote-row
      data-select-key={block.key}
      {...dragProps}
      className={cn(
        isKit
          ? "border-t border-[var(--line)] bg-[var(--selected)]/40"
          : "border-t border-[var(--line)]",
        shortfall > 0 && "bg-warning/10",
        isDragging && "opacity-50",
        isDropTarget && "ring-2 ring-inset ring-[var(--accent)]",
      )}
    >
      <td data-col="name" className="py-1 pl-3 pr-1.5">
        <div className="flex items-start gap-2">
          {canEdit ? (
            <RowCheckbox
              checked={selected}
              label="Выделить строку"
              selectId={block.key}
              className="mt-1 shrink-0"
              onToggle={onToggleSelected}
              onRange={onSelectRange}
            />
          ) : null}
          {canEdit ? (
            <DragHandle
              label="Перетащить позицию"
              onDragStart={onDragStart}
              onDragEnd={onDragEnd}
            />
          ) : null}
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            {isKit && (
              <span className="w-fit rounded bg-[var(--accent)]/10 px-1.5 py-0.5 text-caption font-medium text-[var(--accent)]">
                Комплект
              </span>
            )}
            <textarea
              ref={resizeItemNameField}
              rows={1}
              className="field min-h-7 max-h-[5rem] resize-none overflow-hidden leading-4"
              value={block.name || ""}
              onChange={(e) => {
                resizeItemNameField(e.currentTarget);
                onUpdate({ name: e.target.value });
              }}
            />
            {shortfall > 0 && (
              <span className="text-xs font-medium text-[var(--danger)]">
                не хватает {shortfall}
              </span>
            )}
            {isKit && block.kitId && kitParts?.length ? (
              <ul className="mt-0.5 space-y-0.5 pl-1 text-caption text-[var(--muted)]">
                {kitParts.map((part, partIndex) => (
                  <li key={`${block.kitId}-${partIndex}`}>
                    {part.qty ? `${part.qty} × ` : ""}
                    {part.name}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </div>
      </td>
      <td data-col="qty" className="px-1.5 py-1">
        <input
          type="number"
          min={0}
          className="field"
          value={block.qty ? block.qty : ""}
          placeholder="—"
          onChange={(e) => {
            const raw = e.target.value;
            keepScroll(() =>
              onUpdate({
                qty: raw === "" ? 0 : Math.max(0, Number(raw) || 0),
              }),
            );
          }}
        />
      </td>
      {canEdit ? (
        <td data-col="swap" className="px-1 py-1">
          <CatalogReplaceDropTarget
            disabled={block.type !== "ITEM"}
            onDragActiveChange={(active) => {
              if (!active) return;
              onReplaceDragActive();
            }}
            onReplace={onReplace}
          />
        </td>
      ) : null}
      <td data-col="price" className="px-1.5 py-1">
        <PriceInput
          className="w-full min-w-0"
          value={Number(block.unitPrice) || 0}
          disabled={!canEdit}
          navGroup="quote-unit-price"
          onChange={(unitPrice) => onUpdate({ unitPrice })}
        />
      </td>
      <td data-col="day" className="px-1.5 py-1">
        <select
          className="field"
          value={String(block.dayMode || "HALF_EXTRA")}
          onChange={(e) =>
            onUpdate({
              dayMode: e.target.value,
              dayCoefOverride: null,
            })
          }
        >
          {DAY_MODE_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </td>
      <td data-col="coef" className="px-1.5 py-1">
        <input
          type="number"
          step={0.1}
          min={0}
          className="field"
          value={
            block.dayCoefOverride != null
              ? block.dayCoefOverride
              : (line?.dayCoef ?? 1)
          }
          onChange={(e) => {
            const raw = e.target.value;
            keepScroll(() =>
              onUpdate({
                dayCoefOverride: raw === "" ? null : Number(raw),
              }),
            );
          }}
        />
      </td>
      <StockMarks needed={needed} info={isKit ? null : stock} />
      <td data-col="sum" className="px-1.5 py-1 text-right align-middle font-semibold tabular-nums">
        {formatMoney(line?.lineTotal ?? 0, cashless ? 2 : 0)}
        <p className="text-caption font-normal text-[var(--muted)]">
          коэф {formatNumber(line?.dayCoef ?? 0)}
        </p>
      </td>
      {canEdit ? (
        <td className="px-1 py-1 align-middle">
          <RowActions onRemove={onRemove} />
        </td>
      ) : null}
    </tr>
  );
}
