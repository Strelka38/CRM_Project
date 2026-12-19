"use client";

import { useEffect, useRef, useState } from "react";
import type {
  CalcEstimateBlock,
  CalcEstimateLine,
  CalcEstimateRow,
} from "@/components/CalcEstimateTable";
import { SideDrawer } from "@/components/ui/SideDrawer";
import { Button } from "@/components/ui";
import { IconChevronRight, IconX, ICON_SIZE } from "@/components/ui/icons";
import { CATALOG_OWNERS, type CatalogOwnerValue } from "@/lib/catalog-owner";
import { cn } from "@/lib/cn";
import { formatMoney } from "@/lib/format";
import { sectionSums } from "./section-sums";
import { LineCalcSheetFields, LineCalcSheetSummary } from "./LineCalcEditor";
import { lineAmountGap, lineAmountSum, lineIncome } from "./totals";

type Handlers = {
  onSetLineMode: (id: string, mode: "SHARE" | "AMOUNT") => void;
  onSetLineOwners: (id: string, owners: CatalogOwnerValue[]) => void;
  onSetLineAmount: (
    id: string,
    company: CatalogOwnerValue,
    value: number,
  ) => void;
  onSetLineAmountSub: (id: string, value: number) => void;
  onSetLineSub: (id: string, toSub: boolean) => void;
  onResetLine: (id: string) => void;
  discountScale?: number;
};

function splitCaption(line: CalcEstimateLine): string {
  if (line.mode === "SHARE") {
    const names = CATALOG_OWNERS.filter((owner) =>
      line.owners.includes(owner.value),
    ).map((owner) => owner.short);
    const base =
      names.length > 0 ? `Доли · ${names.join(" · ")}` : "Доли не заданы";
    return line.toSub ? `${base} · Суб.` : base;
  }
  const parts = CATALOG_OWNERS.map(
    (owner) => `${owner.short} ${formatMoney(line.amounts[owner.value] || 0)}`,
  );
  if (line.toSub) parts.push(`Суб. ${formatMoney(line.amountSub || 0)}`);
  return `Суммы · ${parts.join(" · ")}`;
}

function revealFocused(scroller: HTMLElement) {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || !scroller.contains(active)) return;
  const field = active.closest("input, textarea, select");
  if (!(field instanceof HTMLElement)) return;
  const fieldRect = field.getBoundingClientRect();
  const box = scroller.getBoundingClientRect();
  const pad = 12;
  if (fieldRect.bottom > box.bottom - pad) {
    scroller.scrollTop += fieldRect.bottom - box.bottom + pad;
  } else if (fieldRect.top < box.top + pad) {
    scroller.scrollTop -= box.top + pad - fieldRect.top;
  }
}

/**
 * Позиции калькуляции карточками. Видимость задаёт режим плотности
 * (`.calc-estimate-cards`), числа и правки — те же, что у таблицы.
 */
export function CalcEstimateCards({
  rows,
  blocks,
  lineById,
  onSetLineMode,
  onSetLineOwners,
  onSetLineAmount,
  onSetLineAmountSub,
  onSetLineSub,
  onResetLine,
  discountScale = 1,
}: {
  rows: CalcEstimateRow[];
  blocks: CalcEstimateBlock[];
  lineById: Map<string, CalcEstimateLine>;
} & Handlers) {
  const [openId, setOpenId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const openLine = openId ? lineById.get(openId) : undefined;
  const openBlock = openId
    ? blocks.find((block) => block.id === openId)
    : undefined;

  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller || !openLine) return;
    const observer = new ResizeObserver(() => revealFocused(scroller));
    observer.observe(scroller);
    return () => observer.disconnect();
  }, [openLine]);

  function onSheetFocus() {
    const scroller = scrollRef.current;
    if (!scroller) return;
    requestAnimationFrame(() => revealFocused(scroller));
  }

  const handlers = {
    onSetLineMode,
    onSetLineOwners,
    onSetLineAmount,
    onSetLineAmountSub,
    onSetLineSub,
    onResetLine,
    discountScale,
  };

  return (
    <div className="calc-estimate-cards quote-dense">
      {rows.map((row) => {
        if (row.kind === "zone") {
          return (
            <p
              key={`zone-${row.id}`}
              className={cn(
                "px-1.5 pt-2 text-xs font-medium",
                !row.active && "opacity-50",
              )}
            >
              {row.name}
              {row.active ? "" : " (выкл.)"}
            </p>
          );
        }

        const { block, index } = row;
        const line = lineById.get(block.id);
        if (block.type === "SECTION") {
          const sums = sectionSums(blocks, lineById, index, discountScale);
          return (
            <div
              key={block.id}
              className="flex items-start gap-2 rounded-sm border border-[var(--accent)]/25 bg-[var(--selected)] px-2 py-1.5"
            >
              <div className="min-w-0 flex-1">
                <p className="font-semibold leading-snug">
                  {block.title || block.name || "Раздел"}
                </p>
                {line ? (
                  <p className="mt-0.5 text-caption text-[var(--muted)]">
                    {splitCaption(line)}
                  </p>
                ) : null}
              </div>
              <div className="shrink-0 text-right tabular-nums">
                <p className="font-semibold">{formatMoney(sums.client)}</p>
                <p className="text-caption text-[var(--muted)]">
                  доход {formatMoney(sums.income)}
                </p>
              </div>
              {line ? (
                <button
                  type="button"
                  className="tap-target flex shrink-0 items-center justify-center text-[var(--muted)]"
                  aria-label={`Править ${block.title || block.name || "раздел"}`}
                  onClick={() => setOpenId(block.id)}
                >
                  <IconChevronRight size={ICON_SIZE.md} />
                </button>
              ) : null}
            </div>
          );
        }

        const title = block.name || block.title || "Позиция";
        const amountDiff = line
          ? lineAmountGap(
              line.lineTotal,
              lineAmountSum(line.amounts, line.toSub ? line.amountSub ?? 0 : 0),
            )
          : 0;
        const income = line ? lineIncome(line, discountScale) : null;
        const body = (
          <>
            <span className="min-w-0 flex-1">
              {block.isKit && block.type !== "KIT_HEADER" ? (
                <span className="mb-0.5 inline-block rounded bg-[var(--accent)]/10 px-1.5 py-0.5 text-caption font-medium text-[var(--accent)]">
                  Комплект
                </span>
              ) : null}
              <span className="block break-words font-medium leading-snug">
                {title}
              </span>
              {line ? (
                <span className="mt-0.5 block text-caption text-[var(--muted)]">
                  {splitCaption(line)}
                </span>
              ) : (
                <span className="mt-0.5 block text-caption text-[var(--muted)]">
                  Доли не заданы
                </span>
              )}
              {line && line.mode === "AMOUNT" && amountDiff !== 0 ? (
                <span className="mt-0.5 block text-caption text-warning">
                  {formatMoney(
                    lineAmountSum(line.amounts, line.toSub ? line.amountSub ?? 0 : 0),
                  )} из {formatMoney(line.lineTotal)}
                </span>
              ) : null}
            </span>
            <span className="shrink-0 text-right tabular-nums">
              <span className="block font-semibold">
                {formatMoney(line?.lineTotal ?? block.lineTotal)}
              </span>
              <span className="block text-caption text-[var(--muted)]">
                {income == null ? "доход —" : `доход ${formatMoney(income)}`}
              </span>
            </span>
          </>
        );

        return (
          <div
            key={block.id}
            className={cn(
              "rounded-sm border border-[var(--line)] bg-[var(--panel)]",
              !block.zoneActive && "opacity-50",
              block.isKit && "bg-[var(--selected)]/40",
              block.type === "KIT_HEADER" && "ml-2 bg-[var(--selected)]/35",
            )}
          >
            {line ? (
              <button
                type="button"
                onClick={() => setOpenId(block.id)}
                className="flex w-full min-w-0 items-start gap-2 px-2 py-2 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
              >
                {body}
                <IconChevronRight
                  size={ICON_SIZE.md}
                  className="mt-0.5 shrink-0 text-[var(--muted)]"
                  aria-hidden
                />
              </button>
            ) : (
              <div className="flex min-w-0 items-start gap-2 px-2 py-2">{body}</div>
            )}
          </div>
        );
      })}

      <SideDrawer
        open={Boolean(openLine && openBlock)}
        onClose={() => setOpenId(null)}
        labelledBy="calc-line-title"
      >
        {openLine && openBlock ? (
          <div className="calc-line-sheet quote-dense flex min-h-0 flex-1 flex-col">
            <div className="flex items-start gap-2 border-b border-[var(--line)] px-4 py-3">
              <div className="min-w-0 flex-1">
                <h2
                  id="calc-line-title"
                  className="break-words text-title font-medium leading-snug"
                >
                  {openBlock.name || openBlock.title || "Позиция"}
                </h2>
                <p className="mt-1 text-caption text-[var(--muted)]">
                  {openBlock.qty ?? "—"} ×{" "}
                  {openBlock.unitPrice != null
                    ? formatMoney(openBlock.unitPrice)
                    : "—"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpenId(null)}
                aria-label="Закрыть"
                className="tap-target -mr-1 flex items-center justify-center rounded-md px-2 text-[var(--muted)] hover:bg-[var(--header-hover)] hover:text-[var(--ink)]"
              >
                <IconX size={ICON_SIZE.lg} />
              </button>
            </div>
            <div
              ref={scrollRef}
              data-calc-sheet-scroll
              onFocusCapture={onSheetFocus}
              className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3"
            >
              <LineCalcSheetFields
                line={openLine}
                disabled={!openBlock.zoneActive}
                {...handlers}
              />
            </div>
            <div className="space-y-3 border-t border-[var(--line)] px-4 py-3">
              <LineCalcSheetSummary line={openLine} discountScale={discountScale} />
              <Button type="button" className="w-full" onClick={() => setOpenId(null)}>
                Готово
              </Button>
            </div>
          </div>
        ) : null}
      </SideDrawer>
    </div>
  );
}
