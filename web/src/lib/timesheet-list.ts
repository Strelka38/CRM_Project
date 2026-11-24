/** Сортировка табеля сотрудника. Даты — ключ YYYY-MM-DD. */

export type TimesheetOrder = "soon" | "new";

export type TimesheetListItem = {
  dayKey: string;
  createdAt: string;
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

/** Вчера и всё, что впереди. Без даты в «Ближайших» не показываем: их не к чему прислонить. */
export function visibleTimesheet<T extends TimesheetListItem>(
  items: T[],
  todayKey: string,
  order: TimesheetOrder = "soon",
): T[] {
  const yesterday = shiftDayKey(todayKey, -1);
  return items.filter((item) => {
    if (!item.dayKey) return order === "new";
    return item.dayKey >= yesterday;
  });
}

export function sortTimesheet<T extends TimesheetListItem>(
  items: T[],
  order: TimesheetOrder,
): T[] {
  const copy = [...items];
  if (order === "new") {
    copy.sort(
      (a, b) =>
        b.createdAt.localeCompare(a.createdAt) || a.dayKey.localeCompare(b.dayKey),
    );
    return copy;
  }
  copy.sort(
    (a, b) =>
      a.dayKey.localeCompare(b.dayKey) || a.createdAt.localeCompare(b.createdAt),
  );
  return copy;
}
