"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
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
import { CalcCompanyShares } from "@/components/calculation-editor/CalcCompanyShares";
import { CalcExtraExpenses } from "@/components/calculation-editor/CalcExtraExpenses";
import { CalcFreelancers } from "@/components/calculation-editor/CalcFreelancers";
import { CalcStaffStatsTable } from "@/components/calculation-editor/CalcStaffStatsTable";
import { CalcStaffTab } from "@/components/calculation-editor/CalcStaffTab";
import { CalcSubcontractLines } from "@/components/calculation-editor/CalcSubcontractLines";
import { CalcSummaryStats } from "@/components/calculation-editor/CalcSummaryStats";
import { buildExcelPayload } from "@/components/calculation-editor/excel";
import { IconBack, IconExcel } from "@/components/calculation-editor/icons";
import { CALCULATION_CONFLICT_ERROR } from "@/lib/calculation-revision";
import { calcDiscountScale } from "@/lib/calc-line-split";
import { useReturnTo } from "@/lib/use-return-to";
import {
  initialCustomShares,
  newExpenseRow,
  withAssignmentBonus,
  withAssignmentDemontage,
  withAssignmentMontage,
  withAssignmentNote,
  withAssignmentRate,
  withAssignmentCoef,
  withLineAmount,
  withLineAmountSub,
  withLineMode,
  withLineOwners,
  withLineAllocations,
  withLineReset,
  withLineSub,
  withShare,
} from "@/components/calculation-editor/rows";
import {
  displayTotals,
  linesCogsTotal,
  localStaffTotals,
} from "@/components/calculation-editor/totals";
import type {
  ExpenseRow,
  SubcontractorOption,
} from "@/components/calculation-editor/types";
import { useCalcCsv } from "@/components/calculation-editor/use-calc-csv";
import { useCalcTab } from "@/components/calculation-editor/use-calc-tab";
import { useCalculation } from "@/components/calculation-editor/use-calculation";
import { useStaffNotesHidden } from "@/components/calculation-editor/use-staff-notes";
import { useStaffPeople } from "@/components/calculation-editor/use-staff-people";

export function CalculationEditor({
  quoteId,
  initialTab,
  canManageSubcontractorDirectory = false,
}: {
  quoteId: string;
  initialTab?: CalcTabId;
  canManageSubcontractorDirectory?: boolean;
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
    error,
    saving,
    savedAt,
    conflict,
    conflictDetail,
    dirty,
    reload,
    flush,
    retry,
  } = useCalculation(quoteId);
  const staffPeople = useStaffPeople();
  const { tab, selectTab } = useCalcTab(quoteId, initialTab, data != null);
  const { csvBusy, csvMessage, csvFileRef, exportCsv, pickCsv, onCsvFile } =
    useCalcCsv(quoteId, reload, flush);
  const router = useRouter();
  const { hidden: hideStaffNotes, toggle: toggleStaffNotes } =
    useStaffNotesHidden();
  const [refreshing, setRefreshing] = useState(false);
  const [refreshNote, setRefreshNote] = useState("");
  const [exporting, setExporting] = useState(false);
  const [openReportId, setOpenReportId] = useState<string | null>(null);
  const [subcontractors, setSubcontractors] = useState<SubcontractorOption[]>(
    [],
  );
  const back = useReturnTo({ href: "/calculations", label: "К списку" });
  const flushRef = useRef(flush);
  useLayoutEffect(() => {
    flushRef.current = flush;
  }, [flush]);
  const leaveLock = useRef(false);
  const [focusExpenseKey, setFocusExpenseKey] = useState<string | null>(null);

  useEffect(() => {
    function onBeforeUnload(event: BeforeUnloadEvent) {
      if (!dirty && !saving) return;
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty, saving]);

  useEffect(() => {
    async function onNavClick(event: MouseEvent) {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest("a[href]");
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if (anchor.target && anchor.target !== "_self") return;
      if (anchor.hasAttribute("download")) return;
      const href = anchor.getAttribute("href");
      if (!href || href.startsWith("#") || href.startsWith("mailto:")) return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (
        url.pathname === window.location.pathname &&
        url.search === window.location.search
      ) {
        return;
      }
      if (!dirty && !saving) return;
      event.preventDefault();
      event.stopPropagation();
      if (leaveLock.current) return;
      leaveLock.current = true;
      try {
        const ok = await flushRef.current();
        if (ok) router.push(`${url.pathname}${url.search}${url.hash}`);
      } finally {
        leaveLock.current = false;
      }
    }
    document.addEventListener("click", onNavClick, true);
    return () => document.removeEventListener("click", onNavClick, true);
  }, [dirty, router, saving]);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/subcontractors?active=0").then(async (res) => {
      if (!res.ok || cancelled) return;
      const rows = (await res.json()) as SubcontractorOption[];
      if (!cancelled && Array.isArray(rows)) setSubcontractors(rows);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const shareSum = useMemo(
    () => shares.reduce((s, x) => s + (Number(x.percent) || 0), 0),
    [shares],
  );
  const staffTotals = useMemo(() => localStaffTotals(assignments), [assignments]);
  const linesCogs = useMemo(() => linesCogsTotal(lines), [lines]);

  function enableCustomShares() {
    if (conflict) return;
    const nextShares = initialCustomShares(data?.calculation.autoShares);
    setSharesCustom(true);
    setShares(nextShares);
  }

  function resetAutoShares() {
    if (conflict) return;
    setSharesCustom(false);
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
  const discountScale = calcDiscountScale(calc.subtotal, calc.payable);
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
      const saved = await flush();
      if (!saved) return;
      const ok = await reload();
      if (ok) {
        setRefreshNote(
          "Смета подтянута. Сохранённые владельцы остались на своих строках.",
        );
      }
    } finally {
      setRefreshing(false);
    }
  }

  async function leaveToQuote() {
    const ok = await flush();
    if (!ok || !data) return;
    router.push(`/quotes/${data.id}`);
  }

  async function leaveBack() {
    const ok = await flush();
    if (!ok) return;
    back.go();
  }

  async function downloadExcel() {
    if (!data) return;
    const saved = await flush();
    if (!saved) return;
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
              onClick={() => void leaveToQuote()}
            >
              <IconPlusDoc />
            </DirectoryIconButton>
            <DirectoryIconButton
              title={`← ${back.label}`}
              onClick={() => void leaveBack()}
            >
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
        {!saving && dirty && !conflict && (
          <span className="text-xs text-[var(--muted)]">не сохранено</span>
        )}
        {refreshNote && (
          <span className="text-xs text-[var(--muted)]">{refreshNote}</span>
        )}
      </div>

      {conflict ? (
        <div
          role="alert"
          className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-[var(--line)] bg-[var(--panel-muted)] px-4 py-2 text-sm"
        >
          <p className="min-w-0 flex-1">
            {conflictDetail || CALCULATION_CONFLICT_ERROR}
          </p>
          <button
            type="button"
            className="shrink-0 text-sm text-[var(--accent-deep)]"
            onClick={() => void reload()}
          >
            Загрузить с сервера
          </button>
        </div>
      ) : null}
      {error ? (
        <p className="mb-4 flex flex-wrap items-center gap-2 text-sm text-[var(--danger)]">
          <span>{error}</span>
          <button
            type="button"
            className="text-sm text-[var(--accent-deep)]"
            onClick={() => void retry()}
          >
            Повторить
          </button>
        </p>
      ) : null}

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
            csvBusy={csvBusy}
            csvMessage={csvMessage}
            onExportCsv={() => void exportCsv("lines")}
            onImportCsv={() => pickCsv("lines")}
            onSetLineMode={(id, mode) =>
              setLines((prev) => withLineMode(prev, id, mode))
            }
            onSetLineOwners={(id, owners) =>
              setLines((prev) => withLineOwners(prev, id, owners))
            }
            onSetLineAmount={(id, company, value) =>
              setLines((prev) => withLineAmount(prev, id, company, value))
            }
            onSetLineAmountSub={(id, value) =>
              setLines((prev) => withLineAmountSub(prev, id, value))
            }
            onSetLineSub={(id, toSub) =>
              setLines((prev) => withLineSub(prev, id, toSub))
            }
            onResetLine={(id) => setLines((prev) => withLineReset(prev, id))}
            discountScale={discountScale}
          />
        </div>
      ) : null}

      {tab === "staff" ? (
        <CalcStaffTab
          assignments={assignments}
          calculation={calc}
          staffTotals={staffTotals}
          csvBusy={csvBusy}
          csvMessage={csvMessage}
          hideStaffNotes={hideStaffNotes}
          openReportId={openReportId}
          onExportCsv={() => void exportCsv("staff")}
          onImportCsv={() => pickCsv("staff")}
          onToggleNotes={toggleStaffNotes}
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
          onDemontageChange={(id, amount) =>
            setAssignments((prev) => withAssignmentDemontage(prev, id, amount))
          }
        />
      ) : null}

      {tab === "stats" ? (
        <div className="space-y-6 pt-4">
          <CalcCompanyShares
            shares={shares}
            sharesCustom={sharesCustom}
            shareSum={shareSum}
            breakdown={calc.breakdown}
            onEnableCustom={enableCustomShares}
            onResetAuto={resetAutoShares}
            onShareChange={updateShare}
          />
        </div>
      ) : null}

      {tab === "expenses" ? (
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

          <CalcSubcontractLines
            lines={lines}
            subcontractors={subcontractors}
            canAddToDirectory={canManageSubcontractorDirectory}
            discountScale={discountScale}
            onChangeAllocations={(id, allocations) =>
              setLines((prev) => withLineAllocations(prev, id, allocations))
            }
            onAddSubcontractor={async (input) => {
              if (!canManageSubcontractorDirectory) return null;
              const res = await fetch("/api/subcontractors", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(input),
              });
              if (!res.ok) return null;
              const created = (await res.json()) as SubcontractorOption;
              setSubcontractors((prev) =>
                [...prev, created].sort((a, b) =>
                  a.name.localeCompare(b.name, "ru"),
                ),
              );
              return created;
            }}
          />

          <CalcCompanyShares
            variant="expenses"
            shares={shares}
            sharesCustom={sharesCustom}
            shareSum={shareSum}
            breakdown={calc.breakdown}
            onEnableCustom={enableCustomShares}
            onResetAuto={resetAutoShares}
            onShareChange={updateShare}
          />

          {agencyInfo ? (
            <CalcAgencyCard agency={agencyInfo} managerName={data.owner.name} />
          ) : null}

          <CalcStaffStatsTable assignments={assignments} staffTotals={staffTotals} />

          <CalcFreelancers items={data.autoExpenses ?? []} />

          <CalcExtraExpenses
            expenses={expenses}
            staffPeople={staffPeople}
            focusKey={focusExpenseKey}
            onAdd={() => {
              const row = newExpenseRow(expenses.length);
              setFocusExpenseKey(row.clientKey ?? null);
              setExpenses((prev) => [...prev, row]);
            }}
            onUpdate={updateExpense}
            onRemove={(idx) =>
              setExpenses((prev) => prev.filter((_, i) => i !== idx))
            }
          />
        </div>
      ) : null}
    </div>
  );
}
