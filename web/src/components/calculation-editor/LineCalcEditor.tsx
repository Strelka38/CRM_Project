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
import { lineAmountGap, lineAmountSum, lineCost } from "./totals";

type Handlers = {
  onSetLineMode: (id: string, mode: "SHARE" | "AMOUNT") => void;
  onSetLineOwners: (id: string, owners: CatalogOwnerValue[]) => void;
  onSetLineAmount: (
    id: string,
    company: CatalogOwnerValue,
    value: number,
  ) => void;
  onSetLineCost: (id: string, value: number | null) => void;
  onSetLineSub: (id: string, toSub: boolean) => void;
  onResetLine: (id: string) => void;
};

function lineFacts(line: CalcEstimateLine) {
  const amountSum = lineAmountSum(line.amounts);
  const amountDiff = lineAmountGap(line.lineTotal, amountSum);
  const cost = lineCost(line);
  const passthrough =
    line.costSource === "passthrough" && line.costOverride == null;
  return { amountSum, amountDiff, cost, passthrough };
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
  onSetLineMode,
  onSetLineOwners,
  onSetLineAmount,
  onSetLineSub,
  onResetLine,
}: {
  line: CalcEstimateLine;
  sheet: boolean;
} & Pick<
  Handlers,
  | "onSetLineMode"
  | "onSetLineOwners"
  | "onSetLineAmount"
  | "onSetLineSub"
  | "onResetLine"
>) {
  const { amountSum, amountDiff } = lineFacts(line);
  const showReset = line.ownersCustom || line.mode === "AMOUNT";

  return (
    <div
      className={cn(
        "flex min-w-0 gap-1",
        sheet ? "flex-col items-stretch gap-3" : "flex-nowrap items-center",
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
          className={modeButtonClass(line.mode === "SHARE", sheet)}
          onClick={() => onSetLineMode(line.id, "SHARE")}
        >
          Доли
        </button>
        <button
          type="button"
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
          value={line.owners}
          onChange={(owners) => onSetLineOwners(line.id, owners)}
        />
      ) : (
        <div
          className={
            sheet ? "grid gap-2" : "grid min-w-0 flex-1 grid-cols-3 gap-1"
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
          <p
            className={cn(
              "text-caption leading-none",
              sheet ? "text-sm" : "col-span-3",
              amountDiff === 0 ? "text-[var(--muted)]" : "text-warning",
            )}
          >
            {formatMoney(amountSum)} из {formatMoney(line.lineTotal)}
          </p>
        </div>
      )}
      <button
        type="button"
        aria-pressed={Boolean(line.toSub)}
        title="Субподряд: расход позиции на вкладке «Расходы»"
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

function LineCostControl({
  line,
  sheet,
  onSetLineCost,
}: {
  line: CalcEstimateLine;
  sheet: boolean;
  onSetLineCost: Handlers["onSetLineCost"];
}) {
  const { cost, passthrough } = lineFacts(line);
  const locked = Boolean(
    line.toSub &&
      (line.subAllocations ?? []).some((row) => String(row.subcontractorId || "").trim()),
  );
  return (
    <>
      <DraftNumberInput
        aria-label="Закуп"
        min={0}
        disabled={locked}
        title={
          locked
            ? "Закуп = сумма расхода на вкладке «Расходы»"
            : passthrough
              ? "Без закупа вся сумма в расход"
              : undefined
        }
        className={
          sheet ? "mt-1 w-full text-right" : "w-full min-w-0 py-0.5 text-right"
        }
        value={cost}
        onChange={(next) => onSetLineCost(line.id, next ?? 0)}
      />
      {passthrough ? (
        <div
          className={cn(
            "truncate text-caption leading-none text-[var(--muted)]",
            sheet ? "mt-1" : "mt-0.5",
          )}
        >
          весь в расход
        </div>
      ) : null}
    </>
  );
}

/** Ячейки таблицы: владельцы, сумма клиенту, закуп. */
export function LineCalcCells({
  line,
  ...handlers
}: { line: CalcEstimateLine } & Handlers) {
  return (
    <>
      <td data-col="owners" className="calc-split px-1.5 py-1">
        <LineSplitControls line={line} sheet={false} {...handlers} />
      </td>
      <td
        data-col="client"
        className="px-1.5 py-1 text-right tabular-nums whitespace-nowrap"
      >
        {formatMoney(line.lineTotal)}
      </td>
      <td data-col="cost" className="px-1.5 py-1 text-right">
        <LineCostControl
          line={line}
          sheet={false}
          onSetLineCost={handlers.onSetLineCost}
        />
      </td>
    </>
  );
}

/** Доли и суммы — прокручиваемая часть шита, те же контролы, что в ячейке. */
export function LineCalcSheetFields({
  line,
  ...handlers
}: { line: CalcEstimateLine } & Handlers) {
  return <LineSplitControls line={line} sheet {...handlers} />;
}

/**
 * Клиенту и закуп закреплены над клавиатурой: на 320px они не помещаются
 * под тремя полями сумм и уезжают под кнопку «Готово».
 */
export function LineCalcSheetSummary({
  line,
  onSetLineCost,
}: {
  line: CalcEstimateLine;
  onSetLineCost: Handlers["onSetLineCost"];
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-sm text-[var(--muted)]">Клиенту</span>
        <span className="font-medium tabular-nums">{formatMoney(line.lineTotal)}</span>
      </div>
      <label className="block text-sm">
        <span className="text-[var(--muted)]">Закуп</span>
        <LineCostControl line={line} sheet onSetLineCost={onSetLineCost} />
      </label>
    </div>
  );
}
