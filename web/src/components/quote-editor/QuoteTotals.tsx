"use client";

import { formatMoney } from "@/lib/format";
import type { sheetTotals } from "./quote-data";

type Totals = ReturnType<typeof sheetTotals>;

/** Итого по открытому листу и по всей смете. */
export function QuoteTotalsBar({
  sheet,
  quote,
  showSheetName,
  cashless,
  lifecycleLabel,
}: {
  sheet: Totals;
  quote: { payable: number; itemCount: number; subtotal: number; discount: number; tax: number };
  showSheetName: boolean;
  cashless: boolean;
  lifecycleLabel: string | undefined;
}) {
  const digits = cashless ? 2 : 0;
  return (
    <section className="quote-dense flex flex-col gap-1 rounded-md border border-[var(--line)] bg-[var(--bg)]/95 px-2 py-1.5 sm:flex-row sm:items-end sm:justify-between md:gap-2 md:rounded-lg md:px-3 md:py-2">
      <div>
        <p className="ui-label">
          Итого по блоку
        </p>
        <p className="font-display text-sm tabular-nums md:text-2xl">
          {formatMoney(sheet.payable, digits)}
        </p>
        <p className="text-[10px] text-[var(--muted)] md:text-xs">
          {showSheetName ? `${sheet.name} · ` : ""}
          позиций: {sheet.itemCount} · без скидки{" "}
          {formatMoney(sheet.subtotal, digits)}
          {sheet.tax > 0 ? ` · налоги ${formatMoney(sheet.tax, digits)}` : ""}
        </p>
      </div>
      <div className="sm:text-right">
        <p className="ui-label">
          Итого к оплате
        </p>
        <p className="font-display text-sm tabular-nums md:text-2xl">
          {formatMoney(quote.payable, digits)}
        </p>
        <p className="text-[10px] text-[var(--muted)] md:text-xs">
          Позиций: {quote.itemCount} · без скидки{" "}
          {formatMoney(quote.subtotal, digits)} · скидка{" "}
          {formatMoney(quote.discount, digits)}
          {quote.tax > 0 ? ` · налоги ${formatMoney(quote.tax, digits)}` : ""}
          {" · "}
          {lifecycleLabel}
        </p>
      </div>
    </section>
  );
}

/** Примечание под сметой; пустое — берётся текст шаблона экспорта. */
export function QuoteDisclaimerField({
  value,
  editable,
  canReset,
  onChange,
  onReset,
}: {
  value: string;
  editable: boolean;
  canReset: boolean;
  onChange: (value: string) => void;
  onReset: () => void;
}) {
  return (
    <>
      <label className="block text-xs text-[var(--muted)]">
        Примечание под сметой
        <textarea
          className="field mt-1 min-h-20 text-xs leading-snug"
          value={value}
          disabled={!editable}
          onChange={(e) => onChange(e.target.value)}
        />
      </label>
      {canReset ? (
        <button
          type="button"
          className="self-start text-xs text-[var(--muted)] hover:text-[var(--ink)]"
          onClick={onReset}
        >
          Вернуть текст шаблона
        </button>
      ) : null}
    </>
  );
}
