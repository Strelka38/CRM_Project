"use client";

import { formatMoney } from "@/lib/format";
import { normalizeOwners } from "@/lib/catalog-owner";
import { staffAssignmentTotal } from "@/lib/calc-labor";
import { stripMontageRequestSentence } from "@/lib/staff-note";
import { DirectoryCsvMenu, IconSave } from "@/components/DirectoryToolbar";
import { Button, Card, TableColumns } from "@/components/ui";
import { OwnerChips } from "./OwnerChips";
import { StaffBudgetBar } from "./StaffBudgetBar";
import { STAFF_ANCHOR } from "./tab";
import { fitCol } from "./table-classes";
import { rentalTotal, type LocalStaffTotals } from "./totals";
import type { AssignmentRow, CalculationTotals } from "./types";

type RowHandlers = {
  hideStaffNotes: boolean;
  openReportId: string | null;
  onToggleReport: (id: string) => void;
  onNoteChange: (id: string, value: string) => void;
  onRateChange: (id: string, rateOverride: number | null) => void;
  onCoefChange: (id: string, payCoef: number | null) => void;
  onBonusChange: (id: string, bonus: number) => void;
  onMontageChange: (id: string, montageAmount: number) => void;
};

function StaffRow({
  a,
  hasRental,
  hideStaffNotes,
  openReportId,
  onToggleReport,
  onNoteChange,
  onRateChange,
  onCoefChange,
  onBonusChange,
  onMontageChange,
}: RowHandlers & { a: AssignmentRow; hasRental: boolean }) {
  return (
    <tr className="border-t border-[var(--line)]">
      <td data-col="person" className="px-4 py-3 font-medium">
        {a.userName}
        {a.isFreelancer ? (
          <span className="ml-2 text-caption text-[var(--muted)]">
            фриланс
          </span>
        ) : null}
        {hideStaffNotes ? null : (
          <input
            className="field mt-1 max-w-[12rem]"
            placeholder="Комментарий"
            value={stripMontageRequestSentence(a.employeeNote ?? "")}
            onChange={(e) => onNoteChange(a.id, e.target.value)}
          />
        )}
        {(a.employeeReport || (a.montageRequest ?? 0) > 0) ? (
          <button
            type="button"
            className="mt-1 block text-left text-caption text-[var(--accent)]"
            onClick={() => onToggleReport(a.id)}
          >
            Табель
            {(a.montageRequest ?? 0) > 0
              ? ` · просит ${formatMoney(a.montageRequest ?? 0)}`
              : ""}
          </button>
        ) : null}
        {openReportId === a.id ? (
          <p className="mt-1 max-w-[16rem] whitespace-pre-wrap rounded-md border border-[var(--line)] bg-[var(--panel)] px-2 py-1.5 text-xs font-normal">
            {stripMontageRequestSentence(a.employeeReport || "") ||
              "Комментария нет"}
          </p>
        ) : null}
        {(a.rentalAmount ?? 0) > 0 ? (
          <span className="mt-1 block whitespace-pre-wrap break-words text-caption font-normal text-success">
            аренда {formatMoney(a.rentalAmount ?? 0)}
            {a.rentalComment ? ` · ${a.rentalComment}` : ""}
          </span>
        ) : null}
      </td>
      <td data-col="kind" className={`${fitCol} text-xs text-[var(--muted)]`}>
        {a.kind === "MOUNT" ? "монтаж" : "шоу"}
      </td>
      <td data-col="firm" className={fitCol}>
        <span className="inline-flex flex-wrap gap-0.5">
          {normalizeOwners(a.owners).length === 0 ? (
            <span className="text-[var(--muted)]">—</span>
          ) : (
            <OwnerChips owners={a.owners} />
          )}
        </span>
      </td>
      <td data-col="role" className={fitCol}>{a.specialtyName}</td>
      <td data-col="mode" className={`${fitCol} text-[var(--muted)]`}>
        {a.payMode === "HOURLY" ? `${a.hours ?? 0} ч` : "Смена"}
      </td>
      <td className={`${fitCol} text-right`}>
        <input
          type="number"
          min={0}
          className="field !w-[5.25rem] text-right"
          value={a.rateOverride == null ? "" : a.rateOverride}
          placeholder={String(a.defaultBase)}
          title="Пусто — ставка специальности. Число действует только на этом мероприятии."
          onChange={(e) => {
            const raw = e.target.value.trim();
            if (raw === "") {
              onRateChange(a.id, null);
              return;
            }
            const n = Number(raw);
            if (!Number.isFinite(n) || n < 0) return;
            onRateChange(a.id, n);
          }}
        />
      </td>
      <td data-col="coef" className={`${fitCol} text-right`}>
        {a.kind === "MOUNT" ? (
          <span className="text-[var(--muted)]">—</span>
        ) : (
          <input
            key={a.payCoef ?? "none"}
            type="text"
            inputMode="decimal"
            aria-label="Коэффициент смены"
            className="field !w-[3.75rem] text-right"
            defaultValue={a.payCoef == null ? "" : String(a.payCoef).replace(".", ",")}
            placeholder="1"
            title="Коэффициент, с которым смена продана в смете: база × коэф"
            onBlur={(e) => {
              const raw = e.target.value.trim().replace(",", ".");
              const n = Number(raw);
              onCoefChange(a.id, raw === "" || !(n > 0) ? null : n);
            }}
          />
        )}
      </td>
      <td className={`${fitCol} text-right`}>
        <input
          type="number"
          min={0}
          className="field !w-[5.25rem] text-right"
          value={a.bonus || ""}
          placeholder="0"
          onChange={(e) => onBonusChange(a.id, Number(e.target.value) || 0)}
        />
      </td>
      <td className={`${fitCol} text-right`}>
        <input
          type="number"
          min={0}
          className="field !w-[5.25rem] text-right"
          value={a.montageAmount || ""}
          placeholder="0"
          title="Монтажные по факту"
          onChange={(e) => onMontageChange(a.id, Number(e.target.value) || 0)}
        />
        {(a.demontageAmount ?? 0) > 0 ? (
          <span className="mt-1 block text-caption text-[var(--muted)]">
            демонтаж {formatMoney(a.demontageAmount ?? 0)}
          </span>
        ) : null}
      </td>
      {hasRental ? (
        <td
          className={`${fitCol} text-right tabular-nums text-success`}
          title={a.rentalComment || undefined}
        >
          {(a.rentalAmount ?? 0) > 0 ? formatMoney(a.rentalAmount ?? 0) : "—"}
        </td>
      ) : null}
      <td className={`${fitCol} text-right font-medium tabular-nums`}>
        {formatMoney(staffAssignmentTotal(a))}
      </td>
    </tr>
  );
}

/** Вкладка «Сотрудники»: база, премии и монтажные по назначениям сметы. */
export function CalcStaffTab({
  assignments,
  calculation,
  staffTotals,
  saving,
  csvBusy,
  csvMessage,
  onExportCsv,
  onImportCsv,
  onToggleNotes,
  onSave,
  ...rowProps
}: RowHandlers & {
  assignments: AssignmentRow[];
  calculation: CalculationTotals;
  staffTotals: LocalStaffTotals;
  saving: boolean;
  csvBusy: boolean;
  csvMessage: string;
  onExportCsv: () => void;
  onImportCsv: () => void;
  onToggleNotes: () => void;
  onSave: () => void;
}) {
  const hasRental = assignments.some((a) => (a.rentalAmount ?? 0) > 0);
  return (
    <div className="space-y-3 pt-4">
      <section
        id={STAFF_ANCHOR}
        className="scroll-mt-[calc(var(--app-topbar-height)+0.75rem)] space-y-3"
      >
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-medium">Сотрудники на мероприятии</h2>
            <p className="mt-1 text-sm text-[var(--muted)]">
              Участники шоу — в ЗП. Монтажники — в факт пусконаладки. Перерасход
              режет маржу конторы, выручку не раздувает. Пустое поле базы —
              ставка специальности; введённое число заменяет её только на этом
              мероприятии.
            </p>
          </div>
          <div className="flex items-center gap-1">
            <DirectoryCsvMenu
              busy={csvBusy}
              onExport={onExportCsv}
              onImport={onImportCsv}
            />
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={onToggleNotes}
            >
              {rowProps.hideStaffNotes ? "Показать комментарии" : "Скрыть комментарии"}
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={saving || assignments.length === 0}
              onClick={onSave}
            >
              <IconSave />
              Сохранить базу и премии
            </Button>
          </div>
        </div>
        {csvMessage ? (
          <p className="text-xs text-[var(--muted)]">{csvMessage}</p>
        ) : null}
        <Card>
          <StaffBudgetBar calculation={calculation} assignments={assignments} />
          {assignments.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-[var(--muted)]">
              На смете никто не назначен — добавьте сотрудников в редакторе КП
            </p>
          ) : (
            <TableColumns tableId="calc.staff" className="data-table-shell">
              <table className="data-table data-table--editable w-full text-left text-sm">
                <thead className="bg-[var(--table-head)] text-caption text-[var(--muted)] font-medium">
                  <tr>
                    <th data-col="person" data-label="Сотрудник" className="px-3 py-3">Сотрудник</th>
                    <th data-col="kind" data-label="Тип" className={fitCol}>Тип</th>
                    <th data-col="firm" data-label="Фирма" className={fitCol}>Фирма</th>
                    <th data-col="role" data-label="Должность" className={fitCol}>Должность</th>
                    <th data-col="mode" data-label="Режим" className={fitCol}>Режим</th>
                    <th data-col="base" data-label="База" className={`${fitCol} text-right`}>База</th>
                    <th data-col="coef" data-label="Коэф" className={`${fitCol} text-right`}>Коэф</th>
                    <th data-col="bonus" data-label="Премия" className={`${fitCol} text-right`}>Премия</th>
                    <th data-col="mount" data-label="Монтажные" className={`${fitCol} text-right`}>Монтажные</th>
                    {hasRental ? (
                      <th data-col="rental" data-label="Аренда" className={`${fitCol} text-right`}>Аренда</th>
                    ) : null}
                    <th data-col="total" data-label="Итого ЗП" className={`${fitCol} text-right`}>Итого ЗП</th>
                  </tr>
                </thead>
                <tbody>
                  {assignments.map((a) => (
                    <StaffRow key={a.id} a={a} hasRental={hasRental} {...rowProps} />
                  ))}
                  <tr className="border-t-2 border-[var(--ink)]/20 bg-[var(--selected)]/30">
                    <td className="px-4 py-3 font-medium" colSpan={7}>
                      Итого
                    </td>
                    <td className={`${fitCol} text-right tabular-nums text-[var(--muted)]`}>
                      ЗП {formatMoney(staffTotals.labor)}
                    </td>
                    <td className={`${fitCol} text-right font-medium tabular-nums`}>
                      {formatMoney(staffTotals.montage)}
                    </td>
                    {hasRental ? (
                      <td className={`${fitCol} text-right tabular-nums text-success`}>
                        {formatMoney(rentalTotal(assignments))}
                      </td>
                    ) : null}
                    <td className={`${fitCol} text-right font-display text-lg tabular-nums`}>
                      {formatMoney(staffTotals.payable)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </TableColumns>
          )}
        </Card>
      </section>
    </div>
  );
}
