import type { PayMode } from "@prisma/client";
import { parseEventDate } from "@/lib/dates";
import { irkutskDayKey, shiftDayKey } from "@/lib/timesheet-list";

export type AssignmentPayInput = {
  payMode: PayMode | "SHIFT" | "HOURLY";
  hours?: number | null;
  rateOverride?: number | null;
  hourlyRate: number;
  shiftRate: number;
  /** Премиальные за мероприятие */
  bonus?: number | null;
  /** Коэффициент смены, как она продана в смете. null — 1. */
  payCoef?: number | null;
};

/** Коэффициент смены: null, 0 и мусор — 1. */
export function payCoefValue(coef: number | null | undefined): number {
  const n = Number(coef);
  return coef != null && Number.isFinite(n) && n > 0 ? n : 1;
}

function rateBeforeCoef(a: AssignmentPayInput): number {
  if (a.rateOverride != null && !Number.isNaN(Number(a.rateOverride))) {
    return Math.max(0, Number(a.rateOverride));
  }
  if (a.payMode === "HOURLY") {
    const hours = Math.max(0, Number(a.hours) || 0);
    return hours * Math.max(0, Number(a.hourlyRate) || 0);
  }
  return Math.max(0, Number(a.shiftRate) || 0);
}

/** Base pay for one specialty assignment: (ставка смены / часовка / override) × коэф. */
export function calcAssignmentBasePay(a: AssignmentPayInput): number {
  return Math.round(rateBeforeCoef(a) * payCoefValue(a.payCoef) * 100) / 100;
}

/** Ставка из карточки, без подмены на мероприятии и без коэффициента. */
export function shiftBaseRate(
  a: Pick<AssignmentPayInput, "payMode" | "hours" | "hourlyRate" | "shiftRate">,
): number {
  return Math.round(
    calcAssignmentBasePay({
      payMode: a.payMode,
      hours: a.hours,
      rateOverride: null,
      hourlyRate: a.hourlyRate,
      shiftRate: a.shiftRate,
    }),
  );
}

export type DutyPaySource = "rate" | "montage" | "demontage";

/** Одно поле: либо монтаж, либо демонтаж. Вместе в одну ячейку не склеивается. */
export type DutyPayCell = {
  label: "Монтаж" | "Демонтаж";
  source: DutyPaySource;
  /** null — поле пустое. Серым может стоять база из карточки. */
  value: number | null;
  /** 0 — подсказки нет. */
  base: number;
  /** Только демонтаж: старая сумма лежала в колонке монтажа. */
  demountOnly: boolean;
};

/**
 * Отдельные ячейки монтажа и демонтажа.
 * Свои суммы в колонках показываются как есть, даже если заданы обе.
 * Ставка выхода подставляется только когда на эту работу отдельной суммы нет:
 * у одного демонтажа или одного монтажа.
 */
export function dutyPayCells(row: MountDutyRow & {
  payMode?: AssignmentPayInput["payMode"];
  hours?: number | null;
  hourlyRate?: number;
  shiftRate?: number;
  rateOverride?: number | null;
  montageAmount?: number | null;
  demontageAmount?: number | null;
}): DutyPayCell[] {
  const duty = dutyFlags(row);
  const demountOnly = duty.onDemount && !duty.onMount;
  const mountOnly = duty.onMount && !duty.onDemount;
  const base = shiftBaseRate({
    payMode: row.payMode ?? "SHIFT",
    hours: row.hours,
    hourlyRate: row.hourlyRate ?? 0,
    shiftRate: row.shiftRate ?? 0,
  });
  const rate =
    row.rateOverride == null || Number.isNaN(Number(row.rateOverride))
      ? null
      : Math.max(0, Number(row.rateOverride));
  const montage = Math.max(0, Number(row.montageAmount) || 0);
  const demontage = Math.max(0, Number(row.demontageAmount) || 0);
  const cells: DutyPayCell[] = [];

  if (duty.onMount) {
    if (mountOnly && montage === 0) {
      cells.push({ label: "Монтаж", source: "rate", value: rate, base, demountOnly: false });
    } else {
      cells.push({
        label: "Монтаж",
        source: "montage",
        value: montage > 0 ? montage : null,
        base: 0,
        demountOnly: false,
      });
    }
  }

  if (duty.onDemount) {
    if (demountOnly && demontage === 0) {
      cells.push({
        label: "Демонтаж",
        source: montage > 0 ? "montage" : "rate",
        value: montage > 0 ? montage : rate,
        base,
        demountOnly: true,
      });
    } else {
      cells.push({
        label: "Демонтаж",
        source: "demontage",
        value: demontage > 0 ? demontage : null,
        base: 0,
        demountOnly: false,
      });
    }
  }

  return cells;
}

/** Правка одной ячейки — в ту колонку, откуда цифра взята. Вторую сумму не затирает. */
export function commitDutyPay(
  field: Pick<DutyPayCell, "source" | "demountOnly">,
  raw: string,
): { rateOverride?: number | null; montageAmount?: number; demontageAmount?: number } {
  const trimmed = raw.trim().replace(/\s/g, "").replace(",", ".");
  if (field.source === "rate") {
    if (trimmed === "") return { rateOverride: null };
    return { rateOverride: Math.max(0, Number(trimmed) || 0) };
  }
  const amount = Math.max(0, Number(trimmed) || 0);
  if (field.source === "montage" && field.demountOnly) {
    return { demontageAmount: amount, montageAmount: 0 };
  }
  if (field.source === "demontage") return { demontageAmount: amount };
  return { montageAmount: amount };
}

/** Pay including премиальные. */
export function calcAssignmentPay(a: AssignmentPayInput): number {
  return (
    calcAssignmentBasePay(a) + Math.max(0, Number(a.bonus) || 0)
  );
}

type MountDutyRow = {
  kind?: string | null;
  onMount?: boolean | null;
  onDemount?: boolean | null;
};

/** Маркеры М/Д. Пустая пара — оба дня, как у монтажника по умолчанию. */
export function dutyFlags(row: MountDutyRow): { onMount: boolean; onDemount: boolean } {
  const onMount = row.onMount !== false;
  const onDemount = row.onDemount !== false;
  if (!onMount && !onDemount) return { onMount: true, onDemount: true };
  return { onMount, onDemount };
}

export type OccupationPart = MountDutyRow & {
  specialtyName?: string | null;
  montageAmount?: number | null;
  demontageAmount?: number | null;
};

/**
 * Роль под названием мероприятия.
 * Смена остаётся должностью. «Монтаж» и «Демонтаж» добавляются, если человек
 * отмечен на этой работе отдельно от смены или по ней введена сумма.
 * Одно монтажное назначение подписывается по флагам М/Д, не по специальности:
 * она может называться «Демонтаж», пока человек только на монтаже.
 */
export function occupationLabel(parts: OccupationPart[]): string {
  const shifts = parts.filter((part) => part.kind !== "MOUNT");
  const mounts = parts.filter((part) => part.kind === "MOUNT");

  let montage = false;
  let demontage = false;

  if (shifts.length === 0) {
    const rows = mounts.length > 0 ? mounts : parts;
    for (const row of rows) {
      const duty = dutyFlags(row);
      if (duty.onMount) montage = true;
      if (duty.onDemount) demontage = true;
    }
  } else {
    for (const row of mounts) {
      const duty = dutyFlags(row);
      if (duty.onMount) montage = true;
      if (duty.onDemount) demontage = true;
    }
    // Суммы на смене. Флаги смены по умолчанию оба true — это не отметка М/Д.
    // Сумма на монтажном назначении уже покрыта его флагами; старая сумма
    // только-демонтажа лежит в поле «Монтаж», но флаг onDemount её и так показывает.
    for (const row of shifts) {
      if (money(row.montageAmount) > 0) montage = true;
      if (money(row.demontageAmount) > 0) demontage = true;
    }
  }

  const duties: string[] = [];
  if (montage) duties.push("Монтаж");
  if (demontage) duties.push("Демонтаж");

  const names = [
    ...new Set(
      shifts.map((part) => (part.specialtyName || "").trim()).filter(Boolean),
    ),
  ];
  if (names.length === 0) return duties.join(" · ");
  return [...names, ...duties].join(" · ");
}

/** Был и на монтаже, и на демонтаже. */
export function coversBothDuties(row: MountDutyRow): boolean {
  const { onMount, onDemount } = dutyFlags(row);
  return onMount && onDemount;
}

/** Монтажник на обоих днях, без смены на мероприятии. */
export function bothMountDuties(row: MountDutyRow): boolean {
  return row.kind === "MOUNT" && coversBothDuties(row);
}

function money(value: number | null | undefined): number {
  return Math.max(0, Number(value) || 0);
}

/**
 * Смена в доходе сотрудника. `pay` уже включает премию мероприятия,
 * в том числе если человек выходил только на монтаж.
 */
export function employeeShiftPay(row: MountDutyRow & {
  pay: number;
  bonus?: number | null;
}): number {
  return money(row.pay);
}

/** Сумма монтажа, если сотрудник был на монтаже. */
export function countedMontageAmount(row: MountDutyRow & {
  montageAmount?: number | null;
}): number {
  if (!dutyFlags(row).onMount) return 0;
  return money(row.montageAmount);
}

/**
 * Сумма демонтажа, если сотрудник был на демонтаже.
 * Только демонтаж и пустое поле демонтажа — старая сумма из «Монтаж».
 */
export function countedDemontageAmount(row: MountDutyRow & {
  montageAmount?: number | null;
  demontageAmount?: number | null;
}): number {
  const { onMount, onDemount } = dutyFlags(row);
  if (!onDemount) return 0;
  const dedicated = money(row.demontageAmount);
  if (onMount) return dedicated;
  return dedicated > 0 ? dedicated : money(row.montageAmount);
}

/** ГСМ — доп. доход по мероприятию, в калькуляцию не входит. */
export function countedFuelAmount(row: { fuelAmount?: number | null }): number {
  return money(row.fuelAmount);
}

/** Доход сотрудника по одному мероприятию: смена, монтаж, демонтаж и ГСМ. */
export function employeeEventPay(row: MountDutyRow & {
  pay: number;
  bonus?: number | null;
  montageAmount?: number | null;
  demontageAmount?: number | null;
  fuelAmount?: number | null;
}): number {
  return Math.round(
    employeeShiftPay(row) +
      countedMontageAmount(row) +
      countedDemontageAmount(row) +
      countedFuelAmount(row),
  );
}

/**
 * Итог «Моя ЗП»: оклад + estimatedSalary.
 * estimatedSalary — это confirmedTotal страницы зарплаты
 * (смены, монтаж, агентские и то, что та страница уже кладёт в итог).
 */
export function payrollGrandTotal(
  monthlySalary: number,
  estimatedSalary: number,
): number {
  return (Number(monthlySalary) || 0) + (Number(estimatedSalary) || 0);
}

export type PayrollShiftBucket = "accrued" | "expected";

/**
 * Куда попадает смена в «Моя ЗП».
 * accrued — «Начисления»: COMPLETED и CONFIRMED, у которых день окончания раньше сегодня.
 * expected — «Ожидаемые»: CALCULATED и CONFIRMED, которые идут сегодня или позже.
 * Отмена и прочие статусы — null, в эти разделы не входят.
 * Сумма считается только в одном разделе.
 */
export function payrollShiftBucket(
  lifecycle: string,
  eventEndDay: string,
  todayDay: string,
): PayrollShiftBucket | null {
  if (lifecycle === "COMPLETED") return "accrued";
  if (lifecycle === "CALCULATED") return "expected";
  if (lifecycle === "CONFIRMED") {
    if (eventEndDay && eventEndDay >= todayDay) return "expected";
    return "accrued";
  }
  return null;
}

type QuoteEventSpan = {
  eventDate?: Date | string | null;
  date?: string | null;
  durationDays?: number | null;
};

function spanDays(durationDays: number | null | undefined): number {
  const n = Number(durationDays);
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(366, Math.round(n));
}

function labeledDay(raw: string | null | undefined): string {
  if (!raw) return "";
  const s = raw.trim();
  const iso = s.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const ru = s.match(/(\d{1,2})[./](\d{1,2})[./](\d{2,4})/);
  if (!ru) return "";
  let year = Number(ru[3]);
  if (year < 100) year += 2000;
  const month = String(Number(ru[2])).padStart(2, "0");
  const day = String(Number(ru[1])).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function eventStartDay(quote: QuoteEventSpan): string {
  const raw = quote.eventDate;
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return irkutskDayKey(raw);
  }
  if (typeof raw === "string" && raw.trim()) {
    if (raw.includes("T")) {
      const parsed = new Date(raw);
      if (!Number.isNaN(parsed.getTime())) return irkutskDayKey(parsed);
    }
    const labeled = labeledDay(raw);
    if (labeled) return labeled;
    const parsed = parseEventDate(raw);
    if (parsed) return irkutskDayKey(parsed);
  }
  return labeledDay(quote.date);
}

/** Последний день мероприятия: eventDate или дата сметы плюс durationDays. */
export function quoteEventEndDay(quote: QuoteEventSpan): string {
  const start = eventStartDay(quote);
  if (!start) return "";
  const extra = spanDays(quote.durationDays) - 1;
  return extra > 0 ? shiftDayKey(start, extra) : start;
}
