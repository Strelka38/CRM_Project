"use client";

import { useMemo } from "react";
import { formatMoney } from "@/lib/format";
import { CATALOG_OWNERS, type CatalogOwnerValue } from "@/lib/catalog-owner";
import {
  actualByCompany,
  montagePayItems,
  overageByCompany,
  shiftPayItems,
  type FirmMoney,
} from "@/lib/calc-labor";
import type { AssignmentRow, CalculationTotals } from "./types";

function CompanyAmounts({
  money,
  danger,
}: {
  money: FirmMoney;
  danger?: boolean;
}) {
  return (
    <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-caption tabular-nums text-[var(--muted)]">
      {CATALOG_OWNERS.map((company) => {
        const amount = money.byCompany[company.value] ?? 0;
        return (
          <span
            key={company.value}
            className={danger && amount > 0 ? "text-[var(--danger)]" : undefined}
          >
            {company.short} {formatMoney(amount)}
          </span>
        );
      })}
      {money.untagged > 0 ? (
        <span className={danger ? "text-[var(--danger)]" : undefined}>
          без фирмы {formatMoney(money.untagged)}
        </span>
      ) : null}
    </p>
  );
}

function BudgetTrio({
  budgetLabel,
  actualLabel,
  budget,
  actual,
  overage,
}: {
  budgetLabel: string;
  actualLabel: string;
  budget: FirmMoney;
  actual: FirmMoney;
  overage: FirmMoney;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <div>
        <p className="ui-label">
          {budgetLabel}
        </p>
        <p className="font-medium tabular-nums">{formatMoney(budget.total)}</p>
        <CompanyAmounts money={budget} />
      </div>
      <div>
        <p className="ui-label">
          {actualLabel}
        </p>
        <p className="font-medium tabular-nums">{formatMoney(actual.total)}</p>
        <CompanyAmounts money={actual} />
      </div>
      <div>
        <p className="ui-label">
          Перерасход
        </p>
        <p
          className={`font-medium tabular-nums ${
            overage.total > 0 ? "text-[var(--danger)]" : ""
          }`}
        >
          {formatMoney(overage.total)}
        </p>
        <CompanyAmounts money={overage} danger />
      </div>
    </div>
  );
}

/** Бюджет монтажа и смен из сметы против факта по сотрудникам. */
export function StaffBudgetBar({
  calculation,
  assignments,
}: {
  calculation?: CalculationTotals;
  assignments: AssignmentRow[];
}) {
  const revenueByCompany = useMemo(() => {
    const out: Partial<Record<CatalogOwnerValue, number>> = {};
    for (const row of calculation?.breakdown ?? []) out[row.company] = row.revenue;
    return out;
  }, [calculation]);
  const montageActual = useMemo(
    () => actualByCompany(montagePayItems(assignments), revenueByCompany),
    [assignments, revenueByCompany],
  );
  const shiftActual = useMemo(
    () => actualByCompany(shiftPayItems(assignments), revenueByCompany),
    [assignments, revenueByCompany],
  );
  const montageBudget = calculation?.montageSplit?.budget;
  const shiftBudget = calculation?.shiftSplit?.budget;
  if (!montageBudget || !shiftBudget) return null;
  const montageOverage = overageByCompany(montageBudget, montageActual);
  const shiftOverage = overageByCompany(shiftBudget, shiftActual);
  const showMontage =
    montageBudget.total > 0 || montageActual.total > 0 || montageOverage.total > 0;
  const showShifts =
    shiftBudget.total > 0 || shiftActual.total > 0 || shiftOverage.total > 0;
  if (!showMontage && !showShifts) return null;

  return (
    <div className="space-y-4 border-b border-[var(--line)] px-4 py-3">
      {showMontage ? (
        <BudgetTrio
          budgetLabel="Бюджет монтажа (смета)"
          actualLabel="Факт (монтажники)"
          budget={montageBudget}
          actual={montageActual}
          overage={montageOverage}
        />
      ) : null}
      {showShifts ? (
        <BudgetTrio
          budgetLabel="Бюджет смен (смета)"
          actualLabel="Факт (смены)"
          budget={shiftBudget}
          actual={shiftActual}
          overage={shiftOverage}
        />
      ) : null}
    </div>
  );
}
