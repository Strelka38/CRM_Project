"use client";

import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatMoney } from "@/lib/format";
import { payrollShiftBucket, quoteEventEndDay } from "@/lib/payroll";
import { irkutskDayKey } from "@/lib/timesheet-list";
import { OWNER_FILL } from "@/lib/event-color";
import { useTheme } from "@/components/ThemeProvider";
import { useIsClient } from "@/components/ui/useIsClient";

const CHART_TOKENS = {
  revenue: "--accent",
  labor: "--accent-deep",
  profit: "--lifecycle-completed",
  paid: "--success",
  unpaid: "--warning",
  pending: "--muted",
  confirmed: "--accent",
  ink: "--ink",
  muted: "--muted",
  line: "--line",
  panel: "--panel",
  danger: "--danger",
} as const;

type ChartColors = Record<keyof typeof CHART_TOKENS, string>;

/* recharts пишет цвет в атрибуты SVG, где var() не работает, поэтому
   токены читаем из вычисленных стилей. На сервере графики не рисуются. */
function readChartColors(): ChartColors {
  const out = {} as ChartColors;
  const s =
    typeof window === "undefined" ? null : getComputedStyle(document.documentElement);
  for (const key of Object.keys(CHART_TOKENS) as (keyof ChartColors)[]) {
    out[key] = s?.getPropertyValue(CHART_TOKENS[key]).trim() || "currentColor";
  }
  return out;
}

function useChartColors() {
  const { theme } = useTheme();
  const isClient = useIsClient();
  const [cache, setCache] = useState<{ key: string; colors: ChartColors } | null>(
    null,
  );
  const key = isClient ? theme : "server";
  if (cache?.key === key) return cache.colors;
  const colors = readChartColors();
  setCache({ key, colors });
  return colors;
}

function moneyTick(value: number) {
  if (Math.abs(value) >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(1)} млн`;
  }
  if (Math.abs(value) >= 1_000) {
    return `${Math.round(value / 1_000)} тыс`;
  }
  return String(Math.round(value));
}

function shortLabel(text: string, max = 18) {
  const t = text.trim() || "—";
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

function MoneyTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: { name: string; value: number; color: string }[];
  label?: string;
}) {
  const colors = useChartColors();
  if (!active || !payload?.length) return null;
  return (
    <div
      style={{
        background: colors.panel,
        border: `1px solid ${colors.line}`,
        borderRadius: 8,
        fontSize: 12,
        color: colors.ink,
        boxShadow: "var(--shadow-overlay)",
      }}
      className="px-3 py-2"
    >
      {label && (
        <p className="mb-1 font-medium text-[var(--ink)]">{label}</p>
      )}
      {payload.map((entry) => (
        <p key={entry.name} style={{ color: entry.color }} className="tabular-nums">
          {entry.name}: {formatMoney(entry.value)}
        </p>
      ))}
    </div>
  );
}

export function ProfitStructureChart({
  revenue,
  laborCost,
  profit,
  paidRevenue,
}: {
  revenue: number;
  laborCost: number;
  profit: number;
  paidRevenue: number;
}) {

  const COLORS = useChartColors();
  const summary = [
    { name: "Выручка", value: revenue, fill: COLORS.revenue },
    { name: "Затраты ЗП", value: laborCost, fill: COLORS.labor },
    { name: "Прибыль", value: profit, fill: profit >= 0 ? COLORS.profit : COLORS.danger },
  ];

  const unpaid = Math.max(0, revenue - paidRevenue);
  const payment = [
    { name: "Оплачено", value: paidRevenue, fill: COLORS.paid },
    { name: "Не оплачено", value: unpaid, fill: COLORS.unpaid },
  ].filter((d) => d.value > 0);

  const hasSummary = summary.some((d) => d.value !== 0);
  const hasPayment = payment.length > 0;

  if (!hasSummary && !hasPayment) {
    return (
      <p className="px-4 py-10 text-center text-sm text-[var(--muted)]">
        Нет данных для графика
      </p>
    );
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="h-64 min-h-[16rem] w-full">
        <p className="ui-label mb-2 px-1">
          Структура периода
        </p>
        <ResponsiveContainer width="100%" height="90%">
          <BarChart data={summary} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={COLORS.line} vertical={false} />
            <XAxis
              dataKey="name"
              tick={{ fill: COLORS.muted, fontSize: 12 }}
              axisLine={{ stroke: COLORS.line }}
              tickLine={false}
            />
            <YAxis
              tickFormatter={moneyTick}
              tick={{ fill: COLORS.muted, fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              width={56}
            />
            <Tooltip content={<MoneyTooltip />} cursor={{ fill: "rgba(0,158,227,0.06)" }} />
            <Bar dataKey="value" name="Сумма" radius={[6, 6, 0, 0]} maxBarSize={56}>
              {summary.map((entry) => (
                <Cell key={entry.name} fill={entry.fill} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="h-64 min-h-[16rem] w-full">
        <p className="ui-label mb-2 px-1">
          Оплата выручки
        </p>
        {hasPayment ? (
          <ResponsiveContainer width="100%" height="90%">
            <PieChart>
              <Pie
                data={payment}
                dataKey="value"
                nameKey="name"
                cx="50%"
                cy="48%"
                innerRadius={52}
                outerRadius={78}
                paddingAngle={2}
                stroke="none"
              >
                {payment.map((entry) => (
                  <Cell key={entry.name} fill={entry.fill} />
                ))}
              </Pie>
              <Tooltip content={<MoneyTooltip />} />
              <Legend
                verticalAlign="bottom"
                height={28}
                formatter={(value) => (
                  <span className="text-xs text-[var(--muted)]">{value}</span>
                )}
              />
            </PieChart>
          </ResponsiveContainer>
        ) : (
          <p className="flex h-[90%] items-center justify-center text-sm text-[var(--muted)]">
            Нет выручки за период
          </p>
        )}
      </div>
    </div>
  );
}

export function ProjectsBarChart({
  projects,
}: {
  projects: {
    id: string;
    eventName: string;
    proposalNumber: string;
    revenue: number;
    laborCost: number;
    profit: number;
  }[];
}) {

  const COLORS = useChartColors();
  if (projects.length === 0) return null;

  const data = [...projects]
    .reverse()
    .slice(-12)
    .map((p) => ({
      name: shortLabel(p.eventName || `КП №${p.proposalNumber}`, 16),
      fullName: p.eventName || `КП №${p.proposalNumber}`,
      Выручка: Math.round(p.revenue),
      ЗП: Math.round(p.laborCost),
      Прибыль: Math.round(p.profit),
    }));

  return (
    <div className="h-72 w-full">
      <p className="ui-label mb-2 px-1">
        По проектам{projects.length > 12 ? " (последние 12)" : ""}
      </p>
      <ResponsiveContainer width="100%" height="90%">
        <BarChart
          data={data}
          margin={{ top: 8, right: 8, left: 0, bottom: 4 }}
        >
          <CartesianGrid strokeDasharray="3 3" stroke={COLORS.line} vertical={false} />
          <XAxis
            dataKey="name"
            tick={{ fill: COLORS.muted, fontSize: 11 }}
            axisLine={{ stroke: COLORS.line }}
            tickLine={false}
            interval={0}
            angle={data.length > 6 ? -25 : 0}
            textAnchor={data.length > 6 ? "end" : "middle"}
            height={data.length > 6 ? 56 : 28}
          />
          <YAxis
            tickFormatter={moneyTick}
            tick={{ fill: COLORS.muted, fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            width={56}
          />
          <Tooltip
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const full = (payload[0]?.payload as { fullName?: string })?.fullName;
              return (
                <MoneyTooltip
                  active={active}
                  label={full}
                  payload={payload.map((p) => ({
                    name: String(p.name),
                    value: Number(p.value),
                    color: String(p.color),
                  }))}
                />
              );
            }}
            cursor={{ fill: "rgba(0,158,227,0.06)" }}
          />
          <Legend
            formatter={(value) => (
              <span className="text-xs text-[var(--muted)]">{value}</span>
            )}
          />
          <Bar dataKey="Выручка" fill={COLORS.revenue} radius={[4, 4, 0, 0]} maxBarSize={28} />
          <Bar dataKey="ЗП" fill={COLORS.labor} radius={[4, 4, 0, 0]} maxBarSize={28} />
          <Bar dataKey="Прибыль" fill={COLORS.profit} radius={[4, 4, 0, 0]} maxBarSize={28} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function EmployeesPayrollChart({
  employees,
  onSelect,
}: {
  employees: {
    userId: string;
    name: string;
    confirmed: number;
    pending: number;
  }[];
  onSelect?: (userId: string) => void;
}) {

  const COLORS = useChartColors();
  if (employees.length === 0) return null;

  const data = [...employees]
    .sort((a, b) => b.confirmed + b.pending - (a.confirmed + a.pending))
    .map((e) => ({
      userId: e.userId,
      name: shortLabel(e.name, 14),
      fullName: e.name,
      Подтверждено: Math.round(e.confirmed),
      Ожидается: Math.round(e.pending),
    }));

  const height = Math.max(220, data.length * 36 + 48);

  return (
    <div className="w-full" style={{ height }}>
      <p className="ui-label mb-2 px-1">
        Начисления по сотрудникам
      </p>
      <ResponsiveContainer width="100%" height="90%">
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: 4, right: 16, left: 4, bottom: 4 }}
        >
          <CartesianGrid strokeDasharray="3 3" stroke={COLORS.line} horizontal={false} />
          <XAxis
            type="number"
            tickFormatter={moneyTick}
            tick={{ fill: COLORS.muted, fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            type="category"
            dataKey="name"
            width={88}
            tick={{ fill: COLORS.muted, fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const full = (payload[0]?.payload as { fullName?: string })?.fullName;
              return (
                <MoneyTooltip
                  active={active}
                  label={full}
                  payload={payload.map((p) => ({
                    name: String(p.name),
                    value: Number(p.value),
                    color: String(p.color),
                  }))}
                />
              );
            }}
            cursor={{ fill: "rgba(0,158,227,0.06)" }}
          />
          <Legend
            formatter={(value) => (
              <span className="text-xs text-[var(--muted)]">{value}</span>
            )}
          />
          <Bar
            dataKey="Подтверждено"
            stackId="pay"
            fill={COLORS.confirmed}
            radius={[0, 0, 0, 0]}
            maxBarSize={22}
            cursor={onSelect ? "pointer" : undefined}
            onClick={(entry) => {
              const id = (entry as { payload?: { userId?: string } }).payload
                ?.userId;
              if (id && onSelect) onSelect(id);
            }}
          />
          <Bar
            dataKey="Ожидается"
            stackId="pay"
            fill={COLORS.pending}
            radius={[0, 4, 4, 0]}
            maxBarSize={22}
            cursor={onSelect ? "pointer" : undefined}
            onClick={(entry) => {
              const id = (entry as { payload?: { userId?: string } }).payload
                ?.userId;
              if (id && onSelect) onSelect(id);
            }}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function CountTooltip({
  active,
  payload,
  label,
  unit = "смен",
}: {
  active?: boolean;
  payload?: { name: string; value: number; color: string }[];
  label?: string;
  unit?: string;
}) {
  const colors = useChartColors();
  if (!active || !payload?.length) return null;
  return (
    <div
      style={{
        background: colors.panel,
        border: `1px solid ${colors.line}`,
        borderRadius: 8,
        fontSize: 12,
        color: colors.ink,
        boxShadow: "var(--shadow-overlay)",
      }}
      className="px-3 py-2"
    >
      {label && (
        <p className="mb-1 font-medium text-[var(--ink)]">{label}</p>
      )}
      {payload.map((entry) => (
        <p key={entry.name} style={{ color: entry.color }} className="tabular-nums">
          {entry.name}: {entry.value} {unit}
        </p>
      ))}
    </div>
  );
}

export function EmployeesShiftsChart({
  employees,
  onSelect,
}: {
  employees: {
    userId: string;
    name: string;
    confirmedShifts: number;
    pendingShifts: number;
  }[];
  onSelect?: (userId: string) => void;
}) {
  const COLORS = useChartColors();
  if (employees.length === 0) return null;

  const data = [...employees]
    .sort(
      (a, b) =>
        b.confirmedShifts +
        b.pendingShifts -
        (a.confirmedShifts + a.pendingShifts),
    )
    .map((e) => ({
      userId: e.userId,
      name: shortLabel(e.name, 14),
      fullName: e.name,
      Подтверждено: e.confirmedShifts,
      Ожидается: e.pendingShifts,
    }));

  const height = Math.max(220, data.length * 36 + 48);

  return (
    <div className="w-full" style={{ height }}>
      <p className="ui-label mb-2 px-1">
        Смены по сотрудникам
      </p>
      <ResponsiveContainer width="100%" height="90%">
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: 4, right: 16, left: 4, bottom: 4 }}
        >
          <CartesianGrid strokeDasharray="3 3" stroke={COLORS.line} horizontal={false} />
          <XAxis
            type="number"
            allowDecimals={false}
            tick={{ fill: COLORS.muted, fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            type="category"
            dataKey="name"
            width={88}
            tick={{ fill: COLORS.muted, fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const full = (payload[0]?.payload as { fullName?: string })
                ?.fullName;
              return (
                <CountTooltip
                  active={active}
                  label={full}
                  payload={payload.map((p) => ({
                    name: String(p.name),
                    value: Number(p.value),
                    color: String(p.color),
                  }))}
                />
              );
            }}
            cursor={{ fill: "rgba(0,158,227,0.06)" }}
          />
          <Legend
            formatter={(value) => (
              <span className="text-xs text-[var(--muted)]">{value}</span>
            )}
          />
          <Bar
            dataKey="Подтверждено"
            stackId="shifts"
            fill={COLORS.confirmed}
            maxBarSize={22}
            cursor={onSelect ? "pointer" : undefined}
            onClick={(entry) => {
              const id = (entry as { payload?: { userId?: string } }).payload
                ?.userId;
              if (id && onSelect) onSelect(id);
            }}
          />
          <Bar
            dataKey="Ожидается"
            stackId="shifts"
            fill={COLORS.pending}
            radius={[0, 4, 4, 0]}
            maxBarSize={22}
            cursor={onSelect ? "pointer" : undefined}
            onClick={(entry) => {
              const id = (entry as { payload?: { userId?: string } }).payload
                ?.userId;
              if (id && onSelect) onSelect(id);
            }}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function EmployeeShiftsDetailChart({
  rows,
}: {
  rows: {
    id: string;
    specialty: { name: string };
    quote: {
      eventName: string;
      proposalNumber: string;
      lifecycle: string;
      date?: string | null;
      eventDate?: Date | string | null;
      durationDays?: number | null;
    };
  }[];
}) {
  const COLORS = useChartColors();
  if (rows.length === 0) return null;

  const data = [...rows]
    .reverse()
    .slice(-15)
    .map((r) => ({
      name: shortLabel(r.quote.eventName || `КП №${r.quote.proposalNumber}`, 14),
      fullName: `${r.quote.eventName || `КП №${r.quote.proposalNumber}`}, ${r.specialty.name}`,
      Смены: 1,
      fill:
        payrollShiftBucket(
          r.quote.lifecycle,
          quoteEventEndDay(r.quote),
          irkutskDayKey(new Date()),
        ) === "accrued"
          ? COLORS.confirmed
          : COLORS.pending,
    }));

  return (
    <div className="h-64 w-full">
      <p className="ui-label mb-2 px-1">
        Выезды по мероприятиям{rows.length > 15 ? " (последние 15)" : ""}
      </p>
      <ResponsiveContainer width="100%" height="90%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={COLORS.line} vertical={false} />
          <XAxis
            dataKey="name"
            tick={{ fill: COLORS.muted, fontSize: 11 }}
            axisLine={{ stroke: COLORS.line }}
            tickLine={false}
            interval={0}
            angle={data.length > 5 ? -25 : 0}
            textAnchor={data.length > 5 ? "end" : "middle"}
            height={data.length > 5 ? 56 : 28}
          />
          <YAxis
            allowDecimals={false}
            tick={{ fill: COLORS.muted, fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            width={32}
          />
          <Tooltip
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const full = (payload[0]?.payload as { fullName?: string })
                ?.fullName;
              return (
                <CountTooltip
                  active={active}
                  label={full}
                  unit=""
                  payload={payload.map((p) => ({
                    name: String(p.name),
                    value: Number(p.value),
                    color: String(p.color ?? COLORS.confirmed),
                  }))}
                />
              );
            }}
            cursor={{ fill: "rgba(0,158,227,0.06)" }}
          />
          <Bar dataKey="Смены" radius={[6, 6, 0, 0]} maxBarSize={40}>
            {data.map((entry) => (
              <Cell key={entry.name + entry.fullName} fill={entry.fill} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function CompaniesProfitChart({
  companies,
}: {
  companies: {
    company: string;
    short: string;
    label: string;
    revenue: number;
    expenses: number;
    laborCost: number;
    profit: number;
  }[];
}) {

  const COLORS = useChartColors();
  const hasData = companies.some(
    (c) => c.revenue || c.expenses || c.laborCost || c.profit,
  );
  if (!hasData) {
    return (
      <p className="px-4 py-10 text-center text-sm text-[var(--muted)]">
        Нет данных по фирмам за период
      </p>
    );
  }

  const bars = companies.map((c) => ({
    name: c.short,
    fullName: c.label,
    Выручка: c.revenue,
    "Доп. расходы": c.expenses,
    ЗП: c.laborCost,
    Прибыль: c.profit,
  }));

  const pie = companies
    .filter((c) => c.revenue > 0)
    .map((c) => ({
      name: c.short,
      value: c.revenue,
      fill: OWNER_FILL[c.company as keyof typeof OWNER_FILL] ?? COLORS.revenue,
    }));

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="h-72 w-full">
        <p className="ui-label mb-2 px-1">
          Доходность по фирмам
        </p>
        <ResponsiveContainer width="100%" height="90%">
          <BarChart data={bars} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={COLORS.line} vertical={false} />
            <XAxis
              dataKey="name"
              tick={{ fill: COLORS.muted, fontSize: 12 }}
              axisLine={{ stroke: COLORS.line }}
              tickLine={false}
            />
            <YAxis
              tickFormatter={moneyTick}
              tick={{ fill: COLORS.muted, fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              width={56}
            />
            <Tooltip
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const full = (payload[0]?.payload as { fullName?: string })
                  ?.fullName;
                return (
                  <MoneyTooltip
                    active={active}
                    label={full}
                    payload={payload.map((p) => ({
                      name: String(p.name),
                      value: Number(p.value),
                      color: String(p.color),
                    }))}
                  />
                );
              }}
              cursor={{ fill: "rgba(0,158,227,0.06)" }}
            />
            <Legend
              formatter={(value) => (
                <span className="text-xs text-[var(--muted)]">{value}</span>
              )}
            />
            <Bar dataKey="Выручка" fill={COLORS.revenue} radius={[4, 4, 0, 0]} maxBarSize={22} />
            <Bar dataKey="Доп. расходы" fill={COLORS.unpaid} radius={[4, 4, 0, 0]} maxBarSize={22} />
            <Bar dataKey="ЗП" fill={COLORS.labor} radius={[4, 4, 0, 0]} maxBarSize={22} />
            <Bar dataKey="Прибыль" fill={COLORS.profit} radius={[4, 4, 0, 0]} maxBarSize={22} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="h-72 w-full">
        <p className="ui-label mb-2 px-1">
          Доля выручки
        </p>
        {pie.length > 0 ? (
          <ResponsiveContainer width="100%" height="90%">
            <PieChart>
              <Pie
                data={pie}
                dataKey="value"
                nameKey="name"
                cx="50%"
                cy="48%"
                innerRadius={52}
                outerRadius={78}
                paddingAngle={2}
                stroke="none"
              >
                {pie.map((entry) => (
                  <Cell key={entry.name} fill={entry.fill} />
                ))}
              </Pie>
              <Tooltip content={<MoneyTooltip />} />
              <Legend
                verticalAlign="bottom"
                height={28}
                formatter={(value) => (
                  <span className="text-xs text-[var(--muted)]">{value}</span>
                )}
              />
            </PieChart>
          </ResponsiveContainer>
        ) : (
          <p className="flex h-[90%] items-center justify-center text-sm text-[var(--muted)]">
            Нет выручки по фирмам
          </p>
        )}
      </div>
    </div>
  );
}

export function EmployeeDetailChart({
  rows,
}: {
  rows: {
    id: string;
    pay: number;
    specialty: { name: string };
    quote: {
      eventName: string;
      proposalNumber: string;
      lifecycle: string;
      date?: string | null;
      eventDate?: Date | string | null;
      durationDays?: number | null;
    };
  }[];
}) {

  const COLORS = useChartColors();
  if (rows.length === 0) return null;

  const data = [...rows]
    .reverse()
    .slice(-15)
    .map((r) => ({
      name: shortLabel(r.quote.eventName || `КП №${r.quote.proposalNumber}`, 14),
      fullName: `${r.quote.eventName || `КП №${r.quote.proposalNumber}`}, ${r.specialty.name}`,
      Сумма: Math.round(r.pay),
      fill:
        payrollShiftBucket(
          r.quote.lifecycle,
          quoteEventEndDay(r.quote),
          irkutskDayKey(new Date()),
        ) === "accrued"
          ? COLORS.confirmed
          : COLORS.pending,
    }));

  return (
    <div className="h-64 w-full">
      <p className="ui-label mb-2 px-1">
        Начисления по мероприятиям{rows.length > 15 ? " (последние 15)" : ""}
      </p>
      <ResponsiveContainer width="100%" height="90%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={COLORS.line} vertical={false} />
          <XAxis
            dataKey="name"
            tick={{ fill: COLORS.muted, fontSize: 11 }}
            axisLine={{ stroke: COLORS.line }}
            tickLine={false}
            interval={0}
            angle={data.length > 5 ? -25 : 0}
            textAnchor={data.length > 5 ? "end" : "middle"}
            height={data.length > 5 ? 56 : 28}
          />
          <YAxis
            tickFormatter={moneyTick}
            tick={{ fill: COLORS.muted, fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            width={56}
          />
          <Tooltip
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const full = (payload[0]?.payload as { fullName?: string })?.fullName;
              return (
                <MoneyTooltip
                  active={active}
                  label={full}
                  payload={payload.map((p) => ({
                    name: String(p.name),
                    value: Number(p.value),
                    color: String(p.color ?? COLORS.confirmed),
                  }))}
                />
              );
            }}
            cursor={{ fill: "rgba(0,158,227,0.06)" }}
          />
          <Bar dataKey="Сумма" radius={[6, 6, 0, 0]} maxBarSize={40}>
            {data.map((entry) => (
              <Cell key={entry.name + entry.fullName} fill={entry.fill} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function PayrollCompositionChart({
  slices,
}: {
  slices: { name: string; value: number; fill: string }[];
}) {
  const data = slices.filter((s) => s.value > 0);
  if (data.length === 0) return null;

  return (
    <div className="h-64 min-h-[16rem] w-full">
      <p className="ui-label mb-2 px-1">
        Из чего складывается итого
      </p>
      <ResponsiveContainer width="100%" height="90%">
        <PieChart>
          <Pie
            data={data}
            dataKey="value"
            nameKey="name"
            cx="50%"
            cy="46%"
            innerRadius={52}
            outerRadius={78}
            paddingAngle={2}
            stroke="none"
          >
            {data.map((entry) => (
              <Cell key={entry.name} fill={entry.fill} />
            ))}
          </Pie>
          <Tooltip content={<MoneyTooltip />} />
          <Legend
            verticalAlign="bottom"
            height={36}
            formatter={(value) => (
              <span className="text-xs text-[var(--muted)]">{value}</span>
            )}
          />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}

export function PayrollEventsChart({
  rows,
}: {
  rows: {
    id: string;
    name: string;
    amount: number;
    kind: "confirmed" | "pending" | "agency";
  }[];
}) {
  const COLORS = useChartColors();
  if (rows.length === 0) return null;

  const kindLabel: Record<(typeof rows)[number]["kind"], string> = {
    confirmed: "Подтверждено",
    pending: "Ожидается",
    agency: "Агентские",
  };
  const kindFill: Record<(typeof rows)[number]["kind"], string> = {
    confirmed: COLORS.confirmed,
    pending: COLORS.pending,
    agency: COLORS.profit,
  };

  const data = [...rows]
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 12)
    .map((r) => ({
      id: r.id,
      name: shortLabel(r.name, 18),
      fullName: r.name,
      kind: kindLabel[r.kind],
      Сумма: Math.round(r.amount),
      fill: kindFill[r.kind],
    }));

  const height = Math.max(220, data.length * 36 + 56);

  return (
    <div className="w-full" style={{ height }}>
      <p className="ui-label mb-2 px-1">
        По мероприятиям{rows.length > 12 ? " (топ-12)" : ""}
      </p>
      <ResponsiveContainer width="100%" height="90%">
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: 4, right: 16, left: 4, bottom: 4 }}
        >
          <CartesianGrid
            strokeDasharray="3 3"
            stroke={COLORS.line}
            horizontal={false}
          />
          <XAxis
            type="number"
            tickFormatter={moneyTick}
            tick={{ fill: COLORS.muted, fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            type="category"
            dataKey="name"
            width={108}
            tick={{ fill: COLORS.muted, fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const row = payload[0]?.payload as {
                fullName?: string;
                kind?: string;
              };
              return (
                <MoneyTooltip
                  active={active}
                  label={row?.fullName}
                  payload={payload.map((p) => ({
                    name: row?.kind || String(p.name),
                    value: Number(p.value),
                    color: String(p.color ?? COLORS.confirmed),
                  }))}
                />
              );
            }}
            cursor={{ fill: "rgba(0,158,227,0.06)" }}
          />
          <Bar dataKey="Сумма" radius={[0, 6, 6, 0]} maxBarSize={22} name="Сумма">
            {data.map((entry) => (
              <Cell key={entry.id} fill={entry.fill} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
