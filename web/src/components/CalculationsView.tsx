"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRememberedState } from "@/lib/use-view-memory";
import { formatIsoRuDate } from "@/lib/dates";
import { formatMoney } from "@/lib/format";
import {
  LIST_PERIODS,
  parseYearMonth,
  toYearMonthParam,
  type ListPeriod,
  type YearMonth,
} from "@/lib/period";
import type { CatalogOwnerValue } from "@/lib/catalog-owner";
import { calculationListFilterValue } from "@/lib/lifecycle";
import { dateSortValue } from "@/lib/table-sort";
import {
  summaryEventFromCalcRow,
  type SummaryPerson,
} from "@/lib/export/calc-summary";
import { Card, DataCards, EmptyState, MonthStepper, RowCheckbox, Skeleton, SortableTh, StatusBadge, TableColumns, useShiftRange, useTableSort, type DataCardItem, type LifecycleStatus, lifecycleLabel } from "@/components/ui";
import {
  DirectoryCsvMenu,
  DirectoryIconButton,
  downloadCsvRows,
} from "@/components/DirectoryToolbar";
import {
  ICON_SIZE,
  IconFileSpreadsheet,
} from "@/components/ui/icons";

type Breakdown = {
  company: CatalogOwnerValue;
  short: string;
  label: string;
  percent: number;
  revenue: number;
  expenses: number;
  net: number;
  cogs?: number;
  agency?: number;
  agencyCost?: number;
};

type Row = {
  id: string;
  proposalNumber: string;
  eventName: string;
  date: string;
  eventDate?: string | null;
  createdAt?: string | null;
  client: string;
  lifecycle: string;
  paid: boolean;
  owner: { id: string; name: string };
  sharesCustom: boolean;
  expensesCount: number;
  payable: number;
  expensesTotal: number;
  netTotal: number;
  unassignedRevenue: number;
  breakdown: Breakdown[];
  extraByCompany?: Partial<Record<CatalogOwnerValue, number>>;
  people?: SummaryPerson[];
};

function calcSortValue(r: Row, key: string) {
  switch (key) {
    case "number": {
      const n = Number(r.proposalNumber);
      return Number.isFinite(n) && r.proposalNumber.trim() !== ""
        ? n
        : r.proposalNumber;
    }
    case "event":
      return r.eventName;
    case "date":
      return dateSortValue(r.eventDate || r.date);
    case "created":
      return dateSortValue(r.createdAt);
    case "manager":
      return r.owner.name;
    case "lifecycle":
      return lifecycleLabel(r.lifecycle);
    case "revenue":
      return r.payable;
    case "expenses":
      return r.expensesTotal;
    case "shares":
      return r.breakdown[0]?.percent ?? 0;
    case "net":
      return r.netTotal;
    default:
      return null;
  }
}

const EMPTY_CALC_TOTALS = {
  payable: 0,
  expensesTotal: 0,
  agencyTotal: 0,
  netTotal: 0,
};

const CALC_LOAD_ERROR = "Не удалось загрузить калькуляции";

type CalcLoadPhase = {
  key: string;
  status: "loading" | "ready" | "error";
};

/** Ключ текущего фильтра: пока ответ ему не соответствует, суммы прошлого запроса не показываем. */
export function calculationRequestKey(
  managerId: string,
  lifecycle: string,
  period: ListPeriod,
  ym: YearMonth,
) {
  return [managerId, lifecycle, period, toYearMonthParam(ym)].join("\0");
}

export function calculationListStatus(
  phase: CalcLoadPhase,
  requestKey: string,
): CalcLoadPhase["status"] {
  return phase.key === requestKey ? phase.status : "loading";
}

/** Сумма на карточке итогов: скелет при загрузке, прочерк при ошибке, цифра только у своего фильтра. */
export function calculationSummaryValue(
  status: CalcLoadPhase["status"],
  amount: number,
  format: (value: number) => string,
): { pending: boolean; value: string } {
  if (status === "loading") return { pending: true, value: "" };
  if (status === "error") return { pending: false, value: "—" };
  return { pending: false, value: format(amount) };
}

export function CalculationsView({
  initialManagerId = "mine",
}: {
  /** Пусто — все менеджеры в доступе. «mine» — только свои. */
  initialManagerId?: string;
} = {}) {
  const [managerId, setManagerId] = useRememberedState(
    "calc.manager",
    initialManagerId,
  );
  const [managers, setManagers] = useState<{ id: string; name: string }[]>([]);
  const [lifecycleStored, setLifecycle] = useRememberedState(
    "calc.lifecycle",
    "settlement",
  );
  const lifecycle = calculationListFilterValue(lifecycleStored);
  const [period, setPeriod] = useRememberedState<ListPeriod>("calc.period", "month");
  const [ym, setYm] = useRememberedState<YearMonth>("calc.ym", () =>
    parseYearMonth(null),
  );
  const [periodLabel, setPeriodLabel] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [totals, setTotals] = useState(EMPTY_CALC_TOTALS);
  const [phase, setPhase] = useState<CalcLoadPhase>({ key: "", status: "loading" });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [exporting, setExporting] = useState(false);
  const [exportHint, setExportHint] = useState("");
  const requestKey = calculationRequestKey(managerId, lifecycle, period, ym);
  const status = calculationListStatus(phase, requestKey);

  useEffect(() => {
    const ac = new AbortController();
    let cancelled = false;
    const key = requestKey;
    (async () => {
      setRows([]);
      setSelected(new Set());
      setTotals(EMPTY_CALC_TOTALS);
      setPeriodLabel("");
      try {
        const params = new URLSearchParams();
        if (managerId === "mine") params.set("mine", "1");
        else if (managerId) params.set("manager", managerId);
        if (lifecycle) params.set("lifecycle", lifecycle);
        params.set("period", period);
        if (period === "month") params.set("ym", toYearMonthParam(ym));
        const res = await fetch(`/api/calculations?${params}`, {
          signal: ac.signal,
        });
        if (cancelled) return;
        if (!res.ok) {
          setPhase({ key, status: "error" });
          return;
        }
        const data = await res.json();
        if (cancelled) return;
        setRows(data.rows ?? []);
        setSelected(new Set());
        setTotals(data.totals ?? EMPTY_CALC_TOTALS);
        setPeriodLabel(data.period?.label ?? "");
        setManagers(
          Array.isArray(data.managers)
            ? data.managers.filter(
                (m: { id?: string; name?: string }) => m?.id && m?.name?.trim(),
              )
            : [],
        );
        setPhase({ key, status: "ready" });
      } catch (err) {
        if (cancelled) return;
        if (err instanceof Error && err.name === "AbortError") return;
        setRows([]);
        setSelected(new Set());
        setTotals(EMPTY_CALC_TOTALS);
        setPeriodLabel("");
        setPhase({ key, status: "error" });
      }
    })();
    return () => {
      cancelled = true;
      ac.abort();
    };
  }, [requestKey, managerId, lifecycle, period, ym]);

  const allSelected = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const { sorted, sort, onSort } = useTableSort(rows, calcSortValue, "calc.sort");
  const applyRange = useShiftRange();
  const summaryCards = [
    { label: "Выручка", amount: totals.payable, accent: false },
    { label: "Доп. расходы", amount: totals.expensesTotal, accent: false },
    { label: "Агентские", amount: totals.agencyTotal ?? 0, accent: false },
    { label: "Итого к распределению", amount: totals.netTotal, accent: true },
  ] as const;
  const mobileCards: DataCardItem[] = sorted.map((r) => ({
    id: r.id,
    title: (r.eventName || "").trim() || "Без названия",
    subtitle: [`№ ${r.proposalNumber}`, r.date, r.client].filter(Boolean).join(" · "),
    href: `/calculations/${r.id}`,
    trailing: (
      <span className="inline-flex items-baseline gap-1 whitespace-nowrap">
        <span className="text-caption font-medium text-[var(--muted)]">Нетто</span>
        <span className="font-medium tabular-nums">{formatMoney(r.netTotal)}</span>
      </span>
    ),
  }));

  function toggleAll() {
    setExportHint("");
    setSelected(allSelected ? new Set() : new Set(rows.map((r) => r.id)));
  }

  function toggleOne(id: string, shiftKey = false) {
    setExportHint("");
    setSelected((prev) =>
      applyRange(
        sorted.map((row) => row.id),
        prev,
        id,
        shiftKey,
      ),
    );
  }

  async function exportExcel() {
    if (status !== "ready") return;
    const list = rows.filter((r) => selected.has(r.id));
    if (list.length === 0) {
      setExportHint("Отметьте калькуляции галочками");
      return;
    }
    setExportHint("");
    setExporting(true);
    try {
      const { exportCalcSummaryExcel } = await import(
        "@/lib/export/calc-summary-excel"
      );
      await exportCalcSummaryExcel(list.map(summaryEventFromCalcRow));
    } catch {
      setExportHint("Не удалось собрать Excel");
    } finally {
      setExporting(false);
    }
  }

  function exportCsv() {
    if (status !== "ready") return;
    const list = selected.size ? rows.filter((r) => selected.has(r.id)) : rows;
    const stamp = new Date().toISOString().slice(0, 10);
    downloadCsvRows(`calculations-${stamp}.csv`, [
      ["ID", "№", "Проект", "Дата", "Клиент", "Менеджер", "Статус", "Выручка", "Расходы", "Нетто", "Доли"],
      ...list.map((r) => [
        r.id,
        r.proposalNumber,
        r.eventName,
        r.date,
        r.client,
        r.owner.name,
        r.lifecycle,
        String(r.payable),
        String(r.expensesTotal),
        String(r.netTotal),
        r.breakdown.map((b) => `${b.short}:${b.percent}`).join(";"),
      ]),
    ]);
  }

  return (
    <div className="w-full px-4 py-6 md:px-6">
      <header className="mb-8 animate-fade-up">
        <h1 className="mt-1 text-3xl font-medium tracking-tight">Калькуляции</h1>
        <p className="mt-1 max-w-3xl text-sm text-[var(--muted)]">
          Финальное распределение выручки между ШМ, ДК и NE. Суммы всегда в
          наличных (безнал пересчитывается в кэш). Доли — по владельцам
          позиций, с возможностью правки в каждой смете.
        </p>
      </header>

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <label className="block text-sm">
          <span className="text-xs text-[var(--muted)]">Период</span>
          <select
            className="field mt-1 min-w-[11rem]"
            value={period}
            onChange={(e) => setPeriod(e.target.value as ListPeriod)}
          >
            {LIST_PERIODS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        {period === "month" ? <MonthStepper value={ym} onChange={setYm} /> : null}
        <label className="block text-sm">
          <span className="text-xs text-[var(--muted)]">Менеджер</span>
          <select
            className="field mt-1 min-w-[16rem]"
            value={managerId}
            onChange={(e) => setManagerId(e.target.value)}
          >
            <option value="">Все</option>
            <option value="mine">Мои</option>
            {managers.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          <span className="text-xs text-[var(--muted)]">Статус</span>
          <select
            className="field mt-1 min-w-[12rem]"
            value={lifecycle}
            onChange={(e) => setLifecycle(e.target.value)}
          >
            <option value="settlement">Подтверждено + завершено</option>
            <option value="CONFIRMED">Подтверждено</option>
            <option value="COMPLETED">Завершено</option>
          </select>
        </label>
        <DirectoryCsvMenu
          onExport={exportCsv}
          onExportExcel={() => void exportExcel()}
          excelDisabled={status !== "ready" || selected.size === 0 || exporting}
          excelHint={
            status !== "ready"
              ? "Дождитесь загрузки списка"
              : "Отметьте калькуляции галочками"
          }
          busy={exporting}
        />
        <DirectoryIconButton
          title={
            status !== "ready"
              ? "Дождитесь загрузки списка"
              : selected.size === 0
                ? "Отметьте калькуляции галочками"
                : exporting
                  ? "Excel…"
                  : "Сводная Excel по выбранным"
          }
          disabled={status !== "ready" || selected.size === 0 || exporting}
          onClick={() => void exportExcel()}
        >
          <IconFileSpreadsheet size={ICON_SIZE.bar} />
        </DirectoryIconButton>
      </div>
      {exportHint ? (
        <p className="mb-3 text-sm text-[var(--danger)]">{exportHint}</p>
      ) : null}

      {status === "ready" && periodLabel ? (
        <p className="mb-4 text-sm text-[var(--muted)]">{periodLabel}</p>
      ) : null}

      {status === "error" ? (
        <p className="mb-4 text-sm text-[var(--danger)]">{CALC_LOAD_ERROR}</p>
      ) : null}

      <div
        className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
        aria-busy={status === "loading"}
      >
        {summaryCards.map((card) => {
          const shown = calculationSummaryValue(status, card.amount, formatMoney);
          return (
            <SummaryCard
              key={card.label}
              label={card.label}
              pending={shown.pending}
              value={shown.value}
              muted={status === "error"}
              accent={card.accent && status === "ready"}
            />
          );
        })}
      </div>

      {status === "loading" && <p className="text-[var(--muted)]">Загрузка…</p>}

      {status === "ready" && (
        <Card>
          {rows.length === 0 ? (
            <EmptyState
              title="Нет проектов"
              description="Под выбранные период и фильтры сметы не найдены"
            />
          ) : (
            <>
            <div className="md:hidden">
              <label className="flex items-center gap-2 border-b border-[var(--line)] px-3 py-2 text-caption text-[var(--muted)]">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={toggleAll}
                  aria-label="Выбрать все"
                />
                Выбрать все
              </label>
              <DataCards
                className="p-2"
                items={mobileCards}
                selectedIds={selected}
                onToggleSelect={toggleOne}
              />
            </div>
            <TableColumns tableId="calculations" className="data-table-shell hidden overflow-x-auto md:block">
              <table className="data-table data-table--editable w-full min-w-[960px] text-left text-sm">
                <thead className="bg-[var(--table-head)] text-caption text-[var(--muted)] font-medium">
                  <tr>
                    <th className="w-10 px-3 py-2 text-left">
                      <input
                        type="checkbox"
                        checked={allSelected}
                        onChange={toggleAll}
                        aria-label="Выбрать все"
                      />
                    </th>
                    <SortableTh
                      label="№"
                      sortKey="number"
                      state={sort}
                      onSort={onSort}
                      className="w-px whitespace-nowrap px-4 py-3"
                    />
                    <SortableTh
                      label="Мероприятие"
                      sortKey="event"
                      state={sort}
                      onSort={onSort}
                      className="px-4 py-3"
                    />
                    <SortableTh
                      label="Дата"
                      sortKey="date"
                      state={sort}
                      onSort={onSort}
                      className="px-4 py-3"
                    />
                    <SortableTh
                      label="Создан"
                      sortKey="created"
                      state={sort}
                      onSort={onSort}
                      className="px-4 py-3"
                    />
                    <SortableTh
                      label="Менеджер"
                      sortKey="manager"
                      state={sort}
                      onSort={onSort}
                      className="px-4 py-3"
                    />
                    <SortableTh
                      label="Статус"
                      sortKey="lifecycle"
                      state={sort}
                      onSort={onSort}
                      className="px-4 py-3"
                    />
                    <SortableTh
                      label="Выручка"
                      sortKey="revenue"
                      state={sort}
                      onSort={onSort}
                      className="px-4 py-3"
                    />
                    <SortableTh
                      label="Расходы"
                      sortKey="expenses"
                      state={sort}
                      onSort={onSort}
                      className="px-4 py-3"
                    />
                    <SortableTh
                      label="Доли"
                      sortKey="shares"
                      state={sort}
                      onSort={onSort}
                      className="px-4 py-3"
                    />
                    <SortableTh
                      label="Нетто"
                      sortKey="net"
                      state={sort}
                      onSort={onSort}
                      className="px-4 py-3"
                    />
                  </tr>
                </thead>
                <tbody>
                  {sorted.map((r) => (
                    <tr
                      key={r.id}
                      className={`border-t border-[var(--line)] transition-colors hover:bg-subtle ${
                        selected.has(r.id) ? "bg-[var(--selected)]/40" : ""
                      }`}
                    >
                      <td className="px-3 py-2 text-left">
                        <RowCheckbox
                          checked={selected.has(r.id)}
                          label={`Выбрать №${r.proposalNumber}`}
                          onToggle={(shiftKey) => toggleOne(r.id, shiftKey)}
                        />
                      </td>
                      <td data-col="number" className="px-4 py-3 whitespace-nowrap tabular-nums">
                        <Link
                          href={`/calculations/${r.id}`}
                          className="font-medium text-[var(--accent-deep)] hover:underline"
                        >
                          № {r.proposalNumber}
                        </Link>
                      </td>
                      <td data-col="event" className="px-4 py-3">
                        <Link
                          href={`/calculations/${r.id}`}
                          className="text-[var(--ink)] hover:text-[var(--accent)] hover:underline"
                        >
                          {r.eventName || "Без названия"}
                        </Link>
                        <div className="text-xs text-[var(--muted)]">
                          {r.client || "—"}
                          {r.sharesCustom ? " · доли вручную" : ""}
                          {r.expensesCount > 0
                            ? ` · расходов: ${r.expensesCount}`
                            : ""}
                        </div>
                      </td>
                      <td data-col="date" className="px-4 py-3 whitespace-nowrap">
                        {r.date || "—"}
                      </td>
                      <td data-col="created" className="px-4 py-3 whitespace-nowrap tabular-nums">
                        {formatIsoRuDate(r.createdAt)}
                      </td>
                      <td data-col="manager" className="px-4 py-3">{r.owner.name}</td>
                      <td data-col="lifecycle" className="px-4 py-3">
                        <StatusBadge
                          status={r.lifecycle as LifecycleStatus}
                        />
                      </td>
                      <td data-col="revenue" className="px-4 py-3 text-left tabular-nums">
                        {formatMoney(r.payable)}
                      </td>
                      <td data-col="expenses" className="px-4 py-3 text-left tabular-nums">
                        {formatMoney(r.expensesTotal)}
                      </td>
                      <td data-col="shares" className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {r.breakdown.length === 0 ? (
                            <span className="text-xs text-[var(--muted)]">
                              —
                            </span>
                          ) : (
                            r.breakdown.map((b) => (
                              <span
                                key={b.company}
                                className="inline-flex items-center rounded-md bg-[var(--selected)] px-1.5 py-0.5 text-caption text-[var(--accent-deep)]"
                                title={`${b.label}: ${formatMoney(b.net)}`}
                              >
                                {b.short} {b.percent}%
                              </span>
                            ))
                          )}
                        </div>
                      </td>
                      <td data-col="net" className="px-4 py-3 text-left tabular-nums font-medium">
                        {formatMoney(r.netTotal)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableColumns>
            </>
          )}
        </Card>
      )}
    </div>
  );
}

function SummaryCard({
  label,
  value,
  accent,
  pending,
  muted,
}: {
  label: string;
  value: string;
  accent?: boolean;
  pending?: boolean;
  muted?: boolean;
}) {
  return (
    <Card className="p-5" aria-busy={pending || undefined}>
      <p className="ui-label">
        {label}
      </p>
      {pending ? (
        <Skeleton className="mt-1 h-8 w-28" />
      ) : (
        <p
          className={`mt-1 text-2xl font-medium tracking-tight tabular-nums ${
            muted
              ? "text-[var(--muted)]"
              : accent
                ? "text-[var(--accent-deep)]"
                : "text-[var(--ink)]"
          }`}
        >
          {value}
        </p>
      )}
    </Card>
  );
}
