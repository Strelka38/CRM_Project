/**
 * Баланс «К выдаче» между закрытыми месяцами.
 *
 * issued = сумма в «Сколько выдано» + авансы, уже записанные в этот месяц
 * carryOut = importedSalary - issued
 *   плюс — недоплата, минус — аванс / переплата
 * кВыдаче(month) = salaryOfThatMonth + carryIn - авансы этого месяца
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

/** Сколько уже выдано к моменту закрытия: касса закрытия + авансы. */
export function issuedAmount(paidAmount: number, advanceAmount: number): number {
  return Math.max(0, Number(paidAmount) || 0) + Math.max(0, Number(advanceAmount) || 0);
}

/** carryOut = importedSalary - issued */
export function carryOutAmount(
  importedSalary: number,
  paidAmount: number,
  advanceAmount: number,
): number {
  return (Number(importedSalary) || 0) - issuedAmount(paidAmount, advanceAmount);
}

export function carryOutOf(row: MonthCloseBalance): number | null {
  if (!row.closedAt || row.importedSalary == null || Number.isNaN(Number(row.importedSalary))) {
    return null;
  }
  return carryOutAmount(row.importedSalary, row.paidAmount, row.advanceAmount);
}

export function carryInFor(periodYm: string, closes: MonthCloseBalance[]): number {
  const prev = previousPeriodYm(periodYm);
  if (!prev) return 0;
  const row = closes.find((close) => close.periodYm === prev);
  if (!row) return 0;
  return carryOutOf(row) ?? 0;
}

/** К выдаче: итог месяца + перенос − авансы, уже выданные в этом месяце. */
export function amountToHand(salary: number, carryIn: number, advances = 0): number {
  return (Number(salary) || 0) + (Number(carryIn) || 0) - Math.max(0, Number(advances) || 0);
}

/** Остаток кассы: формула табеля минус уже выданная в этом месяце зарплата. */
export function remainingToHand(
  salary: number,
  carryIn: number,
  advances = 0,
  paid = 0,
): number {
  return amountToHand(salary, carryIn, advances) - Math.max(0, Number(paid) || 0);
}
