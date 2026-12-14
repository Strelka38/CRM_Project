/** Сортировка табеля сотрудника. Даты — ключ YYYY-MM-DD. */

export type TimesheetOrder = "soon" | "past";

/** «Веду» — мероприятия менеджера. «Смена» — где он сам в составе. */
export type TimesheetLens = "lead" | "staff";

export type TimesheetListItem = {
  dayKey: string;
  createdAt: string;
};

export type FreeExpenseListItem = {
  periodYm: string;
};

export function irkutskDayKey(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Irkutsk",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function shiftDayKey(key: string, days: number): string {
  const [year, month, day] = key.split("-").map(Number);
  if (!year || !month || !day) return key;
  const utc = new Date(Date.UTC(year, month - 1, day + days));
  return utc.toISOString().slice(0, 10);
}

/** Та же календарная дата через N месяцев. 31 января + 1 месяц = 28 февраля. */
export function addMonths(key: string, months: number): string {
  const [year, month, day] = key.split("-").map(Number);
  if (!year || !month || !day) return key;
  const targetMonth = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDay = new Date(
    Date.UTC(targetMonth.getUTCFullYear(), targetMonth.getUTCMonth() + 1, 0),
  ).getUTCDate();
  const clamped = Math.min(day, lastDay);
  return new Date(
    Date.UTC(targetMonth.getUTCFullYear(), targetMonth.getUTCMonth(), clamped),
  )
    .toISOString()
    .slice(0, 10);
}

/**
 * Комментарий, расход и аренду можно дописать в течение месяца после даты мероприятия,
 * даже если табель месяца уже закрыт.
 */
export function reportWindowOpen(dayKey: string, todayKey: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dayKey)) return false;
  if (dayKey > todayKey) return false;
  return todayKey <= addMonths(dayKey, 1);
}

/**
 * Менеджеру и админу табель показывает один слой за раз.
 * Остальным список не режем: своих мероприятий у них нет.
 */
export function timesheetByLens<T extends { kind: string }>(
  items: T[],
  lens: TimesheetLens,
  canLead: boolean,
): T[] {
  if (!canLead) return items;
  if (lens === "lead") return items.filter((item) => item.kind === "OWNED");
  return items.filter((item) => item.kind !== "OWNED");
}

/**
 * Ближайшие — вчера и всё, что впереди.
 * Прошедшие — мероприятия, после которых ещё не прошёл месяц.
 * Без даты не показываем.
 */
export function visibleTimesheet<T extends TimesheetListItem>(
  items: T[],
  todayKey: string,
  order: TimesheetOrder = "soon",
): T[] {
  const yesterday = shiftDayKey(todayKey, -1);
  return items.filter((item) => {
    if (!item.dayKey) return false;
    if (order === "past") return item.dayKey < todayKey && reportWindowOpen(item.dayKey, todayKey);
    return item.dayKey >= yesterday;
  });
}

export function sortTimesheet<T extends TimesheetListItem>(
  items: T[],
  order: TimesheetOrder,
): T[] {
  const copy = [...items];
  if (order === "past") {
    copy.sort(
      (a, b) =>
        b.dayKey.localeCompare(a.dayKey) || a.createdAt.localeCompare(b.createdAt),
    );
    return copy;
  }
  copy.sort(
    (a, b) =>
      a.dayKey.localeCompare(b.dayKey) || a.createdAt.localeCompare(b.createdAt),
  );
  return copy;
}

export function visibleFreeExpenses<T extends FreeExpenseListItem>(
  items: T[],
  closedMonths: ReadonlySet<string>,
): T[] {
  return items.filter((item) => !closedMonths.has(item.periodYm));
}
