import type { PayMode } from "@prisma/client";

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

/** Был и на монтаже, и на демонтаже. */
export function coversBothDuties(row: MountDutyRow): boolean {
  let onMount = row.onMount !== false;
  let onDemount = row.onDemount !== false;
  if (!onMount && !onDemount) {
    onMount = true;
    onDemount = true;
  }
  return onMount && onDemount;
}

/** Только монтаж и демонтаж, без смены на мероприятии. Премия в оплату не входит. */
export function bothMountDuties(row: MountDutyRow): boolean {
  return row.kind === "MOUNT" && coversBothDuties(row);
}

function money(value: number | null | undefined): number {
  return Math.max(0, Number(value) || 0);
}

/**
 * Смена в доходе сотрудника.
 * На монтаже и демонтаже вместе премия в эту сумму не входит.
 */
export function employeeShiftPay(row: MountDutyRow & {
  pay: number;
  bonus?: number | null;
}): number {
  const pay = money(row.pay);
  if (!bothMountDuties(row)) return pay;
  return Math.max(0, pay - money(row.bonus));
}

/** Демонтаж отдельной суммой, если сотрудник был и на монтаже, и на демонтаже. */
export function countedDemontageAmount(row: MountDutyRow & {
  demontageAmount?: number | null;
}): number {
  if (!coversBothDuties(row)) return 0;
  return money(row.demontageAmount);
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
      money(row.montageAmount) +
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
