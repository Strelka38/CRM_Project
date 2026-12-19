import { formatMoney } from "@/lib/format";
import { CATALOG_OWNERS, type CatalogOwnerValue } from "@/lib/catalog-owner";
import {
  formatRentability,
  rentabilityClass,
  rentabilityRatio,
} from "@/lib/rentability";
import { DirectoryIconButton, IconEdit, IconSave } from "@/components/DirectoryToolbar";
import { Card, DraftNumberInput } from "@/components/ui";
import { IconReset } from "./icons";
import { companyExpenses } from "./totals";
import type { CompanyBreakdownRow, ShareRow } from "./types";

function CompanyRentability({
  breakdown,
}: {
  breakdown: CompanyBreakdownRow | undefined;
}) {
  const ratio = rentabilityRatio(
    breakdown?.revenue ?? 0,
    companyExpenses(breakdown),
  );
  return (
    <span
      className={`text-sm font-medium tabular-nums ${rentabilityClass(ratio)}`}
      title="Выручка ÷ закуп, расходы, фриланс, ЗП, монтажные и агентские"
    >
      {formatRentability(ratio)}
    </span>
  );
}

function CompanyExpenseDetails({
  breakdown,
}: {
  breakdown: CompanyBreakdownRow | undefined;
}) {
  return (
    <div className="mt-3 space-y-1 text-sm">
      <p>
        Закуп:{" "}
        <span className="tabular-nums">
          {formatMoney(breakdown?.cogs ?? 0)}
        </span>
      </p>
      <p>
        Расходы:{" "}
        <span className="tabular-nums">
          {formatMoney(
            Math.max(
              0,
              (breakdown?.expenses ?? 0) - (breakdown?.freelanceCost ?? 0),
            ),
          )}
        </span>
      </p>
      <p>
        Расходы на фрилансеров:{" "}
        <span className="tabular-nums">
          {formatMoney(breakdown?.freelanceCost ?? 0)}
        </span>
      </p>
      <p>
        ЗП:{" "}
        <span className="tabular-nums">
          {formatMoney(breakdown?.laborCost ?? 0)}
        </span>
      </p>
      <p>
        Монтажные:{" "}
        <span className="tabular-nums">
          {formatMoney(breakdown?.montageCost ?? 0)}
        </span>
      </p>
      <p>
        Агентские 5%:{" "}
        <span className="tabular-nums">
          {formatMoney(breakdown?.agency ?? 0)}
        </span>
        {breakdown?.agencyCost ? (
          <span className="ml-1 text-caption text-[var(--muted)]">
            (−{formatMoney(breakdown.agencyCost)} с фирмы)
          </span>
        ) : breakdown?.agencyToManagerOnly ? (
          <span className="ml-1 text-caption text-[var(--muted)]">
            (только ЗП менеджера)
          </span>
        ) : null}
      </p>
    </div>
  );
}

function CompanyCard({
  company,
  share,
  breakdown,
  sharesCustom,
  variant,
  onShareChange,
}: {
  company: (typeof CATALOG_OWNERS)[number];
  share: ShareRow | undefined;
  breakdown: CompanyBreakdownRow | undefined;
  sharesCustom: boolean;
  variant: "income" | "expenses";
  onShareChange: (company: CatalogOwnerValue, percent: number) => void;
}) {
  const c = company;
  if (variant === "expenses") {
    return (
      <div className="rounded-lg border border-[var(--line)] bg-[var(--panel-muted)] p-3">
        <p className="font-medium">
          {c.short}{" "}
          <span className="text-xs font-normal text-[var(--muted)]">
            {c.label}
          </span>
        </p>
        <CompanyExpenseDetails breakdown={breakdown} />
      </div>
    );
  }
  return (
    <div className="rounded-lg border border-[var(--line)] bg-[var(--panel-muted)] p-3">
      <div className="flex items-baseline justify-between gap-2">
        <p className="font-medium">
          {c.short}{" "}
          <span className="text-xs font-normal text-[var(--muted)]">
            {c.label}
          </span>
        </p>
        <p className="flex items-baseline gap-2">
          <CompanyRentability breakdown={breakdown} />
          {!sharesCustom && (
            <span className="text-sm tabular-nums text-[var(--accent-deep)]">
              {breakdown?.autoPercent ?? 0}%
            </span>
          )}
        </p>
      </div>
      {sharesCustom ? (
        <label className="mt-2 block text-sm">
          <span className="text-xs text-[var(--muted)]">Доля %</span>
          <DraftNumberInput
            aria-label={`Доля ${c.short}`}
            min={0}
            max={100}
            className="mt-1"
            value={share?.percent ?? 0}
            onChange={(next) => onShareChange(c.value, next ?? 0)}
          />
        </label>
      ) : (
        <p className="mt-2 text-xs text-[var(--muted)]">
          из строк сметы
        </p>
      )}
      <div className="mt-3 space-y-1 text-sm">
        <p>
          Выручка (маржа):{" "}
          <span className="tabular-nums">
            {formatMoney(breakdown?.revenue ?? 0)}
          </span>
        </p>
        <p className="font-medium">
          Нетто:{" "}
          <span className="tabular-nums text-[var(--accent-deep)]">
            {formatMoney(breakdown?.net ?? 0)}
          </span>
        </p>
      </div>
    </div>
  );
}

/** Сводка по фирмам: на доходах доли, выручка, нетто и рентабельность; на расходах — расходные детали. */
export function CalcCompanyShares({
  shares,
  sharesCustom,
  shareSum,
  breakdown,
  saving,
  variant = "income",
  onEnableCustom,
  onResetAuto,
  onSave,
  onShareChange,
}: {
  shares: ShareRow[];
  sharesCustom: boolean;
  shareSum: number;
  breakdown: CompanyBreakdownRow[];
  saving: boolean;
  variant?: "income" | "expenses";
  onEnableCustom: () => void;
  onResetAuto: () => void;
  onSave: () => void;
  onShareChange: (company: CatalogOwnerValue, percent: number) => void;
}) {
  const expenses = variant === "expenses";
  return (
    <section className="mb-6 space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-medium">
            {expenses ? "Расходы фирм" : "Доли компаний (сводка)"}
          </h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            {expenses
              ? "Закуп, доп. расходы, фриланс, ЗП, монтажные и агентские по фирмам."
              : "Доли считаются из строк сметы. Можно задать общие доли вручную — они перераспределят только долевые строки; натуральные суммы не трогаются."}
          </p>
        </div>
        {expenses ? null : (
          <div className="flex items-center gap-1">
            {!sharesCustom ? (
              <DirectoryIconButton
                title="Редактировать доли"
                onClick={onEnableCustom}
                className="text-[var(--ink)]"
              >
                <IconEdit />
              </DirectoryIconButton>
            ) : (
              <>
                <DirectoryIconButton
                  title="Сбросить на авто"
                  onClick={onResetAuto}
                >
                  <IconReset />
                </DirectoryIconButton>
                <DirectoryIconButton
                  title="Сохранить доли"
                  disabled={saving || shareSum <= 0}
                  onClick={onSave}
                  className="text-[var(--ink)]"
                >
                  <IconSave />
                </DirectoryIconButton>
              </>
            )}
          </div>
        )}
      </div>

      <Card className="p-4">
        <div className="grid gap-3 sm:grid-cols-3">
          {CATALOG_OWNERS.map((c) => (
            <CompanyCard
              key={c.value}
              company={c}
              share={shares.find((s) => s.company === c.value)}
              breakdown={breakdown.find((b) => b.company === c.value)}
              sharesCustom={sharesCustom}
              variant={variant}
              onShareChange={onShareChange}
            />
          ))}
        </div>
        {!expenses && sharesCustom && (
          <p
            className={`mt-3 text-xs ${
              Math.abs(shareSum - 100) < 0.05
                ? "text-[var(--muted)]"
                : "text-warning"
            }`}
          >
            Сумма долей: {shareSum.toFixed(2)}%
            {Math.abs(shareSum - 100) >= 0.05
              ? " (будет нормализована при расчёте)"
              : ""}
          </p>
        )}
      </Card>
    </section>
  );
}
