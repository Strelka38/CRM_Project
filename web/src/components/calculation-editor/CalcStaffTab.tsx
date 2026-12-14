"use client";

import { formatMoney } from "@/lib/format";
import { normalizeOwners } from "@/lib/catalog-owner";
import { commitDutyPay, dutyPayCells, type DutyPayCell } from "@/lib/payroll";
import { stripMontageRequestSentence } from "@/lib/staff-note";
import { DirectoryCsvMenu, IconSave } from "@/components/DirectoryToolbar";
import { Button, Card, DraftNumberInput, TableColumns } from "@/components/ui";
import { OwnerChips } from "./OwnerChips";
import { StaffBudgetBar } from "./StaffBudgetBar";
import {
  groupStaffRows,
  staffGroupBaseRow,
  staffGroupRental,
  staffGroupRole,
  staffGroupTotal,
  type StaffGroup,
} from "./staff-groups";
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
  onDemontageChange: (id: string, demontageAmount: number) => void;
};

function mountDutyCells(mount: AssignmentRow): DutyPayCell[] {
  return dutyPayCells({
    kind: "MOUNT",
    onMount: mount.onMount,
    onDemount: mount.onDemount,
    rateOverride: mount.rateOverride,
    montageAmount: mount.montageAmount,
    demontageAmount: mount.demontageAmount,
    payMode: "SHIFT",
    hourlyRate: 0,
    shiftRate: mount.defaultBase,
  });
}

function applyDutyCell(
  mount: AssignmentRow,
  cell: DutyPayCell,
  raw: string,
  handlers: Pick<RowHandlers, "onRateChange" | "onMontageChange" | "onDemontageChange">,
) {
  const patch = commitDutyPay(cell, raw);
  if (patch.rateOverride !== undefined) handlers.onRateChange(mount.id, patch.rateOverride);
  if (patch.montageAmount !== undefined) handlers.onMontageChange(mount.id, patch.montageAmount);
  if (patch.demontageAmount !== undefined) {
    handlers.onDemontageChange(mount.id, patch.demontageAmount);
  }
}

function MountDutyInputs({
  mount,
  onRateChange,
  onMontageChange,
  onDemontageChange,
}: Pick<RowHandlers, "onRateChange" | "onMontageChange" | "onDemontageChange"> & {
  mount: AssignmentRow;
}) {
  return (
    <>
      {mountDutyCells(mount).map((cell) => (
        <label key={cell.label} className="block">
          <span className="mb-0.5 block text-caption text-[var(--muted)]">{cell.label}</span>
          <input
            type="number"
            min={0}
            aria-label={cell.label}
            className="field field-hint !w-[5.25rem] text-right"
            title="Пусто — ставка из карточки, если своей суммы ещё нет."
            value={cell.value == null ? "" : cell.value}
            placeholder={cell.base > 0 ? String(cell.base) : undefined}
            onChange={(e) =>
              applyDutyCell(mount, cell, e.target.value, {
                onRateChange,
                onMontageChange,
                onDemontageChange,
              })
            }
          />
        </label>
      ))}
    </>
  );
}

function StaffRow({
  group,
  hasRental,
  hideStaffNotes,
  openReportId,
  onToggleReport,
  onNoteChange,
  onRateChange,
  onCoefChange,
  onBonusChange,
  onMontageChange,
  onDemontageChange,
}: RowHandlers & { group: StaffGroup; hasRental: boolean }) {
  const a = staffGroupBaseRow(group);
  if (!a) return null;
  const merged = Boolean(group.event && group.mounts.length > 0);
  const noteRow =
    group.rows.find((row) => stripMontageRequestSentence(row.employeeNote ?? "").trim()) ?? a;
  const reportRow =
    group.rows.find((row) => row.employeeReport || (row.montageRequest ?? 0) > 0) ?? a;
  const rental = staffGroupRental(group);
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
            value={stripMontageRequestSentence(noteRow.employeeNote ?? "")}
            onChange={(e) => onNoteChange(noteRow.id, e.target.value)}
          />
        )}
        {(reportRow.employeeReport || (reportRow.montageRequest ?? 0) > 0) ? (
          <button
            type="button"
            className="mt-1 block text-left text-caption text-[var(--accent)]"
            onClick={() => onToggleReport(reportRow.id)}
          >
            Табель
            {(reportRow.montageRequest ?? 0) > 0
              ? ` · просит ${formatMoney(reportRow.montageRequest ?? 0)}`
              : ""}
          </button>
        ) : null}
        {openReportId === reportRow.id ? (
          <p className="mt-1 max-w-[16rem] whitespace-pre-wrap rounded-md border border-[var(--line)] bg-[var(--panel)] px-2 py-1.5 text-xs font-normal">
            {stripMontageRequestSentence(reportRow.employeeReport || "") ||
              "Комментария нет"}
          </p>
        ) : null}
        {rental.amount > 0 ? (
          <span className="mt-1 block whitespace-pre-wrap break-words text-caption font-normal text-success">
            аренда {formatMoney(rental.amount)}
            {rental.comment ? ` · ${rental.comment}` : ""}
          </span>
        ) : null}
      </td>
      <td data-col="kind" className={`${fitCol} text-xs text-[var(--muted)]`}>
        {a.kind === "MOUNT" && !group.event ? "монтаж" : "шоу"}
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
      <td data-col="role" className={fitCol}>{staffGroupRole(group)}</td>
      <td data-col="mode" className={`${fitCol} text-[var(--muted)]`}>
        {a.payMode === "HOURLY" ? `${a.hours ?? 0} ч` : "Смена"}
      </td>
      <td className={`${fitCol} text-right`}>
        <input
          type="number"
          min={0}
          className="field field-hint !w-[5.25rem] text-right"
          value={a.rateOverride == null ? "" : a.rateOverride}
          placeholder={a.defaultBase > 0 ? String(a.defaultBase) : undefined}
          title="Серым — ставка из карточки. Число заменяет её только на этом мероприятии."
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
        <DraftNumberInput
          aria-label="Премия"
          min={0}
          className="!w-[5.25rem] text-right"
          placeholder="0"
          value={a.bonus || 0}
          onChange={(next) => onBonusChange(a.id, next ?? 0)}
        />
      </td>
      <td className={`${fitCol} text-right`}>
        {merged ? (
          <div className="space-y-1">
            {group.mounts.map((mount) => (
              <MountDutyInputs
                key={mount.id}
                mount={mount}
                onRateChange={onRateChange}
                onMontageChange={onMontageChange}
                onDemontageChange={onDemontageChange}
              />
            ))}
            {(group.event?.montageAmount ?? 0) > 0 ? (
              <DraftNumberInput
                aria-label="Монтажные"
                min={0}
                className="!w-[5.25rem] text-right"
                placeholder="0"
                title="Монтажные по факту, сверх выхода"
                value={group.event?.montageAmount || 0}
                onChange={(next) => onMontageChange(group.event!.id, next ?? 0)}
              />
            ) : null}
          </div>
        ) : (
          <>
            <DraftNumberInput
              aria-label="Монтажные"
              min={0}
              className="!w-[5.25rem] text-right"
              placeholder="0"
              title="Монтажные по факту"
              value={a.montageAmount || 0}
              onChange={(next) => onMontageChange(a.id, next ?? 0)}
            />
            {(a.demontageAmount ?? 0) > 0 ? (
              <span className="mt-1 block text-caption text-[var(--muted)]">
                демонтаж {formatMoney(a.demontageAmount ?? 0)}
              </span>
            ) : null}
          </>
        )}
      </td>
      {hasRental ? (
        <td
          className={`${fitCol} text-right tabular-nums text-success`}
          title={rental.comment || undefined}
        >
          {rental.amount > 0 ? formatMoney(rental.amount) : "—"}
        </td>
      ) : null}
      <td className={`${fitCol} text-right font-medium tabular-nums`}>
        {formatMoney(staffGroupTotal(group))}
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
              режет маржу конторы, выручку не раздувает. Серая цифра — ставка
              из карточки; введённое число заменяет её только на этом
              мероприятии. Смена и монтаж одного человека — одна строка.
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
                  {groupStaffRows(assignments).map((group) => (
                    <StaffRow key={group.id} group={group} hasRental={hasRental} {...rowProps} />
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
