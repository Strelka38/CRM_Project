/** Поля табеля на назначении задачи. Выплата менеджера сюда не входит. */
export type AssigneeTimesheetKeep = {
  payoutAmount: number;
  rentalAmount: number;
  rentalComment: string;
  expenseAmount: number;
  employeeReport: string;
  payoutWish: number;
  timesheetSeenAt: Date | null;
  briefSeenHash: string;
};

export function keepAssigneeTimesheet(
  row:
    | {
        payoutAmount: number;
        rentalAmount: number;
        rentalComment: string;
        expenseAmount: number;
        employeeReport: string;
        payoutWish: number;
        timesheetSeenAt: Date | null;
        briefSeenHash?: string | null;
      }
    | undefined,
): AssigneeTimesheetKeep {
  return {
    payoutAmount: row?.payoutAmount ?? 0,
    rentalAmount: row?.rentalAmount ?? 0,
    rentalComment: row?.rentalComment ?? "",
    expenseAmount: row?.expenseAmount ?? 0,
    employeeReport: row?.employeeReport ?? "",
    payoutWish: row?.payoutWish ?? 0,
    timesheetSeenAt: row?.timesheetSeenAt ?? null,
    briefSeenHash: row?.briefSeenHash ?? "",
  };
}

/** Дата календаря хранится как UTC-полночь. ДД.ММ.ГГГГ без сдвига пояса. */
export function calendarDayLabel(day: Date): string {
  const d = String(day.getUTCDate()).padStart(2, "0");
  const m = String(day.getUTCMonth() + 1).padStart(2, "0");
  const y = day.getUTCFullYear();
  return `${d}.${m}.${y}`;
}

export function calendarDayYm(day: Date): string {
  const y = day.getUTCFullYear();
  const m = String(day.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}
