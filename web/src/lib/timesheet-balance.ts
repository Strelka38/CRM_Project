/**
 * Баланс «К выдаче» между закрытыми месяцами.
 *
 * issued = сумма в «Сколько выдано» + авансы, уже записанные в этот месяц
 * adjust = премии − штрафы месяца (в importedSalary не входят)
 * carryOut = importedSalary + adjust - issued
 *   плюс — недоплата, минус — аванс / переплата
 * кВыдаче(month) = salaryOfThatMonth + adjust + carryIn - авансы этого месяца
 * carryIn = carryOut предыдущего закрытого месяца
 *
 * debtAmount старых строк сюда не входит.
 */

export type MonthCloseBalance = {
  periodYm: string;
  /** null — закрытие до импорта итога, перенос не считается */
  importedSalary: number | null;
  paidAmount: number;
  advanceAmount: number;
  bonusAmount?: number;
  penaltyAmount?: number;
  closedAt: string | null;
};

export function previousPeriodYm(periodYm: string): string | null {
  const match = /^(\d{4})-(\d{2})$/.exec(periodYm);
  if (!match) return null;
  let year = Number(match[1]);
  let month = Number(match[2]);
  if (month < 1 || month > 12) return null;
  month -= 1;
  if (month < 1) {
    month = 12;
    year -= 1;
  }
  return `${year}-${String(month).padStart(2, "0")}`;
}

function positive(value: number | null | undefined): number {
  return Math.max(0, Number(value) || 0);
}

/** Премии минус штрафы месяца. */
export function monthAdjustment(
  row: Pick<MonthCloseBalance, "bonusAmount" | "penaltyAmount"> | null | undefined,
): number {
  return positive(row?.bonusAmount) - positive(row?.penaltyAmount);
}

/** Сколько уже выдано к моменту закрытия: касса закрытия + авансы. */
export function issuedAmount(paidAmount: number, advanceAmount: number): number {
  return positive(paidAmount) + positive(advanceAmount);
}

/** carryOut = importedSalary + adjust - issued */
export function carryOutAmount(
  importedSalary: number,
  paidAmount: number,
  advanceAmount: number,
  adjust = 0,
): number {
  return (
    (Number(importedSalary) || 0) +
    (Number(adjust) || 0) -
    issuedAmount(paidAmount, advanceAmount)
  );
}

export function carryOutOf(row: MonthCloseBalance): number | null {
  if (!row.closedAt || row.importedSalary == null || Number.isNaN(Number(row.importedSalary))) {
    return null;
  }
  return carryOutAmount(
    row.importedSalary,
    row.paidAmount,
    row.advanceAmount,
    monthAdjustment(row),
  );
}

export function carryInFor(periodYm: string, closes: MonthCloseBalance[]): number {
  const prev = previousPeriodYm(periodYm);
  if (!prev) return 0;
  const row = closes.find((close) => close.periodYm === prev);
  if (!row) return 0;
  return carryOutOf(row) ?? 0;
}

/** К выдаче: итог месяца + премии − штрафы + перенос − авансы этого месяца. */
export function amountToHand(
  salary: number,
  carryIn: number,
  advances = 0,
  adjust = 0,
): number {
  return (
    (Number(salary) || 0) +
    (Number(adjust) || 0) +
    (Number(carryIn) || 0) -
    positive(advances)
  );
}

/** Остаток кассы: формула табеля минус уже выданная в этом месяце зарплата. */
export function remainingToHand(
  salary: number,
  carryIn: number,
  advances = 0,
  paid = 0,
  adjust = 0,
): number {
  return amountToHand(salary, carryIn, advances, adjust) - positive(paid);
}
