"use client";

import { useMemo, useState } from "react";
import type { CatalogOwnerValue } from "@/lib/catalog-owner";
import { exportCalculationExcel } from "@/lib/export/calc-excel";
import { CalcEstimateTable } from "@/components/CalcEstimateTable";
import { CalcTabs, type CalcTabId } from "@/components/CalcTabs";
import {
  DirectoryCsvMenu,
  DirectoryIconButton,
  IconPlusDoc,
} from "@/components/DirectoryToolbar";
import { Button, PageHeader, StatusBadge } from "@/components/ui";
import type { LifecycleStatus } from "@/components/ui";
import { CalcAgencyCard } from "@/components/calculation-editor/CalcAgencyCard";
import { CalcSubcontractors } from "@/components/calculation-editor/CalcSubcontractors";
import { CalcCompanyShares } from "@/components/calculation-editor/CalcCompanyShares";
import { CalcCostPositions } from "@/components/calculation-editor/CalcCostPositions";
import { CalcExtraExpenses } from "@/components/calculation-editor/CalcExtraExpenses";
import { CalcFreelancers } from "@/components/calculation-editor/CalcFreelancers";
import { CalcStaffStatsTable } from "@/components/calculation-editor/CalcStaffStatsTable";
import { CalcStaffTab } from "@/components/calculation-editor/CalcStaffTab";
import { CalcSummaryStats } from "@/components/calculation-editor/CalcSummaryStats";
import { buildExcelPayload } from "@/components/calculation-editor/excel";
import { IconBack, IconExcel } from "@/components/calculation-editor/icons";
import {
  initialCustomShares,
  newExpenseRow,
  withAssignmentBonus,
  withAssignmentMontage,
  withAssignmentNote,
  withAssignmentRate,
  withAssignmentCoef,
  withLineAmount,
  withLineCost,
  withLineMode,
  withLineOwners,
  withLineSub,
  withLineReset,
  withShare,
} from "@/components/calculation-editor/rows";
import {
  costPositions as buildCostPositions,
  displayTotals,
  linesCogsTotal,
  localStaffTotals,
} from "@/components/calculation-editor/totals";
import type { ExpenseRow } from "@/components/calculation-editor/types";
import { useCalcCsv } from "@/components/calculation-editor/use-calc-csv";
import { useCalcTab } from "@/components/calculation-editor/use-calc-tab";
import { useCalculation } from "@/components/calculation-editor/use-calculation";
import { useStaffNotesHidden } from "@/components/calculation-editor/use-staff-notes";
import { useStaffPeople } from "@/components/calculation-editor/use-staff-people";

export function CalculationEditor({
  quoteId,
  initialTab,
}: {
  quoteId: string;
  initialTab?: CalcTabId;
}) {
  const {
    data,
    shares,
    setShares,
    sharesCustom,
    setSharesCustom,
    expenses,
    setExpenses,
    lines,
    setLines,
    estimateBlocks,
    assignments,
    setAssignments,
    subAllocations,
    setSubAllocations,
    error,
    saving,
    savedAt,
    reload,
    save,
  } = useCalculation(quoteId);
  const staffPeople = useStaffPeople();
  const { tab, selectTab } = useCalcTab(quoteId, initialTab, data != null);
  const { csvBusy, csvMessage, csvFileRef, exportCsv, pickCsv, onCsvFile } =
    useCalcCsv(quoteId, reload);
  const { hidden: hideStaffNotes, toggle: toggleStaffNotes } =
    useStaffNotesHidden();
  const [refreshing, setRefreshing] = useState(false);
  const [refreshNote, setRefreshNote] = useState("");
  const [exporting, setExporting] = useState(false);
  const [openReportId, setOpenReportId] = useState<string | null>(null);

  const shareSum = useMemo(
    () => shares.reduce((s, x) => s + (Number(x.percent) || 0), 0),
    [shares],
  );
  const staffTotals = useMemo(() => localStaffTotals(assignments), [assignments]);
  const linesCogs = useMemo(() => linesCogsTotal(lines), [lines]);
  const costPositions = useMemo(() => buildCostPositions(lines), [lines]);

  function enableCustomShares() {
    const nextShares = initialCustomShares(data?.calculation.autoShares);
    setSharesCustom(true);
    setShares(nextShares);
    void save({ sharesCustom: true, shares: nextShares });
  }

  function resetAutoShares() {
    setSharesCustom(false);
    void save({ sharesCustom: false, shares: [] });
  }

  function updateShare(company: CatalogOwnerValue, percent: number) {
    setShares((prev) => withShare(prev, company, percent));
  }

  function updateExpense(idx: number, update: (row: ExpenseRow) => ExpenseRow) {
    setExpenses((prev) => prev.map((row, i) => (i === idx ? update(row) : row)));
  }

  if (!data && !error) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-10 text-[var(--muted)]">
        Загрузка…
      </div>
    );
  }

  if (!data) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-10 text-[var(--danger)]">{error}</div>
    );
  }

  const calc = data.calculation;
  const agencyInfo = data.agency ?? calc.agency;
  const totals = displayTotals({
    calc,
    lines,
    expenses,
    assignments,
    autoExpenses: data.autoExpenses,
    agency: agencyInfo,
    staff: staffTotals,
    linesCogs,
  });

  async function refreshFromQuote() {
    setRefreshing(true);
    setRefreshNote("");
    try {
      const ok = await reload();
      if (ok) {
        setRefreshNote(
          "Смета подтянута. Сохранённые владельцы и закуп остались на своих строках.",
        );
      }
    } finally {
      setRefreshing(false);
    }
  }

  async function downloadExcel() {
    if (!data) return;
    setExporting(true);
    try {
      await exportCalculationExcel(
        buildExcelPayload({ data, totals, lines, expenses, assignments }),
      );
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="w-full min-w-0 px-2 py-3 md:px-3">
      <PageHeader
        title={`Калькуляция №${data.proposalNumber}`}
        subtitle={`${data.eventName || "Без названия"} · ${data.client || "—"} · ${data.date || "без даты"}`}
        actions={
          <div className="flex items-center gap-1">
            <Button
              type="button"
              size="sm"
              disabled={refreshing || saving}
              onClick={() => void refreshFromQuote()}
            >
              {refreshing ? "Обновление…" : "Обновить из сметы"}
            </Button>
            <DirectoryIconButton
              title={exporting ? "Excel…" : "Excel"}
              disabled={exporting}
              onClick={() => void downloadExcel()}
            >
              <IconExcel />
            </DirectoryIconButton>
            <DirectoryIconButton
              title="Открыть смету"
              href={`/quotes/${data.id}`}
            >
              <IconPlusDoc />
            </DirectoryIconButton>
            <DirectoryIconButton title="К списку" href="/calculations">
              <IconBack />
            </DirectoryIconButton>
          </div>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-3 text-sm">
        <StatusBadge status={data.lifecycle as LifecycleStatus} />
        <span className="text-[var(--muted)]">Менеджер: {data.owner.name}</span>
        {data.paid && (
          <span className="text-xs text-[var(--muted)]">оплачено</span>
        )}
        {savedAt && (
          <span className="text-xs text-[var(--muted)]">
            сохранено в {savedAt}
          </span>
        )}
        {saving && (
          <span className="text-xs text-[var(--muted)]">сохранение…</span>
        )}
        {refreshNote && (
          <span className="text-xs text-[var(--muted)]">{refreshNote}</span>
        )}
      </div>

      {error && <p className="mb-4 text-sm text-[var(--danger)]">{error}</p>}

      <input
        ref={csvFileRef}
        type="file"
        accept=".csv,text/csv"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void onCsvFile(file);
        }}
      />

      <CalcSummaryStats payable={calc.payable} totals={totals} />

      <CalcTabs active={tab} onSelect={selectTab} />

      {tab === "estimate" ? (
        <div className="pt-4">
          <CalcEstimateTable
            blocks={estimateBlocks}
            lines={lines}
            saving={saving}
            csvBusy={csvBusy}
            csvMessage={csvMessage}
            onSave={() => void save({ lines })}
            onExportCsv={() => void exportCsv("lines")}
            onImportCsv={() => pickCsv("lines")}
            onSetLineMode={(id, mode) =>
              setLines((prev) => withLineMode(prev, id, mode))
            }
            onSetLineOwners={(id, owners) =>
              setLines((prev) => withLineOwners(prev, id, owners))
            }
            onSetLineSub={(id, toSub) =>
              setLines((prev) => withLineSub(prev, id, toSub))
            }
            onSetLineAmount={(id, company, value) =>
              setLines((prev) => withLineAmount(prev, id, company, value))
            }
            onSetLineCost={(id, value) =>
              setLines((prev) => withLineCost(prev, id, value))
            }
            onResetLine={(id) => setLines((prev) => withLineReset(prev, id))}
          />
        </div>
      ) : null}

      {tab === "staff" ? (
        <CalcStaffTab
          assignments={assignments}
          calculation={calc}
          staffTotals={staffTotals}
          saving={saving}
          csvBusy={csvBusy}
          csvMessage={csvMessage}
          hideStaffNotes={hideStaffNotes}
          openReportId={openReportId}
          onExportCsv={() => void exportCsv("staff")}
          onImportCsv={() => pickCsv("staff")}
          onToggleNotes={toggleStaffNotes}
          onSave={() => void save({ assignments })}
          onToggleReport={(id) =>
            setOpenReportId((open) => (open === id ? null : id))
          }
          onNoteChange={(id, value) =>
            setAssignments((prev) => withAssignmentNote(prev, id, value))
          }
          onRateChange={(id, rate) =>
            setAssignments((prev) => withAssignmentRate(prev, id, rate))
          }
          onCoefChange={(id, coef) =>
            setAssignments((prev) => withAssignmentCoef(prev, id, coef))
          }
          onBonusChange={(id, bonus) =>
            setAssignments((prev) => withAssignmentBonus(prev, id, bonus))
          }
          onMontageChange={(id, amount) =>
            setAssignments((prev) => withAssignmentMontage(prev, id, amount))
          }
        />
      ) : null}

      {tab === "subs" && data ? (
        <CalcSubcontractors
          lines={lines}
          allocations={subAllocations}
          subRevenue={data.calculation.subRevenue ?? data.subRevenue ?? 0}
          unassigned={data.calculation.unassignedRevenue}
          saving={saving}
          onChange={setSubAllocations}
          onSave={() => void save({ subAllocations })}
        />
      ) : null}

      {tab === "stats" ? (
        <div className="space-y-6 pt-4">
          <div className="flex items-center justify-end">
            <DirectoryCsvMenu
              busy={csvBusy}
              onExport={() => void exportCsv("stats")}
            />
          </div>
          {csvMessage ? (
            <p className="-mt-4 text-xs text-[var(--muted)]">{csvMessage}</p>
          ) : null}

          {agencyInfo ? (
            <CalcAgencyCard agency={agencyInfo} managerName={data.owner.name} />
          ) : null}

          <CalcStaffStatsTable assignments={assignments} staffTotals={staffTotals} />

          <CalcCompanyShares
            shares={shares}
            sharesCustom={sharesCustom}
            shareSum={shareSum}
            breakdown={calc.breakdown}
            air={Math.max(
              0,
              (calc.unassignedRevenue ?? 0) +
                Math.max(
                  0,
                  (calc.subRevenue ?? 0) -
                    subAllocations.reduce((sum, row) => sum + (Number(row.amount) || 0), 0),
                ),
            )}
            saving={saving}
            onEnableCustom={enableCustomShares}
            onResetAuto={resetAutoShares}
            onSave={() => void save()}
            onShareChange={updateShare}
          />

          <CalcFreelancers items={data.autoExpenses ?? []} />

          <CalcCostPositions rows={costPositions} />

          <CalcExtraExpenses
            expenses={expenses}
            staffPeople={staffPeople}
            saving={saving}
            onAdd={() =>
              setExpenses((prev) => [...prev, newExpenseRow(prev.length)])
            }
            onUpdate={updateExpense}
            onRemove={(idx) =>
              setExpenses((prev) => prev.filter((_, i) => i !== idx))
            }
            onSave={() => void save()}
          />
        </div>
      ) : null}
    </div>
  );
}
