"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { formatMoney } from "@/lib/format";
import {
  LIST_PERIODS,
  formatYearMonthLabel,
  toYearMonthParam,
  type ListPeriod,
  type YearMonth,
} from "@/lib/period";
import {
  Card,
  DataCards,
  EmptyState,
  MonthStepper,
  SortableTh,
  StatusBadge,
  TableColumns,
  useTableSort,
  type DataCardItem,
  type LifecycleStatus,
} from "@/components/ui";
import {
  DirectoryCardLink,
  DirectoryCsvMenu,
  downloadCsvRows,
} from "@/components/DirectoryToolbar";
import {
  PayrollCompositionChart,
  PayrollEventsChart,
} from "@/components/StatisticsCharts";
import {
  PAYROLL_SLICE_COLOR,
  payrollChartModel,
} from "@/lib/payroll-charts";
import {
  bothMountDuties,
  coversBothDuties,
  employeeEventPay,
  payrollGrandTotal,
} from "@/lib/payroll";
import { dateSortValue } from "@/lib/table-sort";

type Row = {
  id: string;
  pay: number;
  payMode: "SHIFT" | "HOURLY";
  hours: number | null;
  rateOverride: number | null;
  hourlyRate: number;
  shiftRate: number;
  bonus?: number;
  montageAmount?: number;
  demontageAmount?: number;
  fuelAmount?: number;
  kind?: string | null;
  onMount?: boolean | null;
  onDemount?: boolean | null;
  employeeNote?: string;
  specialty: { id: string; name: string };
  quote: {
    id: string;
    eventName: string;
    date: string;
    lifecycle: string;
    place: string;
    client: string;
  };
};

type AgencyRow = {
  id: string;
  agencyTotal: number;
  deductedTotal: number;
  incomeOnlyTotal: number;
  byCompany: Array<{
    company: string;
    short: string;
    label: string;
    agency: number;
    deductedFromFirm: boolean;
  }>;
  quote: {
    id: string;
    eventName: string;
    date: string;
    lifecycle: string;
    client: string;
    place: string;
  };
};

function payrollSortValue(r: Row, key: string) {
  switch (key) {
    case "event":
      return r.quote.eventName;
    case "date":
      return dateSortValue(r.quote.date);
    case "role":
      return r.specialty.name;
    case "payMode":
      return r.payMode;
    case "amount":
      return employeeEventPay(r);
    default:
      return null;
  }
}

function agencySortValue(r: AgencyRow, key: string) {
  switch (key) {
    case "event":
      return r.quote.eventName;
    case "date":
      return dateSortValue(r.quote.date);
    case "companies":
      return r.byCompany.map((c) => c.short).join(" ");
    case "amount":
      return r.agencyTotal;
    default:
      return null;
  }
}

type ReimbRow = {
  id: string;
  kind: "RENTAL" | "COMPENSATION" | string;
  label: string;
  amount: number;
  name: string;
  detached?: boolean;
  cancelled?: boolean;
  quote: {
    id: string;
    eventName: string;
    date: string;
    lifecycle: string;
    client?: string;
    place?: string;
  };
};

type PayrollData = {
  confirmed: Row[];
  pending: Row[];
  agencyConfirmed: AgencyRow[];
  agencyPending: AgencyRow[];
  confirmedTotal: number;
  pendingTotal: number;
  confirmedAssignmentsTotal: number;
  pendingAssignmentsTotal: number;
  confirmedMontageTotal: number;
  confirmedFuelTotal?: number;
  pendingMontageTotal: number;
  confirmedAgencyTotal: number;
  pendingAgencyTotal: number;
  confirmedRentalTotal?: number;
  confirmedCompensationTotal?: number;
  reimbursements?: ReimbRow[];
  pendingReimbursements?: ReimbRow[];
  employeeName?: string;
  monthlySalary: number;
  estimatedSalary: number;
  period: { type: ListPeriod; ym: string; label: string };
};

const SLICE_COLORS = PAYROLL_SLICE_COLOR;

function currentYm(): YearMonth {
  const n = new Date();
  return { year: n.getFullYear(), month: n.getMonth() };
}

function asLifecycle(value: string): LifecycleStatus | null {
  if (
    value === "CALCULATED" ||
    value === "CONFIRMED" ||
    value === "COMPLETED" ||
    value === "CANCELLED"
  ) {
    return value;
  }
  return null;
}

function payDetail(r: Row): string {
  const bits = [
    r.rateOverride != null
      ? `override ${formatMoney(r.rateOverride)}`
      : r.payMode === "HOURLY"
        ? `${r.hours ?? 0} ч × ${formatMoney(r.hourlyRate)}`
        : `смена ${formatMoney(r.shiftRate)}`,
  ];
  if (!bothMountDuties(r) && (r.bonus ?? 0) > 0) bits.push(`премия ${formatMoney(r.bonus!)}`);
  if ((r.montageAmount ?? 0) > 0) {
    bits.push(`монт. ${formatMoney(r.montageAmount!)}`);
  }
  if (coversBothDuties(r) && (r.demontageAmount ?? 0) > 0) {
    bits.push(`дем. ${formatMoney(r.demontageAmount!)}`);
  }
  if ((r.fuelAmount ?? 0) > 0) bits.push(`ГСМ ${formatMoney(r.fuelAmount!)}`);
  return bits.join(" · ");
}

export function PayrollView() {
  const [period, setPeriod] = useState<ListPeriod>("month");
  const [ym, setYm] = useState<YearMonth>(currentYm);
  const [data, setData] = useState<PayrollData | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError("");
      const params = new URLSearchParams({ period });
      if (period === "month") params.set("ym", toYearMonthParam(ym));
      const res = await fetch(`/api/me/payroll?${params}`);
      if (cancelled) return;
      if (!res.ok) {
        setError("Не удалось загрузить");
        setData(null);
        setLoading(false);
        return;
      }
      setData(await res.json());
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [period, ym]);

  if (loading && !data) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-10 text-[var(--muted)]">
        Загрузка…
      </div>
    );
  }

  if (!data) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-10 text-[var(--danger)]">
        {error || "Нет данных"}
      </div>
    );
  }

  return (
    <PayrollDashboard
      data={data}
      period={period}
      ym={ym}
      loading={loading}
      onPeriod={setPeriod}
      onYm={setYm}
    />
  );
}

function PayrollHistory() {
  const [items, setItems] = useState<
    Array<{
      id: string;
      kind: string;
      title: string;
      amount: number;
      at: string;
      periodYm: string;
      periodLabel: string;
      download: boolean;
    }>
  >([]);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState("");

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const res = await fetch("/api/me/payroll/history");
      if (cancelled) return;
      if (!res.ok) {
        setError("Историю выплат не удалось открыть");
        return;
      }
      const data = (await res.json()) as { items: typeof items };
      setItems(data.items ?? []);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function downloadMonth(item: (typeof items)[number]) {
    setBusyId(item.id);
    setError("");
    try {
      const params = new URLSearchParams({
        period: "month",
        ym: item.periodYm,
        format: "xlsx",
      });
      const res = await fetch(`/api/me/payroll?${params}`);
      if (!res.ok) {
        setError("Отчёт не собрался");
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `зарплата-${item.periodLabel.replace(/\s+/g, "-")}.xlsx`;
      link.click();
      URL.revokeObjectURL(url);
    } finally {
      setBusyId("");
    }
  }

  return (
    <section className="mt-3 md:mt-6">
      <h2 className="text-sm font-medium text-[var(--ink)]">История</h2>
      <p className="mt-1 text-xs text-[var(--muted)]">
        Авансы, выданная зарплата и остальные выплаты. Зарплату за месяц можно скачать отчётом.
      </p>
      {error ? <p className="mt-2 text-sm text-[var(--danger)]">{error}</p> : null}
      {items.length === 0 ? (
        <p className="mt-3 text-sm text-[var(--muted)]">Выплат пока нет</p>
      ) : (
        <ul className="mt-3 divide-y divide-[var(--line)] rounded-xl border border-[var(--line)]">
          {items.map((item) => {
            const when = new Intl.DateTimeFormat("ru-RU", {
              day: "2-digit",
              month: "short",
              year: "numeric",
            }).format(new Date(item.at));
            const body = (
              <>
                <span>
                  <span className="block text-sm">{item.title}</span>
                  <span className="text-xs text-[var(--muted)]">
                    {when}
                    {item.kind === "STAFF_MONTH" ? ` · ${item.periodLabel}` : ""}
                    {item.download ? " · скачать отчёт" : ""}
                  </span>
                </span>
                <span
                  className={`tabular-nums ${item.kind === "PENALTY" ? "text-[var(--danger)]" : ""}`}
                >
                  {item.kind === "PENALTY" ? "−" : ""}
                  {formatMoney(item.amount)}
                </span>
              </>
            );
            if (!item.download) {
              return (
                <li key={item.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
                  {body}
                </li>
              );
            }
            return (
              <li key={item.id}>
                <button
                  type="button"
                  className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left hover:bg-[var(--selected)] disabled:opacity-60"
                  disabled={busyId === item.id}
                  onClick={() => void downloadMonth(item)}
                >
                  {body}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function PayrollDashboard({
  data,
  period,
  ym,
  loading,
  onPeriod,
  onYm,
}: {
  data: PayrollData;
  period: ListPeriod;
  ym: YearMonth;
  loading: boolean;
  onPeriod: (v: ListPeriod) => void;
  onYm: (v: YearMonth | ((prev: YearMonth) => YearMonth)) => void;
}) {
  const hasAgency =
    (data.agencyConfirmed?.length ?? 0) > 0 ||
    (data.agencyPending?.length ?? 0) > 0 ||
    (data.confirmedAgencyTotal ?? 0) > 0 ||
    (data.pendingAgencyTotal ?? 0) > 0;

  const assignmentsTotal = data.confirmedAssignmentsTotal ?? 0;
  const montageTotal = data.confirmedMontageTotal ?? 0;
  const agencyTotal = data.confirmedAgencyTotal ?? 0;
  const grandTotal = payrollGrandTotal(data.monthlySalary ?? 0, data.estimatedSalary ?? 0);
  const { slices: composition, eventRows } = useMemo(
    () => payrollChartModel(data),
    [data],
  );

  const showCharts = composition.length > 0 || eventRows.length > 0;

  async function exportReport() {
    const params = new URLSearchParams({
      period,
      ym: toYearMonthParam(ym),
      format: "xlsx",
    });
    const res = await fetch(`/api/me/payroll?${params}`);
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `зарплата-${(data.period?.label ?? "период").replace(/\s+/g, "-")}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function exportCsv() {
    const stamp = new Date().toISOString().slice(0, 10);
    const rows: string[][] = [
      ["Раздел", "Мероприятие", "Дата", "Должность", "Расчёт", "Сумма"],
      ...data.confirmed.map((r) => [
        "Начисления",
        r.quote.eventName,
        r.quote.date,
        r.specialty.name,
        r.payMode === "HOURLY" ? `${r.hours ?? 0} ч` : "смена",
        String(employeeEventPay(r)),
      ]),
      ...data.pending.map((r) => [
        "Ожидаемые",
        r.quote.eventName,
        r.quote.date,
        r.specialty.name,
        r.payMode === "HOURLY" ? `${r.hours ?? 0} ч` : "смена",
        String(employeeEventPay(r)),
      ]),
      ...(data.agencyConfirmed ?? []).map((r) => [
        "Агентские",
        r.quote.eventName,
        r.quote.date,
        "",
        r.byCompany.map((c) => c.short).join(";"),
        String(r.agencyTotal),
      ]),
      ...(data.agencyPending ?? []).map((r) => [
        "Ожидаемые агентские",
        r.quote.eventName,
        r.quote.date,
        "",
        r.byCompany.map((c) => c.short).join(";"),
        String(r.agencyTotal),
      ]),
    ];
    downloadCsvRows(`payroll-${stamp}.csv`, rows);
  }

  return (
    <div className="mx-auto max-w-6xl px-3 py-3 md:px-6 md:py-6">
      <header className="mb-3 flex items-end justify-between gap-3 md:mb-6">
        <div className="min-w-0">
          <p className="hidden font-mono text-caption uppercase tracking-[0.1em] text-[var(--muted)] md:block">
            CRM
          </p>
          <h1 className="text-xl font-medium tracking-tight text-[var(--ink)] md:mt-1 md:text-[length:var(--fs-h1)] md:leading-[var(--lh-h1)]">
            Моя зарплата
          </h1>
          <p className="mt-1 hidden max-w-prose text-sm leading-relaxed text-[var(--muted)] md:block">
            Оклад, начисления по сменам, монтажные и агентские за выбранный
            период.
          </p>
        </div>
        <div className="min-w-0 shrink-0 text-right">
          <p className="hidden text-caption uppercase tracking-[0.12em] text-[var(--muted)] md:block">
            Итого
          </p>
          <p className="flex items-baseline justify-end gap-2 text-2xl font-medium tracking-tight text-[var(--accent-deep)] tabular-nums md:text-4xl">
            <span className="text-caption uppercase tracking-[0.12em] text-[var(--muted)] md:hidden">
              Итого
            </span>
            {formatMoney(grandTotal)}
          </p>
          {composition.length > 0 ? (
            <div className="hidden md:block">
              <CompositionBar parts={composition} total={grandTotal} />
            </div>
          ) : null}
        </div>
      </header>

      <div className="mb-3 flex flex-wrap items-end gap-2 md:mb-6 md:gap-3">
        <label className="block text-sm">
          <span className="text-caption text-[var(--muted)]">Период</span>
          <select
            className="field mt-1 min-w-[8.5rem]"
            value={period}
            onChange={(e) => onPeriod(e.target.value as ListPeriod)}
          >
            {LIST_PERIODS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        {period === "month" ? (
          <MonthStepper
            value={ym}
            onChange={onYm}
            labelClassName="text-caption text-[var(--muted)]"
          />
        ) : null}
        <p className="hidden pb-2 text-sm text-[var(--muted)] md:block">
          {data.period?.label ??
            (period === "month" ? formatYearMonthLabel(ym) : "")}
          {loading ? " · обновление…" : ""}
        </p>
        <div className="ml-auto flex items-center gap-2 pb-1">
          <button
            type="button"
            className="field px-3 text-sm"
            onClick={() => void exportReport()}
          >
            Скачать отчёт
          </button>
          <div className="hidden md:block">
            <DirectoryCsvMenu onExport={exportCsv} />
          </div>
        </div>
      </div>

      <div
        className={`mb-3 grid grid-cols-2 gap-2 md:mb-6 md:gap-3 ${
          hasAgency ? "lg:grid-cols-4" : "sm:grid-cols-2 lg:grid-cols-3"
        }`}
      >
        <KpiCard
          label="Оклад"
          value={data.monthlySalary}
          share={grandTotal}
          color={SLICE_COLORS.salary}
        />
        <KpiCard
          label="Подтв. / заверш."
          value={data.estimatedSalary}
          share={grandTotal}
          color={SLICE_COLORS.shifts}
          hint={[
            `смены ${formatMoney(data.confirmedAssignmentsTotal ?? 0)}`,
            (data.confirmedMontageTotal ?? 0) > 0
              ? `монт. ${formatMoney(data.confirmedMontageTotal)}`
              : null,
            (data.confirmedFuelTotal ?? 0) > 0
              ? `ГСМ ${formatMoney(data.confirmedFuelTotal ?? 0)}`
              : null,
            (data.confirmedAgencyTotal ?? 0) > 0
              ? `аг. ${formatMoney(data.confirmedAgencyTotal)}`
              : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        />
        {hasAgency && (
          <KpiCard
            label="Агентские"
            value={data.confirmedAgencyTotal ?? 0}
            share={grandTotal}
            color={SLICE_COLORS.agency}
            hint={
              (data.pendingAgencyTotal ?? 0) > 0
                ? `ожид. ${formatMoney(data.pendingAgencyTotal)}`
                : undefined
            }
          />
        )}
        {(data.confirmedRentalTotal ?? 0) > 0 && (
          <KpiCard
            label="Аренда"
            value={data.confirmedRentalTotal ?? 0}
            share={grandTotal}
            color={SLICE_COLORS.rental}
            hint="оборудование на мероприятиях"
          />
        )}
        {(data.confirmedCompensationTotal ?? 0) > 0 && (
          <KpiCard
            label="Компенсация"
            value={data.confirmedCompensationTotal ?? 0}
            share={grandTotal}
            color={SLICE_COLORS.compensation}
            hint="такси, питание и прочее"
          />
        )}
        <KpiCard
          label="Ожидается"
          value={data.pendingTotal}
          color={SLICE_COLORS.pending}
          hint="не входит в итого"
        />
      </div>

      {showCharts && (
        <Card className="mb-6 hidden p-4 md:block md:p-5">
          <div className="grid gap-6 lg:grid-cols-2 lg:items-center">
            <PayrollCompositionChart
              slices={composition.map((s) => ({
                name: s.name,
                value: s.value,
                fill: s.fill,
              }))}
            />
            {eventRows.length > 0 ? (
              <PayrollEventsChart rows={eventRows} />
            ) : (
              <p className="flex h-64 items-center justify-center text-sm text-[var(--muted)]">
                Нет начислений по мероприятиям
              </p>
            )}
          </div>
        </Card>
      )}

      <Section
        title="Начисления по сменам"
        rows={data.confirmed}
        reimbursements={data.reimbursements ?? []}
      />
      <Section
        title="Ожидаемые смены"
        rows={data.pending}
        reimbursements={data.pendingReimbursements ?? []}
        className="mt-3 md:mt-6"
      />
      {(data.reimbursements ?? []).some((r) => !r.cancelled) && (
        <ReimbSection
          title="Аренда и компенсации"
          rows={data.reimbursements ?? []}
          className="mt-3 md:mt-6"
        />
      )}

      {hasAgency && (
        <>
          <AgencySection
            title="Агентские менеджера"
            rows={data.agencyConfirmed ?? []}
            className="mt-3 md:mt-6"
          />
          {(data.agencyPending?.length ?? 0) > 0 && (
            <AgencySection
              title="Ожидаемые агентские"
              rows={data.agencyPending}
              className="mt-3 md:mt-6"
            />
          )}
        </>
      )}

      <PayrollHistory />
    </div>
  );
}

function CompositionBar({
  parts,
  total,
}: {
  parts: { name: string; value: number; css: string }[];
  total: number;
}) {
  if (total <= 0 || parts.length === 0) return null;
  return (
    <div className="mt-2 ml-auto w-full max-w-[18rem] text-left">
      <div className="flex h-1.5 overflow-hidden rounded-full bg-[var(--line)]">
        {parts.map((p) => (
          <div
            key={p.name}
            className="h-full"
            style={{
              width: `${Math.max(2, (p.value / total) * 100)}%`,
              background: p.css,
            }}
            title={`${p.name}: ${formatMoney(p.value)}`}
          />
        ))}
      </div>
      <p className="mt-1.5 text-caption leading-snug text-[var(--muted)]">
        {parts.map((p) => `${p.name} ${formatMoney(p.value)}`).join(" · ")}
      </p>
    </div>
  );
}

function KpiCard({
  label,
  value,
  share,
  color,
  hint,
}: {
  label: string;
  value: number;
  share?: number;
  color: string;
  hint?: string;
}) {
  const pct =
    share && share > 0 ? Math.round((value / share) * 100) : null;
  return (
    <Card className="p-3 md:p-5">
      <p className="text-caption uppercase tracking-[0.12em] text-[var(--muted)] md:text-xs md:tracking-[0.15em]">
        {label}
      </p>
      <p className="mt-0.5 text-xl font-medium tracking-tight tabular-nums md:mt-1 md:text-3xl">
        {formatMoney(value)}
      </p>
      {pct != null && (
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-[var(--line)] md:mt-3">
          <div
            className="h-full rounded-full"
            style={{ width: `${Math.min(100, pct)}%`, background: color }}
          />
        </div>
      )}
      {hint && (
        <p className="mt-1 line-clamp-2 text-caption text-[var(--muted)] md:mt-1.5">
          {hint}
        </p>
      )}
    </Card>
  );
}

function Section({
  title,
  rows,
  reimbursements = [],
  className = "",
}: {
  title: string;
  rows: Row[];
  reimbursements?: ReimbRow[];
  className?: string;
}) {
  const { sorted, sort, onSort } = useTableSort(rows, payrollSortValue);
  const cards: DataCardItem[] = sorted.map((r) => {
    const life = asLifecycle(r.quote.lifecycle);
    return {
      id: r.id,
      title: r.quote.eventName || "Без названия",
      subtitle: [r.quote.date || "—", r.specialty.name]
        .filter(Boolean)
        .join(" · "),
      href: `/quotes/${r.quote.id}`,
      trailing: (
        <span className="font-medium tabular-nums">
          {formatMoney(employeeEventPay(r))}
        </span>
      ),
      fields: [
        ...(life
          ? [{ label: "Статус", value: <StatusBadge status={life} /> }]
          : []),
        { label: "Расчёт", value: payDetail(r), block: true },
      ],
    };
  });
  return (
    <section
      className={`rounded-xl border border-[var(--line)] bg-[var(--panel)] ${className}`}
    >
      <div className="flex items-baseline justify-between gap-3 border-b border-[var(--line)] px-3 py-2 md:px-4 md:py-3">
        <h2 className="font-display text-base md:text-lg">{title}</h2>
        {rows.length > 0 && (
          <p className="text-sm tabular-nums text-[var(--muted)]">
            {formatMoney(
              rows.reduce((s, r) => s + employeeEventPay(r), 0),
            )}
          </p>
        )}
      </div>
      {rows.length === 0 ? (
        <EmptyState
          className="py-6 md:py-16"
          title="Нет назначений"
          description="За этот период смены не начислялись."
        />
      ) : (
        <>
          <DataCards className="p-2 md:hidden" items={cards} />
          <TableColumns
            tableId="payroll.assignments"
            className="data-table-shell hidden overflow-x-auto md:block"
          >
            <table className="data-table w-full min-w-[600px] text-sm">
            <thead className="bg-[var(--table-head)] text-xs uppercase text-[var(--muted)]">
              <tr>
                <SortableTh
                  label="Мероприятие"
                  sortKey="event"
                  state={sort}
                  onSort={onSort}
                  className="px-4 py-2"
                />
                <SortableTh
                  label="Дата"
                  sortKey="date"
                  state={sort}
                  onSort={onSort}
                  className="px-3 py-2"
                />
                <SortableTh
                  label="Должность"
                  sortKey="role"
                  state={sort}
                  onSort={onSort}
                  className="px-3 py-2"
                />
                <SortableTh
                  label="Расчёт"
                  sortKey="payMode"
                  state={sort}
                  onSort={onSort}
                  className="px-3 py-2"
                />
                <SortableTh
                  label="Сумма"
                  sortKey="amount"
                  state={sort}
                  onSort={onSort}
                  className="px-3 py-2"
                  align="right"
                />
                <th className="w-12 px-3 py-2 text-left" />
              </tr>
            </thead>
            <tbody>
              {sorted.map((r) => {
                const life = asLifecycle(r.quote.lifecycle);
                return (
                  <tr
                    key={r.id}
                    className="border-t border-[var(--line)] hover:bg-[var(--header-hover)]"
                  >
                    <td data-col="event" className="px-4 py-2.5">
                      <Link
                        href={`/quotes/${r.quote.id}`}
                        className="text-[var(--accent)] hover:underline"
                      >
                        {r.quote.eventName || "Без названия"}
                      </Link>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                        {life && <StatusBadge status={life} />}
                        {r.quote.client ? (
                          <span className="text-xs text-[var(--muted)]">
                            {r.quote.client}
                          </span>
                        ) : null}
                      </div>
                      {r.employeeNote ? (
                        <p className="mt-1 max-w-md text-xs text-[var(--muted)]">
                          {r.employeeNote}
                        </p>
                      ) : null}
                      {reimbursements
                        .filter((x) => x.quote.id === r.quote.id && !x.cancelled)
                        .map((x) => (
                          <p
                            key={x.id}
                            className="mt-0.5 text-xs font-medium text-success"
                          >
                            +{formatMoney(x.amount)} · {x.label}
                          </p>
                        ))}
                    </td>
                    <td data-col="date" className="px-3 py-2.5 tabular-nums">
                      {r.quote.date || "—"}
                    </td>
                    <td data-col="role" className="px-3 py-2.5">{r.specialty.name}</td>
                    <td data-col="payMode" className="px-3 py-2.5 text-[var(--muted)]">
                      {r.rateOverride != null
                        ? `override ${formatMoney(r.rateOverride)}`
                        : r.payMode === "HOURLY"
                          ? `${r.hours ?? 0} ч × ${formatMoney(r.hourlyRate)}`
                          : `смена ${formatMoney(r.shiftRate)}`}
                      {!bothMountDuties(r) && (r.bonus ?? 0) > 0 &&
                        ` + премия ${formatMoney(r.bonus!)}`}
                      {(r.montageAmount ?? 0) > 0 &&
                        ` · монт. ${formatMoney(r.montageAmount!)}`}
                      {coversBothDuties(r) && (r.demontageAmount ?? 0) > 0 &&
                        ` · дем. ${formatMoney(r.demontageAmount!)}`}
                      {(r.fuelAmount ?? 0) > 0 &&
                        ` · ГСМ ${formatMoney(r.fuelAmount!)}`}
                    </td>
                    <td data-col="amount" className="px-3 py-2.5 text-right font-medium tabular-nums">
                      {formatMoney(employeeEventPay(r))}
                    </td>
                    <td className="px-3 py-2.5 text-left">
                      <DirectoryCardLink href={`/quotes/${r.quote.id}`} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableColumns>
        </>
      )}
    </section>
  );
}

function ReimbSection({
  title,
  rows,
  className = "",
}: {
  title: string;
  rows: ReimbRow[];
  className?: string;
}) {
  const payable = rows.filter((r) => !r.cancelled);
  const rental = payable.filter((r) => r.kind === "RENTAL");
  const compensation = payable.filter((r) => r.kind !== "RENTAL");
  return (
    <section
      className={`rounded-xl border border-[var(--line)] bg-[var(--panel)] ${className}`}
    >
      <div className="border-b border-[var(--line)] px-4 py-3">
        <h2 className="font-display text-base md:text-lg">{title}</h2>
      </div>
      <div className="divide-y divide-[var(--line)]">
        {rental.length > 0 && (
          <ReimbList heading="Аренда" rows={rental} />
        )}
        {compensation.length > 0 && (
          <ReimbList heading="Компенсация расходов" rows={compensation} />
        )}
      </div>
    </section>
  );
}

function ReimbList({ heading, rows }: { heading: string; rows: ReimbRow[] }) {
  return (
    <div className="px-4 py-3">
      <p className="text-caption uppercase tracking-wider text-[var(--muted)]">
        {heading}
      </p>
      <ul className="mt-2 space-y-1.5">
        {rows.map((r) => (
          <li
            key={r.id}
            className={`flex items-baseline justify-between gap-3 text-sm ${
              r.detached
                ? "-mx-1 rounded-md border border-dashed border-[var(--warning)] px-2 py-1.5"
                : ""
            }`}
          >
            <span>
              {r.detached ? (
                <span className="text-[var(--warning)]">Вне учёта</span>
              ) : (
                r.quote.eventName || "Без названия"
              )}
              <span className="text-[var(--muted)]">
                {" "}
                · {r.quote.date || "—"} · {r.name}
              </span>
            </span>
            <span className="font-medium tabular-nums text-success">
              +{formatMoney(r.amount)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function AgencySection({
  title,
  rows,
  className = "",
}: {
  title: string;
  rows: AgencyRow[];
  className?: string;
}) {
  const { sorted, sort, onSort } = useTableSort(rows, agencySortValue);
  const cards: DataCardItem[] = sorted.map((r) => {
    const life = asLifecycle(r.quote.lifecycle);
    return {
      id: r.id,
      title: r.quote.eventName || "Без названия",
      subtitle: r.quote.date || "—",
      href: `/calculations/${r.quote.id}`,
      trailing: (
        <span className="font-medium tabular-nums">
          {formatMoney(r.agencyTotal)}
        </span>
      ),
      fields: [
        ...(life
          ? [{ label: "Статус", value: <StatusBadge status={life} /> }]
          : []),
        {
          label: "По фирмам",
          value:
            r.byCompany
              .filter((c) => c.agency > 0)
              .map((c) => `${c.short} ${formatMoney(c.agency)}`)
              .join(" · ") || "—",
          block: true,
        },
      ],
    };
  });
  return (
    <section
      className={`rounded-xl border border-[var(--line)] bg-[var(--panel)] ${className}`}
    >
      <div className="flex items-baseline justify-between gap-3 border-b border-[var(--line)] px-3 py-2 md:px-4 md:py-3">
        <h2 className="font-display text-base md:text-lg">{title}</h2>
        {rows.length > 0 && (
          <p className="text-sm tabular-nums text-[var(--muted)]">
            {formatMoney(rows.reduce((s, r) => s + r.agencyTotal, 0))}
          </p>
        )}
      </div>
      {rows.length === 0 ? (
        <EmptyState
          className="py-6 md:py-16"
          title="Нет агентских за период"
          description="Комиссия появится по вашим подтверждённым проектам."
        />
      ) : (
        <>
          <DataCards className="p-2 md:hidden" items={cards} />
          <TableColumns
            tableId="payroll.agency"
            className="data-table-shell hidden overflow-x-auto md:block"
          >
          <table className="data-table w-full min-w-[560px] text-sm">
            <thead className="bg-[var(--table-head)] text-xs uppercase text-[var(--muted)]">
              <tr>
                <SortableTh
                  label="Мероприятие"
                  sortKey="event"
                  state={sort}
                  onSort={onSort}
                  className="px-4 py-2"
                />
                <SortableTh
                  label="Дата"
                  sortKey="date"
                  state={sort}
                  onSort={onSort}
                  className="px-3 py-2"
                />
                <SortableTh
                  label="По фирмам"
                  sortKey="companies"
                  state={sort}
                  onSort={onSort}
                  className="px-3 py-2"
                />
                <SortableTh
                  label="Агентские 5%"
                  sortKey="amount"
                  state={sort}
                  onSort={onSort}
                  className="px-3 py-2"
                  align="right"
                />
                <th className="w-12 px-3 py-2 text-left" />
              </tr>
            </thead>
            <tbody>
              {sorted.map((r) => {
                const life = asLifecycle(r.quote.lifecycle);
                return (
                  <tr
                    key={r.id}
                    className="border-t border-[var(--line)] hover:bg-[var(--header-hover)]"
                  >
                    <td data-col="event" className="px-4 py-2.5">
                      <Link
                        href={`/calculations/${r.quote.id}`}
                        className="text-[var(--accent)] hover:underline"
                      >
                        {r.quote.eventName || "Без названия"}
                      </Link>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                        {life && <StatusBadge status={life} />}
                        {r.quote.client ? (
                          <span className="text-xs text-[var(--muted)]">
                            {r.quote.client}
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td data-col="date" className="px-3 py-2.5 tabular-nums">
                      {r.quote.date || "—"}
                    </td>
                    <td data-col="companies" className="px-3 py-2.5 text-[var(--muted)]">
                      {r.byCompany
                        .filter((c) => c.agency > 0)
                        .map((c) => `${c.short} ${formatMoney(c.agency)}`)
                        .join(" · ") || "—"}
                    </td>
                    <td data-col="amount" className="px-3 py-2.5 text-right font-medium tabular-nums">
                      {formatMoney(r.agencyTotal)}
                    </td>
                    <td className="px-3 py-2.5 text-left">
                      <DirectoryCardLink href={`/calculations/${r.quote.id}`} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableColumns>
        </>
      )}
    </section>
  );
}
