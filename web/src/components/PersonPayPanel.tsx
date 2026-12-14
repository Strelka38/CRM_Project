"use client";

import Link from "next/link";
import {
  useEffect,
  useEffectEvent,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import {
  PayrollCompositionChart,
  PayrollEventsChart,
} from "@/components/StatisticsCharts";
import { useConfirm } from "@/components/ui";
import { formatMoney } from "@/lib/format";
import {
  employeeCompensationComment,
  employeeRentalComment,
} from "@/lib/rental-expense";
import {
  commitDutyPay,
  dutyFlags,
  dutyPayCells,
  employeeEventPay,
  occupationLabel,
  payrollGrandTotal,
  shiftBaseRate,
} from "@/lib/payroll";
import { payrollChartModel } from "@/lib/payroll-charts";
import {
  carryInFor,
  monthAdjustment,
  remainingToHand,
  type MonthCloseBalance,
} from "@/lib/timesheet-balance";

type Shift = {
  id: string;
  pay: number;
  bonus?: number;
  montageAmount?: number;
  demontageAmount?: number;
  fuelAmount?: number;
  kind?: string | null;
  onMount?: boolean | null;
  onDemount?: boolean | null;
  rateOverride?: number | null;
  payCoef?: number | null;
  payMode?: "SHIFT" | "HOURLY";
  hours?: number | null;
  hourlyRate?: number;
  shiftRate?: number;
  employeeNote?: string;
  specialty: { name: string };
  quote: { id: string; eventName: string; date: string };
};

type Payroll = {
  monthlySalary: number;
  estimatedSalary: number;
  confirmedAssignmentsTotal?: number;
  confirmedMontageTotal?: number;
  confirmedAgencyTotal?: number;
  confirmedRentalTotal?: number;
  confirmedCompensationTotal?: number;
  confirmedFuelTotal?: number;
  confirmed: Shift[];
  pending: Shift[];
  agencyConfirmed?: Array<{
    id: string;
    agencyTotal: number;
    byCompany?: Array<{
      company: string;
      short: string;
      agency: number;
    }>;
    quote: { eventName: string; date: string };
  }>;
  reimbursements?: Array<{
    id: string;
    kind: string;
    amount: number;
    name: string;
    detached?: boolean;
    cancelled?: boolean;
    cancelComment?: string;
    quote: { id: string; eventName: string; date: string };
  }>;
  pendingReimbursements?: Payroll["reimbursements"];
};

type CloseRow = {
  periodYm: string;
  paidAmount: number;
  advanceAmount: number;
  bonusAmount?: number;
  penaltyAmount?: number;
  importedSalary?: number | null;
  closedAt: string | null;
  managerNote?: string;
};

type AdvanceRow = {
  id: string;
  kind?: string;
  amount: number;
  issuedAt: string;
};

type TaskRow = {
  assigneeId: string;
  title: string;
  date: string;
  payoutAmount: number;
  employeeReport?: string;
};

type Sheet = {
  user: { name: string };
  events: Array<{ periodYm: string }>;
  closes: CloseRow[];
  advances: AdvanceRow[];
  tasks: TaskRow[];
  series?: Array<{ ym: string; label: string; accrued: number; paid: number }>;
};

type RentalLine = {
  id: string;
  amount: number;
  name: string;
  quote: { id: string };
};

type EquipmentEdit = {
  /** Строка, которую пишет поле. Пусто — аренды на мероприятии ещё нет. */
  id: string | null;
  amount: number;
  /** Остальные аренды той же сметы: в сумме, без слияния. */
  extras: Array<{ id: string; amount: number; name: string }>;
};

/** Первая по id — её правит поле. Остальные только показываем. */
function equipmentForQuote(gear: RentalLine[]): EquipmentEdit {
  const ordered = [...gear].sort((a, b) => a.id.localeCompare(b.id));
  const primary = ordered[0] ?? null;
  return {
    id: primary?.id ?? null,
    amount: primary?.amount ?? 0,
    extras: ordered.slice(1).map((row) => ({
      id: row.id,
      amount: row.amount,
      name: row.name,
    })),
  };
}

/** Пультовая и монтаж одного мероприятия — одна строка. */
function groupShifts(rows: Shift[], rentals: RentalLine[]) {
  const byQuote = new Map<string, Shift[]>();
  for (const row of rows) {
    const list = byQuote.get(row.quote.id) ?? [];
    list.push(row);
    byQuote.set(row.quote.id, list);
  }
  return [...byQuote.entries()].map(([quoteId, parts]) => {
    const event = parts.find((part) => part.kind !== "MOUNT") ?? parts[0]!;
    const mounts = parts.filter((part) => part.kind === "MOUNT" && part.id !== event.id);
    const gear = rentals.filter((row) => row.quote.id === quoteId);
    const equipment = equipmentForQuote(gear);
    const equipmentTotal = gear.reduce((sum, row) => sum + row.amount, 0);
    const roles = occupationLabel(
      parts.map((part) => ({
        kind: part.kind,
        onMount: part.onMount,
        onDemount: part.onDemount,
        specialtyName: part.specialty.name,
        montageAmount: part.montageAmount,
        demontageAmount: part.demontageAmount,
      })),
    );
    const total =
      parts.reduce((sum, part) => sum + employeeEventPay(part), 0) + equipmentTotal;
    return { key: quoteId, quoteId, event, mounts, equipment, roles, total };
  });
}

function signedMoney(value: number) {
  if (value < 0) return `−${formatMoney(Math.abs(value))}`;
  return formatMoney(value);
}

function MoneyField({
  label,
  title,
  value,
  placeholder,
  disabled,
  onCommit,
}: {
  label: string;
  title?: string;
  value: number | null;
  /** Серая ставка из карточки, пока свою сумму не ввели. */
  placeholder?: string;
  disabled: boolean;
  onCommit: (raw: string) => void;
}) {
  return (
    <label className="text-caption text-[var(--muted)]" title={title}>
      {label}
      <input
        key={`${label}:${value ?? ""}:${placeholder ?? ""}`}
        type="number"
        min={0}
        className={`field mt-1 w-full${placeholder ? " field-hint" : ""}`}
        defaultValue={value == null ? "" : value}
        placeholder={placeholder}
        disabled={disabled}
        onBlur={(event) => onCommit(event.target.value)}
      />
    </label>
  );
}

/** Коэффициент смены: сопровождение × коэф. Пусто — 1. */
function CoefField({
  value,
  disabled,
  onCommit,
}: {
  value: number | null;
  disabled: boolean;
  onCommit: (payCoef: number | null) => void;
}) {
  return (
    <label
      className="text-caption text-[var(--muted)]"
      title="Коэффициент, с которым смена продана в смете: сопровождение × коэф"
    >
      Коэф
      <input
        key={value ?? "none"}
        type="text"
        inputMode="decimal"
        className="field mt-1 w-full"
        placeholder="1"
        defaultValue={value == null ? "" : String(value).replace(".", ",")}
        disabled={disabled}
        onBlur={(event) => {
          const raw = event.target.value.trim().replace(",", ".");
          const n = Number(raw);
          const next = raw === "" || !(n > 0) ? null : n;
          if (next !== value) onCommit(next);
        }}
      />
    </label>
  );
}

function basePlaceholder(row: Shift): string | undefined {
  const base = shiftBaseRate({
    payMode: row.payMode ?? "SHIFT",
    hours: row.hours,
    hourlyRate: row.hourlyRate ?? 0,
    shiftRate: row.shiftRate ?? 0,
  });
  return base > 0 ? String(base) : undefined;
}

function ShiftPayFields({
  row,
  mounts,
  equipment,
  busy,
  onSave,
  onEquipment,
}: {
  row: Shift;
  /** Монтажные назначения того же мероприятия, если они отдельные. */
  mounts: Shift[];
  equipment: EquipmentEdit;
  busy: boolean;
  onSave: (row: Shift, patch: Record<string, number | null>) => void;
  onEquipment: (id: string | null, amount: number) => void;
}) {
  const duty = dutyFlags(row);
  const demountOnly = duty.onDemount && !duty.onMount;
  const demountValue =
    (row.demontageAmount || 0) > 0
      ? row.demontageAmount ?? null
      : demountOnly
        ? row.montageAmount || null
        : row.demontageAmount || null;
  return (
    <div>
      <div className="mt-2 grid grid-cols-2 gap-2 pl-4 sm:grid-cols-4">
        <MoneyField
          label="Сопровождение"
          title="Серым — ставка из карточки. Пустое поле её и оставляет."
          value={row.rateOverride ?? null}
          placeholder={basePlaceholder(row)}
          disabled={busy}
          onCommit={(raw) => {
            const trimmed = raw.trim();
            void onSave(row, {
              rateOverride: trimmed === "" ? null : Math.max(0, Number(trimmed) || 0),
            });
          }}
        />
        {row.kind === "MOUNT" ? null : (
          <CoefField
            value={row.payCoef ?? null}
            disabled={busy}
            onCommit={(payCoef) => void onSave(row, { payCoef })}
          />
        )}
        <MoneyField
          label="Премия"
          title="Премия к этому мероприятию. Входит в сумму, даже если человек выходил только на монтаж или только на демонтаж."
          value={row.bonus ? row.bonus : null}
          disabled={busy}
          onCommit={(raw) => void onSave(row, { bonus: Math.max(0, Number(raw) || 0) })}
        />
        {mounts.flatMap((mount) =>
          dutyPayCells(mount).map((cell) => (
            <MoneyField
              key={`${mount.id}:${cell.label}`}
              label={cell.label}
              title="Сумма этого выхода. Серым — ставка из карточки, если своей суммы ещё нет."
              value={cell.value}
              placeholder={cell.base > 0 ? String(cell.base) : undefined}
              disabled={busy}
              onCommit={(raw) => void onSave(mount, commitDutyPay(cell, raw))}
            />
          )),
        )}
        {mounts.length > 0 && (row.montageAmount || 0) > 0 ? (
          <MoneyField
            label="Монтаж"
            title="Дополнительная сумма монтажа на смене, сверх отдельного выхода"
            value={row.montageAmount ?? null}
            disabled={busy}
            onCommit={(raw) =>
              void onSave(row, { montageAmount: Math.max(0, Number(raw) || 0) })
            }
          />
        ) : null}
        {mounts.length > 0 && (row.demontageAmount || 0) > 0 ? (
          <MoneyField
            label="Демонтаж смены"
            title="Дополнительная сумма демонтажа на смене, сверх отдельного выхода"
            value={row.demontageAmount ?? null}
            disabled={busy}
            onCommit={(raw) =>
              void onSave(row, { demontageAmount: Math.max(0, Number(raw) || 0) })
            }
          />
        ) : null}
        {mounts.length === 0 && duty.onMount ? (
          <MoneyField
            label="Монтаж"
            value={row.montageAmount ? row.montageAmount : null}
            disabled={busy}
            onCommit={(raw) =>
              void onSave(row, { montageAmount: Math.max(0, Number(raw) || 0) })
            }
          />
        ) : null}
        {mounts.length === 0 && duty.onDemount ? (
          <MoneyField
            label="Демонтаж"
            value={demountValue}
            disabled={busy}
            onCommit={(raw) =>
              void onSave(row, {
                demontageAmount: Math.max(0, Number(raw) || 0),
                ...(demountOnly ? { montageAmount: 0 } : {}),
              })
            }
          />
        ) : null}
        <MoneyField
          label="Аренда"
          title={
            equipment.extras.length > 0
              ? "Аренда своего оборудования. Поле меняет одну строку, остальные ниже остаются отдельно."
              : "Аренда своего оборудования на этом мероприятии"
          }
          value={equipment.amount ? equipment.amount : null}
          disabled={busy}
          onCommit={(raw) => {
            const next = Math.max(0, Number(raw) || 0);
            if (!equipment.id && next <= 0) return;
            if (equipment.id && next === equipment.amount) return;
            onEquipment(equipment.id, next);
          }}
        />
        <MoneyField
          label="ГСМ"
          title="Дополнительный доход по мероприятию. В калькуляцию не входит."
          value={row.fuelAmount ? row.fuelAmount : null}
          disabled={busy}
          onCommit={(raw) => void onSave(row, { fuelAmount: Math.max(0, Number(raw) || 0) })}
        />
      </div>
      {equipment.extras.length > 0 ? (
        <div className="mt-2 pl-4">
          <p className="text-caption text-[var(--muted)]">Ещё аренда на этом мероприятии</p>
          <ul className="mt-1 space-y-0.5 text-caption text-[var(--muted)]">
            {equipment.extras.map((extra) => (
              <li key={extra.id} className="flex justify-between gap-2">
                <span>{employeeRentalComment(extra.name) || extra.name || "Аренда"}</span>
                <span className="tabular-nums">{formatMoney(extra.amount)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

function PayNote({ text }: { text: string }) {
  const value = text.trim();
  if (!value) return null;
  return (
    <p className="mt-1.5 border-l-2 border-[var(--accent)] pl-2 text-sm text-[var(--ink)] whitespace-pre-wrap">
      {value}
    </p>
  );
}

function irkutskYm(iso: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Irkutsk",
    year: "numeric",
    month: "2-digit",
  }).format(new Date(iso));
  return parts.slice(0, 7);
}

function amountDue(sheet: Sheet, payroll: Payroll | null, periodYm: string) {
  const close = sheet.closes.find((row) => row.periodYm === periodYm) ?? null;
  const balances: MonthCloseBalance[] = sheet.closes.map((row) => ({
    periodYm: row.periodYm,
    importedSalary: row.importedSalary ?? null,
    paidAmount: row.paidAmount,
    advanceAmount: row.advanceAmount,
    bonusAmount: row.bonusAmount,
    penaltyAmount: row.penaltyAmount,
    closedAt: row.closedAt,
  }));
  const liveAccrued = payroll
    ? payrollGrandTotal(payroll.monthlySalary, payroll.estimatedSalary)
    : null;
  const balanceSalary =
    close?.closedAt && close.importedSalary != null ? close.importedSalary : liveAccrued;
  if (balanceSalary == null) return null;
  return remainingToHand(
    balanceSalary,
    carryInFor(periodYm, balances),
    close?.advanceAmount ?? 0,
    close?.paidAmount ?? 0,
    monthAdjustment(close),
  );
}

const MONEY_LABEL: Record<string, string> = {
  ADVANCE: "Аванс",
  BONUS: "Премия",
  PENALTY: "Штраф",
};

function requestPersonPay(userId: string, periodYm: string) {
  const payParams = new URLSearchParams({
    period: "month",
    ym: periodYm,
    userId,
  });
  return Promise.all([
    fetch(`/api/payouts/timesheet?userId=${userId}&periodYm=${periodYm}&series=1`),
    fetch(`/api/me/payroll?${payParams}`),
  ]);
}

export function PersonPayPanel({
  userId,
  periodYm,
  periodLabel,
  paidCompensationIds,
  onBack,
  onChanged,
}: {
  userId: string;
  periodYm: string;
  periodLabel: string;
  paidCompensationIds: Set<string>;
  onBack: () => void;
  onChanged: () => void;
}) {
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [payroll, setPayroll] = useState<Payroll | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const confirm = useConfirm();
  const [note, setNote] = useState("");
  const [noteReady, setNoteReady] = useState("");
  const [pay, setPay] = useState("");
  const [advance, setAdvance] = useState("");
  const [advanceKind, setAdvanceKind] = useState<"ADVANCE" | "BONUS" | "PENALTY">("ADVANCE");
  const [cancelId, setCancelId] = useState<string | null>(null);
  const [cancelNote, setCancelNote] = useState("");
  const [agencyMode, setAgencyMode] = useState<"sum" | "firms">("sum");
  const shiftScope = `${userId}:${periodYm}`;
  const [openShifts, setOpenShifts] = useState<{ scope: string; ids: Set<string> }>({
    scope: shiftScope,
    ids: new Set(),
  });
  if (openShifts.scope !== shiftScope) {
    setOpenShifts({ scope: shiftScope, ids: new Set() });
  }

  async function load() {
    await applyLoaded(await requestPersonPay(userId, periodYm));
  }

  async function applyLoaded([sheetRes, payRes]: Response[]) {
    if (!sheetRes.ok) {
      setError("Не удалось открыть отчёт");
      return;
    }
    const data = (await sheetRes.json()) as Sheet;
    const payrollData = payRes.ok ? ((await payRes.json()) as Payroll) : null;
    setSheet(data);
    const close = data.closes.find((row) => row.periodYm === periodYm);
    const saved = close?.managerNote ?? "";
    setNote(saved);
    setNoteReady(saved);
    setPayroll(payrollData);
    const hand = amountDue(data, payrollData, periodYm);
    setPay(hand != null && hand > 0 ? String(Math.round(hand)) : "");
    setError("");
  }

  const onLoaded = useEffectEvent((responses: Response[]) =>
    applyLoaded(responses),
  );

  useEffect(() => {
    void requestPersonPay(userId, periodYm).then((responses) =>
      onLoaded(responses),
    );
  }, [userId, periodYm]);

  const close = sheet?.closes.find((row) => row.periodYm === periodYm) ?? null;
  const balances: MonthCloseBalance[] = (sheet?.closes ?? []).map((row) => ({
    periodYm: row.periodYm,
    importedSalary: row.importedSalary ?? null,
    paidAmount: row.paidAmount,
    advanceAmount: row.advanceAmount,
    bonusAmount: row.bonusAmount,
    penaltyAmount: row.penaltyAmount,
    closedAt: row.closedAt,
  }));
  const liveAccrued = payroll
    ? payrollGrandTotal(payroll.monthlySalary, payroll.estimatedSalary)
    : null;
  const balanceSalary =
    close?.closedAt && close.importedSalary != null ? close.importedSalary : liveAccrued;
  const carry = carryInFor(periodYm, balances);
  const advances = close?.advanceAmount ?? 0;
  const paid = close?.paidAmount ?? 0;
  const bonuses = Math.max(0, close?.bonusAmount ?? 0);
  const penalties = Math.max(0, close?.penaltyAmount ?? 0);
  const toHand =
    balanceSalary == null
      ? null
      : remainingToHand(balanceSalary, carry, advances, paid, bonuses - penalties);

  useEffect(() => {
    if (!sheet || note === noteReady) return;
    const timer = window.setTimeout(() => {
      void fetch("/api/payouts/timesheet", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, periodYm, managerNote: note }),
      }).then((res) => {
        if (res.ok) setNoteReady(note);
        else setError("Не удалось сохранить комментарий");
      });
    }, 500);
    return () => window.clearTimeout(timer);
  }, [note, noteReady, sheet, userId, periodYm]);

  const monthAdvances = useMemo(
    () => (sheet?.advances ?? []).filter((row) => irkutskYm(row.issuedAt) === periodYm),
    [sheet, periodYm],
  );
  const monthTasks = useMemo(
    () => (sheet?.tasks ?? []).filter((row) => row.date.slice(0, 7) === periodYm),
    [sheet, periodYm],
  );
  const shifts = [...(payroll?.confirmed ?? []), ...(payroll?.pending ?? [])];
  const rentals = (payroll?.reimbursements ?? []).filter((row) => row.kind === "RENTAL");
  const shiftRentals = [
    ...rentals,
    ...(payroll?.pendingReimbursements ?? []).filter((row) => row.kind === "RENTAL"),
  ];
  const shiftGroups = groupShifts(shifts, shiftRentals);
  const groupedQuoteIds = new Set(shiftGroups.map((group) => group.quoteId));
  const compensations = (payroll?.reimbursements ?? []).filter(
    (row) => row.kind === "COMPENSATION",
  );
  const agencies = (payroll?.agencyConfirmed ?? []).filter((row) => row.agencyTotal > 0);
  const chips = [
    ["Оклад", payroll?.monthlySalary ?? 0],
    ["Смены", payroll?.confirmedAssignmentsTotal ?? 0],
    ["Монтаж", payroll?.confirmedMontageTotal ?? 0],
    ["Агентские", payroll?.confirmedAgencyTotal ?? 0],
    ["Аренда", payroll?.confirmedRentalTotal ?? 0],
    ["Компенсация", payroll?.confirmedCompensationTotal ?? 0],
    ["ГСМ", payroll?.confirmedFuelTotal ?? 0],
  ].filter(([, value]) => Number(value) > 0);
  const chart = payroll ? payrollChartModel(payroll) : null;

  async function saveEquipment(quoteId: string, expenseId: string | null, amount: number) {
    if (!expenseId && amount <= 0) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/payouts/timesheet", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          expenseId
            ? { expenseId, amount }
            : { userId, rentalQuoteId: quoteId, amount },
        ),
      });
      if (!res.ok) {
        setError("Не удалось записать аренду");
        return;
      }
      await load();
      onChanged();
    } finally {
      setBusy(false);
    }
  }

  async function saveShift(row: Shift, patch: Record<string, number | null>) {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/payouts/timesheet", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assignmentId: row.id, ...patch }),
      });
      if (!res.ok) {
        setError("Не удалось записать сумму");
        return;
      }
      await load();
      onChanged();
    } finally {
      setBusy(false);
    }
  }

  async function issueMoney(kind: "ADVANCE" | "BONUS" | "PENALTY", amount: number) {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/payouts/timesheet", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, periodYm, issueKind: kind, amount }),
      });
      if (!res.ok) {
        setError("Не удалось записать");
        return;
      }
      setAdvance("");
      await load();
      onChanged();
    } finally {
      setBusy(false);
    }
  }

  async function issueSalary(event: FormEvent) {
    event.preventDefault();
    const amount = Math.max(0, Number(pay) || 0);
    if (amount <= 0) {
      setError("Укажите сумму");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/payouts/timesheet", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, periodYm, issuePayment: amount }),
      });
      if (!res.ok) {
        setError("Не удалось выдать");
        return;
      }
      await load();
      onChanged();
    } finally {
      setBusy(false);
    }
  }

  async function cancelFreeExpense(id: string) {
    const comment = cancelNote.trim();
    if (!comment) {
      setError("Напишите причину отмены");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/payouts/timesheet", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId,
          voidFreeExpenseId: id,
          cancelComment: comment,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(typeof data.error === "string" ? data.error : "Не удалось отменить");
        return;
      }
      setCancelId(null);
      setCancelNote("");
      await load();
      onChanged();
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
      onChanged();
    } finally {
      setBusy(false);
    }
  }

  async function closeMonth() {
    if (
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
        body: JSON.stringify({ userId, periodYm, closeOnly: true }),
      });
      if (!res.ok) {
        setError("Не удалось закрыть месяц");
        return;
      }
      await load();
      onChanged();
    } finally {
      setBusy(false);
    }
  }

  return (
    <aside className="flex max-h-[calc(100vh-5.5rem)] flex-col overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--panel)]">
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        <button
          type="button"
          className="text-sm text-[var(--muted)] hover:text-[var(--ink)] xl:hidden"
          onClick={onBack}
        >
          ← К списку
        </button>
        <div className="mt-2 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-medium tracking-tight">
              {sheet?.user.name || "Сотрудник"}
            </h2>
            <p className="text-sm text-[var(--muted)]">{periodLabel}</p>
          </div>
          <div className="text-right">
            <p className="ui-label">К выдаче</p>
            <p
              className={`text-2xl font-medium tabular-nums ${
                toHand != null && toHand < 0 ? "text-[var(--danger)]" : "text-[var(--accent-deep)]"
              }`}
            >
              {toHand == null ? "…" : signedMoney(toHand)}
            </p>
          </div>
        </div>
        {balanceSalary != null ? (
          <p className="mt-2 text-xs text-[var(--muted)] tabular-nums">
            {[
              `начислено ${formatMoney(balanceSalary)}`,
              bonuses > 0 ? ` + премии ${formatMoney(bonuses)}` : "",
              penalties > 0 ? ` − штрафы ${formatMoney(penalties)}` : "",
              carry !== 0
                ? ` ${carry < 0 ? "−" : "+"} перенос ${formatMoney(Math.abs(carry))}`
                : "",
              advances > 0 ? ` − авансы ${formatMoney(advances)}` : "",
              paid > 0 ? ` − выдано ${formatMoney(paid)}` : "",
            ].join("")}
          </p>
        ) : null}
        {close?.closedAt ? (
          <p className="mt-1 text-xs text-[var(--muted)]">Месяц закрыт</p>
        ) : null}
        {error ? <p className="mt-2 text-sm text-[var(--danger)]">{error}</p> : null}

        {chips.length > 0 ? (
          <div className="mt-4 grid grid-cols-3 gap-2">
            {chips.map(([label, value]) => (
              <div key={String(label)} className="rounded-lg border border-[var(--line)] px-2 py-1.5">
                <p className="text-caption text-[var(--muted)]">{label}</p>
                <p className="text-sm tabular-nums">{formatMoney(Number(value))}</p>
              </div>
            ))}
          </div>
        ) : null}

        <label className="mt-4 block text-sm text-[var(--ink)]">
          Комментарий менеджера
          <textarea
            className="field mt-1 min-h-20 w-full resize-y text-sm"
            value={note}
            maxLength={2000}
            onChange={(event) => setNote(event.target.value)}
          />
        </label>

        {shiftGroups.length > 0 ? (
          <section className="mt-5">
            <h3 className="text-sm font-medium">Смены</h3>
            <div className="mt-2 divide-y divide-[var(--line)]">
              {shiftGroups.map((group) => {
                const open = openShifts.ids.has(group.key);
                return (
                  <div key={`${userId}:${group.key}`} className="py-2">
                    <div className="flex items-baseline gap-2">
                      <button
                        type="button"
                        className="min-w-0 flex-1 text-left"
                        aria-expanded={open}
                        onClick={() =>
                          setOpenShifts((prev) => {
                            const ids = new Set(prev.ids);
                            if (ids.has(group.key)) ids.delete(group.key);
                            else ids.add(group.key);
                            return { scope: prev.scope, ids };
                          })
                        }
                      >
                        <span className="flex items-baseline justify-between gap-2">
                          <span className="text-sm">
                            <span className="mr-1.5 text-[var(--muted)]">{open ? "▾" : "▸"}</span>
                            {group.event.quote.eventName || "Без названия"}
                          </span>
                          <span className="shrink-0 text-sm tabular-nums">
                            {formatMoney(group.total)}
                          </span>
                        </span>
                        <span className="mt-0.5 block pl-4 text-xs text-[var(--muted)]">
                          {group.event.quote.date || "—"} · {group.roles}
                        </span>
                      </button>
                      <Link
                        href={`/calculations/${group.quoteId}?tab=staff#event-staff`}
                        className="shrink-0 text-xs text-[var(--accent)]"
                      >
                        в смету
                      </Link>
                    </div>
                    <div className="pl-4">
                      <PayNote text={group.event.employeeNote ?? ""} />
                    </div>
                    {open ? (
                      <ShiftPayFields
                        row={group.event}
                        mounts={group.mounts}
                        equipment={group.equipment}
                        busy={busy}
                        onSave={saveShift}
                        onEquipment={(id, amount) => void saveEquipment(group.quoteId, id, amount)}
                      />
                    ) : null}
                  </div>
                );
              })}
            </div>
          </section>
        ) : null}

        {monthTasks.length > 0 ? (
          <section className="mt-5">
            <h3 className="text-sm font-medium">Задачи</h3>
            <div className="mt-2 space-y-2">
              {monthTasks.map((task) => (
                <div key={task.assigneeId} className="rounded-lg border border-[var(--line)] p-3">
                  <div className="flex justify-between gap-2 text-sm">
                    <span>{task.title}</span>
                    <span className="tabular-nums">{formatMoney(task.payoutAmount)}</span>
                  </div>
                  <PayNote text={task.employeeReport ?? ""} />
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {(payroll?.monthlySalary ?? 0) > 0 ? (
          <section className="mt-5">
            <h3 className="text-sm font-medium">Оклад</h3>
            <p className="mt-1 text-sm tabular-nums">{formatMoney(payroll?.monthlySalary ?? 0)}</p>
          </section>
        ) : null}

        {agencies.length > 0 ? (
          <section className="mt-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-medium">Агентские</h3>
              <div className="flex rounded-lg border border-[var(--line)] p-0.5" role="group">
                {(
                  [
                    ["sum", "Сумма"],
                    ["firms", "Фирмы"],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    className={`rounded-md px-2 py-1 text-xs ${
                      agencyMode === value
                        ? "bg-[var(--selected)] text-[var(--ink)]"
                        : "text-[var(--muted)]"
                    }`}
                    aria-pressed={agencyMode === value}
                    onClick={() => setAgencyMode(value)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <ul className="mt-2 space-y-1.5 text-sm">
              {agencies.map((row) => (
                <li key={row.id} className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0">
                    {row.quote.eventName || "Без названия"}
                    <span className="ml-2 text-xs text-[var(--muted)]">{row.quote.date}</span>
                  </span>
                  {agencyMode === "sum" ? (
                    <span className="shrink-0 tabular-nums">{formatMoney(row.agencyTotal)}</span>
                  ) : (
                    <span className="flex shrink-0 gap-2 text-xs tabular-nums">
                      {(row.byCompany ?? []).map((firm) => (
                        <span key={firm.company}>
                          <span className="text-[var(--muted)]">{firm.short}</span>{" "}
                          {formatMoney(firm.agency)}
                        </span>
                      ))}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {rentals.some((row) => !groupedQuoteIds.has(row.quote.id)) ? (
          <section className="mt-5">
            <h3 className="text-sm font-medium">Аренда</h3>
            <ul className="mt-2 space-y-1 text-sm">
              {rentals.filter((row) => !groupedQuoteIds.has(row.quote.id)).map((row) => (
                <li key={row.id}>
                  <div className="flex justify-between gap-2">
                    <span>{row.quote.eventName || "Без названия"}</span>
                    <span className="tabular-nums">{formatMoney(row.amount)}</span>
                  </div>
                  <PayNote text={employeeRentalComment(row.name)} />
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {compensations.length > 0 ? (
          <section className="mt-5">
            <h3 className="text-sm font-medium">Компенсации</h3>
            <ul className="mt-2 space-y-1 text-sm">
              {compensations.map((row) => {
                const paidLine = paidCompensationIds.has(row.id);
                const cancelled = Boolean(row.cancelled);
                return (
                  <li
                    key={row.id}
                    className={
                      cancelled
                        ? "rounded-md bg-[var(--table-head)] px-2 py-1.5 text-[var(--muted)]"
                        : row.detached
                          ? "rounded-md border border-dashed border-[var(--warning)] px-2 py-1.5"
                          : undefined
                    }
                  >
                    <div className="flex justify-between gap-2">
                      <span
                        className={
                          cancelled
                            ? undefined
                            : row.detached
                              ? "text-[var(--warning)]"
                              : undefined
                        }
                      >
                        {row.detached
                          ? "Вне учёта"
                          : row.quote.eventName || "Без названия"}
                      </span>
                      <span className="text-right tabular-nums">
                        {formatMoney(row.amount)}
                        <span className="block text-caption text-[var(--muted)]">
                          {cancelled
                            ? "Отменено"
                            : paidLine
                              ? "Выдано"
                              : "В сумме месяца"}
                        </span>
                      </span>
                    </div>
                    {cancelled ? (
                      <p className="mt-1 text-xs">{row.cancelComment}</p>
                    ) : (
                      <PayNote text={employeeCompensationComment(row.name)} />
                    )}
                    {row.detached && !cancelled && !close?.closedAt ? (
                      cancelId === row.id ? (
                        <div className="mt-2 space-y-2">
                          <p className="text-xs text-[var(--ink)]">
                            Сумма уйдёт из оплаты за месяц. В табеле строка
                            останется серой, с этой причиной.
                          </p>
                          <textarea
                            value={cancelNote}
                            onChange={(event) => setCancelNote(event.target.value)}
                            rows={2}
                            maxLength={500}
                            placeholder="Причина отмены"
                            className="w-full rounded-md border border-[var(--line)] bg-[var(--panel)] px-2 py-1.5 text-sm text-[var(--ink)]"
                          />
                          <div className="flex gap-2">
                            <button
                              type="button"
                              className="rounded-md bg-[var(--ink)] px-3 py-1.5 text-xs text-[var(--panel)] disabled:opacity-40"
                              disabled={busy || !cancelNote.trim()}
                              onClick={() => void cancelFreeExpense(row.id)}
                            >
                              Отменить расход
                            </button>
                            <button
                              type="button"
                              className="px-2 py-1.5 text-xs text-[var(--muted)]"
                              disabled={busy}
                              onClick={() => {
                                setCancelId(null);
                                setCancelNote("");
                              }}
                            >
                              Назад
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="mt-1 text-xs text-[var(--muted)] underline-offset-2 hover:underline"
                          disabled={busy}
                          onClick={() => {
                            setCancelId(row.id);
                            setCancelNote("");
                            setError("");
                          }}
                        >
                          Отменить
                        </button>
                      )
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}

        <section className="mt-5">
          <h3 className="text-sm font-medium">Авансы, премии, штрафы</h3>
          {monthAdvances.length === 0 ? (
            <p className="mt-1 text-xs text-[var(--muted)]">За этот месяц пусто</p>
          ) : (
            <ul className="mt-2 space-y-1 text-sm">
              {monthAdvances.map((row) => (
                <li key={row.id} className="flex items-center justify-between gap-2">
                  <span>{MONEY_LABEL[row.kind || "ADVANCE"] || "Аванс"}</span>
                  <span className="flex items-center gap-1">
                    <span
                      className={`tabular-nums ${row.kind === "PENALTY" ? "text-[var(--danger)]" : ""}`}
                    >
                      {row.kind === "PENALTY" ? "−" : ""}
                      {formatMoney(row.amount)}
                    </span>
                    {close?.closedAt ? null : (
                      <button
                        type="button"
                        className="flex size-8 items-center justify-center text-lg text-[var(--muted)]"
                        aria-label="Отменить"
                        disabled={busy}
                        onClick={() => void voidAdvance(row.id)}
                      >
                        ×
                      </button>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-2 flex flex-wrap items-end gap-2">
            <label className="text-caption text-[var(--muted)]">
              Сумма
              <input
                type="number"
                min={0}
                className="field mt-1 w-28"
                value={advance}
                onChange={(event) => setAdvance(event.target.value)}
              />
            </label>
            <button
              type="button"
              className="rounded-lg bg-[var(--solid)] px-3 py-2 text-sm text-[var(--on-solid)]"
              disabled={busy}
              onClick={() => {
                const amount = Math.max(0, Number(advance) || 0);
                if (amount <= 0) {
                  setError("Укажите сумму");
                  return;
                }
                void issueMoney(advanceKind, amount);
              }}
            >
              {advanceKind === "BONUS" ? "Премия" : advanceKind === "PENALTY" ? "Штраф" : "Аванс"}
            </button>
            <button
              type="button"
              className="text-xs text-[var(--muted)]"
              onClick={() =>
                setAdvanceKind((kind) =>
                  kind === "ADVANCE" ? "BONUS" : kind === "BONUS" ? "PENALTY" : "ADVANCE",
                )
              }
            >
              Сменить тип
            </button>
          </div>
        </section>

        <details className="mt-5">
          <summary className="cursor-pointer text-sm font-medium">Статистика</summary>
          {chart && (chart.slices.length > 0 || chart.eventRows.length > 0) ? (
            <div className="mt-3 grid gap-4">
              <PayrollCompositionChart
                slices={chart.slices.map((slice) => ({
                  name: slice.name,
                  value: slice.value,
                  fill: slice.fill,
                }))}
              />
              {chart.eventRows.length > 0 ? <PayrollEventsChart rows={chart.eventRows} /> : null}
            </div>
          ) : (
            <p className="mt-2 text-sm text-[var(--muted)]">Нет начислений за месяц</p>
          )}
          {(sheet?.series?.length ?? 0) > 0 ? (
            <ul className="mt-3 space-y-1 text-sm">
              {sheet?.series?.map((row) => (
                <li key={row.ym} className="flex justify-between gap-3 tabular-nums">
                  <span className="text-[var(--muted)]">{row.label}</span>
                  <span>
                    {formatMoney(row.accrued)}
                    <span className="text-[var(--muted)]"> / {formatMoney(row.paid)}</span>
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </details>
      </div>

      <form className="border-t border-[var(--line)] px-4 py-3" onSubmit={(event) => void issueSalary(event)}>
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-caption text-[var(--muted)]">
            Выдать
            <input
              type="number"
              min={0}
              className="field mt-1 w-32"
              value={pay}
              onChange={(event) => setPay(event.target.value)}
            />
          </label>
          <button
            type="submit"
            className="rounded-lg bg-[var(--solid)] px-3 py-2 text-sm text-[var(--on-solid)]"
            disabled={busy}
          >
            Выдать
          </button>
          <button
            type="button"
            className="text-sm text-[var(--muted)]"
            disabled={busy || Boolean(close?.closedAt)}
            onClick={() => void closeMonth()}
          >
            Закрыть месяц
          </button>
        </div>
      </form>
    </aside>
  );
}
