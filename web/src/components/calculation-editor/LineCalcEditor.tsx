"use client";

import { OwnerTagsPicker } from "@/components/OwnerTagsPicker";
import type { CalcEstimateLine } from "@/components/CalcEstimateTable";
import { DraftNumberInput } from "@/components/ui";
import {
  CATALOG_OWNERS,
  type CatalogOwnerValue,
} from "@/lib/catalog-owner";
import { cn } from "@/lib/cn";
import { formatMoney } from "@/lib/format";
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
  disabled?: boolean;
  discountScale?: number;
};

function lineFacts(line: CalcEstimateLine, discountScale = 1) {
  const amountSum = lineAmountSum(
    line.amounts,
    line.toSub ? line.amountSub ?? 0 : 0,
  );
  const amountDiff = lineAmountGap(line.lineTotal, amountSum);
  return { amountSum, amountDiff, income: lineIncome(line, discountScale) };
}

function modeButtonClass(active: boolean, sheet: boolean) {
  return cn(
    "rounded",
    sheet ? "tap-target px-3 text-sm" : "px-1.5 py-0.5",
    active
      ? "bg-[var(--solid)] text-[var(--on-solid)]"
      : "text-[var(--muted)] hover:text-[var(--ink)]",
  );
}

function LineSplitControls({
  line,
  sheet,
  disabled,
  onSetLineMode,
  onSetLineOwners,
  onSetLineAmount,
  onSetLineAmountSub,
  onSetLineSub,
  onResetLine,
  discountScale = 1,
}: {
  line: CalcEstimateLine;
  sheet: boolean;
} & Handlers) {
  const { amountSum, amountDiff } = lineFacts(line, discountScale);
  const showReset = line.ownersCustom || line.mode === "AMOUNT";

  return (
    <div
      className={cn(
        "flex min-w-0 gap-1",
        sheet ? "flex-col items-stretch gap-3" : "flex-nowrap items-center",
        disabled && "pointer-events-none opacity-60",
      )}
    >
      <div
        className={cn(
          "inline-flex shrink-0 rounded border border-[var(--line)] p-px leading-none",
          sheet ? "text-sm" : "text-caption",
        )}
      >
        <button
          type="button"
          disabled={disabled}
          className={modeButtonClass(line.mode === "SHARE", sheet)}
          onClick={() => onSetLineMode(line.id, "SHARE")}
        >
          Доли
        </button>
        <button
          type="button"
          disabled={disabled}
          className={modeButtonClass(line.mode === "AMOUNT", sheet)}
          onClick={() => onSetLineMode(line.id, "AMOUNT")}
        >
          Суммы
        </button>
      </div>
      {line.mode === "SHARE" ? (
        <OwnerTagsPicker
          label=""
          compact={!sheet}
          disabled={disabled}
          value={line.owners}
          onChange={(owners) => onSetLineOwners(line.id, owners)}
        />
      ) : (
        <div
          className={
            sheet
              ? "grid gap-2"
              : cn(
                  "grid min-w-0 flex-1 gap-1",
                  line.toSub ? "grid-cols-4" : "grid-cols-3",
                )
          }
        >
          {CATALOG_OWNERS.map((c) => (
            <label
              key={c.value}
              className={sheet ? "block text-sm" : "block min-w-0 text-caption"}
            >
              <span className="text-[var(--muted)]">{c.short}</span>
              <DraftNumberInput
                aria-label={c.short}
                min={0}
                disabled={disabled}
                className={
                  sheet
                    ? "mt-1 w-full"
                    : "mt-0.5 w-full min-w-0 py-0.5 text-xs"
                }
                value={line.amounts[c.value] ?? 0}
                onChange={(next) =>
                  onSetLineAmount(line.id, c.value, next ?? 0)
                }
              />
            </label>
          ))}
          {line.toSub ? (
            <label
              className={sheet ? "block text-sm" : "block min-w-0 text-caption"}
            >
              <span className="text-[var(--muted)]">Суб.</span>
              <DraftNumberInput
                aria-label="Суб."
                min={0}
                disabled={disabled}
                className={
                  sheet
                    ? "mt-1 w-full"
                    : "mt-0.5 w-full min-w-0 py-0.5 text-xs"
                }
                value={line.amountSub ?? 0}
                onChange={(next) => onSetLineAmountSub(line.id, next ?? 0)}
              />
            </label>
          ) : null}
          <p
            className={cn(
              "text-caption leading-none",
              sheet ? "text-sm" : line.toSub ? "col-span-4" : "col-span-3",
              amountDiff === 0 ? "text-[var(--muted)]" : "text-warning",
            )}
          >
            {formatMoney(amountSum)} из {formatMoney(line.lineTotal)}
          </p>
        </div>
      )}
      <button
        type="button"
        disabled={disabled}
        aria-pressed={Boolean(line.toSub)}
        title="Субподряд: доля позиции считается вместе с фирмами"
        className={cn(
          "shrink-0 rounded border font-medium uppercase tracking-wide",
          sheet ? "tap-target px-1.5 text-sm" : "px-1 py-0.5 text-caption",
          line.toSub
            ? "border-[var(--solid)] bg-[var(--solid)] text-[var(--on-solid)]"
            : "border-[var(--line)] bg-[var(--panel)] text-[var(--ink)] hover:bg-[var(--header-hover)]",
        )}
        onClick={() => onSetLineSub(line.id, !line.toSub)}
      >
        Суб.
      </button>
      {showReset ? (
        <button
          type="button"
          disabled={disabled}
          className={cn(
            "shrink-0 text-[var(--muted)] hover:underline",
            sheet ? "tap-target self-start px-1 text-sm" : "text-caption",
          )}
          onClick={() => onResetLine(line.id)}
        >
          Сброс
        </button>
      ) : null}
    </div>
  );
}

/** Ячейки таблицы: владельцы и доход. */
export function LineCalcCells({
  line,
  discountScale = 1,
  ...handlers
}: { line: CalcEstimateLine } & Handlers) {
  return (
    <>
      <td data-col="owners" className="calc-split px-1.5 py-1">
        <LineSplitControls
          line={line}
          sheet={false}
          discountScale={discountScale}
          {...handlers}
        />
      </td>
      <td
        data-col="income"
        className="px-1.5 py-1 text-right tabular-nums whitespace-nowrap"
      >
        {formatMoney(lineIncome(line, discountScale))}
      </td>
    </>
  );
}

/** Доли и суммы — прокручиваемая часть шита, те же контролы, что в ячейке. */
export function LineCalcSheetFields({
  line,
  discountScale = 1,
  ...handlers
}: { line: CalcEstimateLine } & Handlers) {
  return (
    <LineSplitControls
      line={line}
      sheet
      discountScale={discountScale}
      {...handlers}
    />
  );
}

/** Сумма позиции и доход закреплены над клавиатурой. */
export function LineCalcSheetSummary({
  line,
  discountScale = 1,
}: {
  line: CalcEstimateLine;
  discountScale?: number;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-sm text-[var(--muted)]">Сумма</span>
        <span className="font-medium tabular-nums">{formatMoney(line.lineTotal)}</span>
      </div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-sm text-[var(--muted)]">Доход</span>
        <span className="font-medium tabular-nums">
          {formatMoney(lineIncome(line, discountScale))}
        </span>
      </div>
    </div>
  );
}
