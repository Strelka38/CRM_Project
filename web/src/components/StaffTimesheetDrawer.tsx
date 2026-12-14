"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  PayrollCompositionChart,
  PayrollEventsChart,
} from "@/components/StatisticsCharts";
import { Card, useConfirm } from "@/components/ui";
import { formatMoney } from "@/lib/format";
import { payrollChartModel, type PayrollChartInput } from "@/lib/payroll-charts";
import { dutyFlags, payrollGrandTotal } from "@/lib/payroll";
import { formatYearMonthLabel, parseYearMonth } from "@/lib/period";
import { stripMontageRequestSentence } from "@/lib/staff-note";
import {
  amountToHand,
  carryInFor,
  carryOutOf,
  monthAdjustment,
  type MonthCloseBalance,
} from "@/lib/timesheet-balance";

function mountDutyTitle(event: { onMount: boolean; onDemount: boolean }) {
  const { onMount, onDemount } = dutyFlags(event);
  if (onMount && onDemount) return "Монтаж и демонтаж";
  if (onDemount) return "Демонтаж";
  return "Монтаж";
}

type EventRow = {
  id: string;
  quoteId: string;
  eventName: string;
  date: string;
  periodYm: string;
  kind: string;
  specialtyName: string;
  employeeReport: string;
  employeeNote: string;
  montageRequest: number;
  montageAmount: number;
  demontageAmount: number;
  fuelAmount: number;
  onMount: boolean;
  onDemount: boolean;
  bonus: number;
  rateOverride: number | null;
  rental: number;
  rentalComment?: string;
  expense: number;
};

type CloseRow = {
  periodYm: string;
  paidAmount: number;
  debtAmount: number;
  advanceAmount: number;
  bonusAmount: number;
  penaltyAmount?: number;
  taskPayAmount: number;
  importedSalary?: number | null;
  closedAt: string | null;
};

type AdvanceRow = {
  id: string;
  kind?: string;
  amount: number;
  issuedAt: string;
};

type TaskRow = {
  id: string;
  assigneeId: string;
  title: string;
  note: string;
  date: string;
  payoutAmount: number;
  payoutWish?: number;
  rental?: number;
  rentalComment?: string;
  expense?: number;
  employeeReport?: string;
};

type Sheet = {
  user: { id: string; name: string };
  events: EventRow[];
  closes: CloseRow[];
  advances: AdvanceRow[];
  tasks: TaskRow[];
};

type PayrollSnap = PayrollChartInput & {
  estimatedSalary: number;
  period?: { label?: string };
};

const MONTHS = [
  "января",
  "февраля",
  "марта",
  "апреля",
  "мая",
  "июня",
  "июля",
  "августа",
  "сентября",
  "октября",
  "ноября",
  "декабря",
];

function looseDate(raw: string): { key: string; label: string } | null {
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw.trim());
  const ru = /^(\d{1,2})\.(\d{1,2})\.(\d{4})/.exec(raw.trim());
  const y = iso ? Number(iso[1]) : ru ? Number(ru[3]) : 0;
  const m = iso ? Number(iso[2]) : ru ? Number(ru[2]) : 0;
  const d = iso ? Number(iso[3]) : ru ? Number(ru[1]) : 0;
  if (!y || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const key = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const yearBit = y === new Date().getFullYear() ? "" : ` ${y}`;
  return { key, label: `${d} ${MONTHS[m - 1]}${yearBit}` };
}

function irkutskDay(iso: string): { key: string; label: string } {
  const key = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Irkutsk",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
  return looseDate(key) ?? { key, label: key };
}

function currentPeriodYm(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Irkutsk",
    year: "numeric",
    month: "2-digit",
  })
    .format(new Date())
    .slice(0, 7);
}

function formatSignedMoney(value: number): string {
  const rounded = Math.round(Number(value) || 0);
  if (rounded === 0) return formatMoney(0);
  const body = formatMoney(Math.abs(rounded));
  return `${rounded > 0 ? "+" : "−"}${body}`;
}

type PayKind = "advance" | "bonus" | "penalty" | "close";

const KIND_LABEL: Record<PayKind, string> = {
  advance: "Аванс",
  bonus: "Премия",
  penalty: "Штраф",
  close: "Закрыть табель",
};

const ISSUE_KIND: Record<Exclude<PayKind, "close">, "ADVANCE" | "BONUS" | "PENALTY"> = {
  advance: "ADVANCE",
  bonus: "BONUS",
  penalty: "PENALTY",
};

function moneyLabel(kind: string | undefined): string {
  if (kind === "BONUS") return "Премия";
  if (kind === "PENALTY") return "Штраф";
  return "Аванс";
}

function requestStaffSheet(userId: string, period: string) {
  const payParams = new URLSearchParams({
    period: "month",
    ym: period,
    userId,
  });
  return Promise.all([
    fetch(`/api/payouts/timesheet?userId=${userId}`),
    fetch(`/api/me/payroll?${payParams}`),
  ]);
}

export function StaffTimesheetPage({
  userId,
  periodYm,
}: {
  userId: string;
  periodYm: string;
}) {
  const period = /^\d{4}-\d{2}$/.test(periodYm) ? periodYm : currentPeriodYm();
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [payroll, setPayroll] = useState<PayrollSnap | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [payKind, setPayKind] = useState<PayKind | null>(null);
  const [paid, setPaid] = useState("");
  const confirm = useConfirm();

  async function load() {
    await applyLoaded(await requestStaffSheet(userId, period));
  }

  async function applyLoaded([res, payRes]: Response[]) {
    if (!res.ok) {
      setError("Не удалось открыть табель");
      return;
    }
    const data = (await res.json()) as Sheet;
    setSheet({ ...data, advances: data.advances ?? [], tasks: data.tasks ?? [] });
    if (payRes.ok) {
      setPayroll((await payRes.json()) as PayrollSnap);
    } else {
      setPayroll(null);
    }
    setError("");
  }

  useEffect(() => {
    void requestStaffSheet(userId, period).then(applyLoaded);
  }, [userId, period]);

  const groups = useMemo(() => {
    const map = new Map<
      string,
      { label: string; events: EventRow[]; tasks: TaskRow[]; advances: AdvanceRow[] }
    >();
    function bucket(key: string, label: string) {
      const row = map.get(key) ?? { label, events: [], tasks: [], advances: [] };
      map.set(key, row);
      return row;
    }
    for (const event of sheet?.events ?? []) {
      const parsed = looseDate(event.date);
      const key = parsed?.key ?? (event.date || "без даты");
      bucket(key, parsed?.label ?? (event.date || "Без даты")).events.push(event);
    }
    for (const task of sheet?.tasks ?? []) {
      const parsed = looseDate(task.date);
      const key = parsed?.key ?? (task.date || "без даты");
      bucket(key, parsed?.label ?? (task.date || "Без даты")).tasks.push(task);
    }
    for (const advance of sheet?.advances ?? []) {
      const parsed = irkutskDay(advance.issuedAt);
      bucket(parsed.key, parsed.label).advances.push(advance);
    }
    return [...map.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1));
  }, [sheet]);

  const balanceCloses: MonthCloseBalance[] = (sheet?.closes ?? []).map((row) => ({
    periodYm: row.periodYm,
    importedSalary: row.importedSalary ?? null,
    paidAmount: row.paidAmount,
    advanceAmount: row.advanceAmount,
    bonusAmount: row.bonusAmount,
    penaltyAmount: row.penaltyAmount,
    closedAt: row.closedAt,
  }));
  const closeRow = balanceCloses.find((row) => row.periodYm === period) ?? null;
  const liveSalary = payroll
    ? payrollGrandTotal(payroll.monthlySalary, payroll.estimatedSalary)
    : null;
  const salaryForBalance =
    closeRow?.closedAt && closeRow.importedSalary != null
      ? closeRow.importedSalary
      : liveSalary;
  const carryIn = carryInFor(period, balanceCloses);
  const advances = closeRow?.advanceAmount ?? 0;
  const toHand =
    salaryForBalance == null
      ? null
      : amountToHand(salaryForBalance, carryIn, advances, monthAdjustment(closeRow));
  const carryOut = closeRow ? carryOutOf(closeRow) : null;
  const chart = payroll ? payrollChartModel(payroll) : null;
  const showChart = Boolean(chart && (chart.slices.length > 0 || chart.eventRows.length > 0));

  async function saveEvent(event: EventRow, patch: Record<string, number | null>) {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/payouts/timesheet", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assignmentId: event.id, ...patch }),
      });
      if (!res.ok) {
        setError("Не удалось записать сумму");
        return;
      }
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function voidAdvance(id: string) {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/payouts/timesheet", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, voidAdvanceId: id }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(typeof data.error === "string" ? data.error : "Не удалось отменить");
        return;
      }
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function issue() {
    if (!payKind) return;
    const paidAmount = Math.max(0, Number(paid) || 0);
    if (paidAmount <= 0) {
      setError("Укажите сумму");
      return;
    }
    if (
      payKind === "close" &&
      !(await confirm({
        title: "Закрыть месяц?",
        description: "Табель за этот месяц больше нельзя будет править.",
        confirmLabel: "Закрыть месяц",
      }))
    ) {
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/payouts/timesheet", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          payKind === "close"
            ? {
                userId,
                periodYm: period,
                paidAmount,
                close: true,
              }
            : { userId, issueKind: ISSUE_KIND[payKind], amount: paidAmount },
        ),
      });
      if (!res.ok) {
        setError(payKind === "close" ? "Не удалось закрыть табель" : "Не удалось записать");
        return;
      }
      setPayKind(null);
      setPaid("");
      await load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="w-full px-3 py-4 md:px-6 md:py-6">
      <Link href="/payouts" className="text-sm text-[var(--muted)] hover:text-[var(--ink)]">
        ← Оплаты
      </Link>
      <h1 className="mt-2 text-xl font-medium tracking-tight text-[var(--ink)] md:text-[length:var(--fs-h1)] md:leading-[var(--lh-h1)]">
        {sheet?.user.name || "Сотрудник"}
      </h1>
      <p className="mt-1 text-sm text-[var(--muted)]">
        {payroll?.period?.label || formatYearMonthLabel(parseYearMonth(period))}
        {" · "}
        Табель и выплаты. Суммы смены пишутся обратно в калькуляцию.
      </p>

      <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="ui-label">Итог ЗП</p>
          <p className="text-3xl font-medium tracking-tight text-[var(--accent-deep)] tabular-nums md:text-4xl">
            {liveSalary == null ? "…" : formatMoney(liveSalary)}
          </p>
        </div>
        <div className="text-right">
          <p className="ui-label">К выдаче</p>
          <p
            className={`text-3xl font-medium tracking-tight tabular-nums md:text-4xl ${
              toHand != null && toHand < 0 ? "text-[var(--danger)]" : "text-[var(--ink)]"
            }`}
          >
            {toHand == null ? "…" : formatSignedMoney(toHand)}
          </p>
          {carryIn !== 0 ? (
            <p className="mt-1 text-xs text-[var(--muted)]">Перенос {formatSignedMoney(carryIn)}</p>
          ) : null}
          {advances > 0 ? (
            <p className="mt-1 text-xs text-[var(--muted)]">
              Аванс уже выдан {formatMoney(advances)}
            </p>
          ) : null}
          {carryOut != null ? (
            <p className="mt-1 text-xs text-[var(--muted)]">
              Месяц закрыт · на следующий {formatSignedMoney(carryOut)}
            </p>
          ) : null}
        </div>
      </div>

      {showChart && chart ? (
        <Card className="mt-4 p-4 md:p-5">
          <div className="grid gap-6 lg:grid-cols-2 lg:items-center">
            <PayrollCompositionChart
              slices={chart.slices.map((slice) => ({
                name: slice.name,
                value: slice.value,
                fill: slice.fill,
              }))}
            />
            {chart.eventRows.length > 0 ? (
              <PayrollEventsChart rows={chart.eventRows} />
            ) : (
              <p className="flex h-64 items-center justify-center text-sm text-[var(--muted)]">
                Нет начислений по мероприятиям
              </p>
            )}
          </div>
        </Card>
      ) : null}

      {error ? <p className="mt-3 text-sm text-[var(--danger)]">{error}</p> : null}

      <div className="mt-6 flex flex-nowrap items-start gap-2 border-b border-[var(--line)] py-1.5">
        <DollarButton color="var(--success)" label="Аванс" onClick={() => setPayKind("advance")} />
        <DollarButton color="var(--success)" label="Премия" onClick={() => setPayKind("bonus")} />
        <DollarButton color="var(--danger)" label="Штраф" onClick={() => setPayKind("penalty")} />
        <button
          type="button"
          className="ml-1 inline-flex h-8 shrink-0 items-center self-start rounded-[var(--radius-sm)] bg-[var(--solid)] px-3 text-xs font-medium leading-none text-[var(--on-solid)]"
          onClick={() => setPayKind("close")}
        >
          Закрыть месяц
        </button>
      </div>

      <div className="mt-4 space-y-5">
        {groups.map(([key, group]) => (
          <section key={key}>
            <p className="text-2xl font-semibold tracking-tight">{group.label}</p>
            <div className="mt-2 space-y-2">
              {group.events.map((event) => (
                <article key={event.id} className="rounded-xl border border-[var(--line)] p-3 text-sm">
                  {event.quoteId ? (
                    <Link
                      href={`/calculations/${event.quoteId}?tab=staff#event-staff`}
                      title="Открыть расход в калькуляции"
                      className="group inline-flex max-w-full items-baseline gap-2 font-medium text-[var(--ink)]"
                    >
                      <span className="underline decoration-[var(--line)] underline-offset-4 group-hover:text-[var(--accent)] group-hover:decoration-[var(--accent)]">
                        {event.eventName}
                      </span>
                      <span className="shrink-0 text-xs font-normal text-[var(--accent)]">
                        в калькуляцию
                      </span>
                    </Link>
                  ) : (
                    <p className="font-medium">{event.eventName}</p>
                  )}
                  <p className="text-xs text-[var(--muted)]">
                    {event.kind === "MOUNT" ? mountDutyTitle(event) : "Смена"} · {event.specialtyName}
                  </p>
                  {stripMontageRequestSentence(event.employeeReport) ? (
                    <p className="mt-2 whitespace-pre-wrap text-xs">
                      {stripMontageRequestSentence(event.employeeReport)}
                    </p>
                  ) : (
                    <p className="mt-2 text-xs text-[var(--muted)]">В табеле комментария нет</p>
                  )}
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    Просит за монтаж {formatMoney(event.montageRequest)}
                    {event.rental > 0
                      ? ` · аренда ${formatMoney(event.rental)}${event.rentalComment ? ` (${event.rentalComment})` : ""}`
                      : ""}
                    {event.expense > 0 ? ` · расход ${formatMoney(event.expense)}` : ""}
                  </p>
                  <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <label className="text-caption text-[var(--muted)]">
                      Сопровождение
                      <input
                        type="number"
                        min={0}
                        className="field mt-1 w-full"
                        defaultValue={event.rateOverride ?? ""}
                        disabled={busy}
                        onBlur={(e) => {
                          const raw = e.target.value.trim();
                          void saveEvent(event, {
                            rateOverride: raw === "" ? null : Math.max(0, Number(raw) || 0),
                          });
                        }}
                      />
                    </label>
                    <label className="text-caption text-[var(--muted)]">
                      Премия
                      <input
                        type="number"
                        min={0}
                        className="field mt-1 w-full"
                        defaultValue={event.bonus || ""}
                        disabled={busy}
                        onBlur={(e) =>
                          void saveEvent(event, {
                            bonus: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                      />
                    </label>
                    {dutyFlags(event).onMount ? (
                    <label className="text-caption text-[var(--muted)]">
                      Монтаж
                      <input
                        type="number"
                        min={0}
                        className="field mt-1 w-full"
                        defaultValue={event.montageAmount || ""}
                        disabled={busy}
                        onBlur={(e) =>
                          void saveEvent(event, {
                            montageAmount: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                      />
                    </label>
                    ) : null}
                    {dutyFlags(event).onDemount ? (
                      <label className="text-caption text-[var(--muted)]">
                        Демонтаж
                        <input
                          type="number"
                          min={0}
                          className="field mt-1 w-full"
                          defaultValue={
                            event.demontageAmount ||
                            (!dutyFlags(event).onMount ? event.montageAmount : "") ||
                            ""
                          }
                          disabled={busy}
                          onBlur={(e) =>
                            void saveEvent(event, {
                              demontageAmount: Math.max(0, Number(e.target.value) || 0),
                              ...(!dutyFlags(event).onMount ? { montageAmount: 0 } : {}),
                            })
                          }
                        />
                      </label>
                    ) : null}
                    <label
                      className="text-caption text-[var(--muted)]"
                      title="Дополнительный доход по мероприятию. В калькуляцию не входит."
                    >
                      ГСМ
                      <input
                        type="number"
                        min={0}
                        className="field mt-1 w-full"
                        defaultValue={event.fuelAmount || ""}
                        disabled={busy}
                        onBlur={(e) =>
                          void saveEvent(event, {
                            fuelAmount: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                      />
                    </label>
                  </div>
                </article>
              ))}
              {group.tasks.map((task) => (
                <article key={task.assigneeId} className="rounded-xl border border-[var(--line)] p-3 text-sm">
                  <p className="font-medium">{task.title}</p>
                  <p className="text-xs text-[var(--muted)]">Задача</p>
                  {task.note ? (
                    <p className="mt-2 whitespace-pre-wrap text-xs">{task.note}</p>
                  ) : null}
                  {task.employeeReport ? (
                    <p className="mt-2 whitespace-pre-wrap text-xs">{task.employeeReport}</p>
                  ) : (
                    <p className="mt-2 text-xs text-[var(--muted)]">В табеле комментария нет</p>
                  )}
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    Пожелание по оплате {formatMoney(task.payoutWish || 0)}
                    {(task.rental || 0) > 0 ? ` · аренда ${formatMoney(task.rental || 0)}` : ""}
                    {(task.expense || 0) > 0 ? ` · расход ${formatMoney(task.expense || 0)}` : ""}
                  </p>
                  {task.rentalComment ? (
                    <p className="mt-1 text-xs text-success">{task.rentalComment}</p>
                  ) : null}
                  <label className="mt-2 block text-caption text-[var(--muted)]">
                    Выплата
                    <input
                      type="number"
                      min={0}
                      className="field mt-1 w-full"
                      defaultValue={task.payoutAmount || ""}
                      disabled={busy}
                      onBlur={(e) => {
                        void fetch("/api/payouts/timesheet", {
                          method: "PATCH",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({
                            assigneeId: task.assigneeId,
                            payoutAmount: Math.max(0, Number(e.target.value) || 0),
                          }),
                        }).then((res) => {
                          if (!res.ok) setError("Не удалось записать выплату");
                        });
                      }}
                    />
                  </label>
                </article>
              ))}
              {group.advances.map((advance) => {
                const locked = balanceCloses.some(
                  (row) => row.periodYm === irkutskDay(advance.issuedAt).key.slice(0, 7) && row.closedAt,
                );
                return (
                  <article
                    key={advance.id}
                    className={`flex items-center justify-between rounded-xl border px-3 py-2 text-sm ${
                      advance.kind === "PENALTY"
                        ? "border-danger/40"
                        : "border-[var(--line)]"
                    }`}
                  >
                    <p className="font-medium">{moneyLabel(advance.kind)}</p>
                    <p className="flex items-center gap-1">
                      <span
                        className={`tabular-nums ${advance.kind === "PENALTY" ? "text-danger" : ""}`}
                      >
                        {advance.kind === "PENALTY" ? "−" : ""}
                        {formatMoney(advance.amount)}
                      </span>
                      {locked ? null : (
                        <button
                          type="button"
                          className="flex size-8 items-center justify-center text-lg text-[var(--muted)]"
                          aria-label="Отменить"
                          disabled={busy}
                          onClick={() => void voidAdvance(advance.id)}
                        >
                          ×
                        </button>
                      )}
                    </p>
                  </article>
                );
              })}
            </div>
          </section>
        ))}
        {groups.length === 0 ? (
          <p className="py-8 text-center text-sm text-[var(--muted)]">Смен пока нет</p>
        ) : null}
      </div>

      {payKind ? (
        <form
          className="mt-4 space-y-2 border-t border-[var(--line)] py-3"
          onSubmit={(e) => {
            e.preventDefault();
            void issue();
          }}
        >
          <p className="text-sm font-medium">{KIND_LABEL[payKind]}</p>
          {payKind === "close" ? (
            <p className="text-xs text-[var(--muted)]">
              Итог ЗП берётся из табеля. Если выдано меньше — разница плюсом в «К выдаче»
              следующего месяца, если больше — минусом.
            </p>
          ) : (
            <p className="text-xs text-[var(--muted)]">
              {payKind === "penalty"
                ? "Штраф встанет в список и уменьшит табель."
                : "Сумма встанет в список под этой датой."}
            </p>
          )}
          <label className="block text-xs text-[var(--muted)]">
            Сколько выдано
            <input
              type="number"
              min={0}
              required
              className="field mt-1 w-full max-w-xs"
              value={paid}
              onChange={(e) => setPaid(e.target.value)}
            />
          </label>
          <div className="flex gap-2">
            <button type="submit" className="rounded-lg bg-[var(--solid)] px-3 py-2 text-sm text-[var(--on-solid)]" disabled={busy}>
              {payKind === "close" ? "Зафиксировать" : "Выдать"}
            </button>
            <button type="button" className="text-sm text-[var(--muted)]" onClick={() => setPayKind(null)}>
              Отмена
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
}

function DollarButton({
  color,
  label,
  onClick,
}: {
  color: string;
  label: string;
  onClick: () => void;
}) {
  return (
    <button type="button" className="flex w-12 flex-col items-center gap-0.5" onClick={onClick}>
      <span
        className="flex size-8 items-center justify-center rounded-full text-sm font-semibold leading-none text-[var(--accent-ink)]"
        style={{ background: color }}
        aria-hidden
      >
        $
      </span>
      <span className="whitespace-nowrap text-caption leading-none text-[var(--muted)]">{label}</span>
    </button>
  );
}
