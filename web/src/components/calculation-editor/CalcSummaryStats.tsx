import { formatMoney } from "@/lib/format";
import { formatRentability, rentabilityClass } from "@/lib/rentability";
import { Card } from "@/components/ui";
import type { DisplayTotals } from "./totals";

function Stat({
  label,
  value,
  accent,
  danger,
  valueClassName,
  title,
}: {
  label: string;
  value: string;
  accent?: boolean;
  danger?: boolean;
  valueClassName?: string;
  title?: string;
}) {
  return (
    <Card className="p-4">
      <p className="ui-label">
        {label}
      </p>
      <p
        title={title}
        className={`mt-1 text-xl font-medium tracking-tight ${
          valueClassName ??
          (danger
            ? "text-[var(--danger)]"
            : accent
              ? "text-[var(--accent-deep)]"
              : "")
        }`}
      >
        {value}
      </p>
    </Card>
  );
}

export function CalcSummaryStats({
  payable,
  totals,
}: {
  payable: number;
  totals: DisplayTotals;
}) {
  return (
    <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-10">
      <Stat label="Сумма КП" value={formatMoney(payable)} />
      <Stat label="Доход" value={formatMoney(totals.margin)} />
      <Stat label="Субподряд" value={formatMoney(totals.cogs)} />
      <Stat label="Доход Суб." value={formatMoney(totals.subIncome)} />
      <Stat
        label="Разница Суб."
        value={formatMoney(totals.subRemainder)}
        accent={totals.subRemainder >= 0}
        danger={totals.subRemainder < 0}
      />
      <Stat
        label="Доп. расходы"
        value={formatMoney(totals.extraOnly + totals.freelance)}
      />
      <Stat label="ЗП штат" value={formatMoney(totals.laborTotal)} />
      <Stat label="Монтажные" value={formatMoney(totals.montageTotal)} />
      <Stat label="Агентские" value={formatMoney(totals.agencyTotal)} />
      <Stat
        label="Нетто"
        value={formatMoney(totals.netTotal)}
        accent={totals.netTotal >= 0}
        danger={totals.netTotal < 0}
      />
      <Stat
        label="Рентабельность"
        value={formatRentability(totals.rentability)}
        valueClassName={rentabilityClass(totals.rentability)}
        title="Доход ÷ субподряд, доп. расходы, ЗП, монтажные и агентские"
      />
    </div>
  );
}
