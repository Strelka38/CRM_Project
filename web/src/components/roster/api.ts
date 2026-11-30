import type { RosterItem, RosterPerson } from "@/lib/roster";
import type {
  CalendarBusyConflict,
  DayOffConflict,
  ScheduleConflict,
} from "./types";

export type RosterResponse = {
  ok: boolean;
  data: {
    items?: RosterItem[];
    people?: RosterPerson[];
    freelancers?: RosterPerson[];
    error?: string;
  } | null;
};

export async function fetchRoster(
  from: string,
  to: string,
  month: string,
): Promise<RosterResponse> {
  const res = await fetch(
    `/api/roster?from=${from}&to=${to}&month=${encodeURIComponent(month)}`,
  );
  const data = (await res.json().catch(() => null)) as RosterResponse["data"];
  return { ok: res.ok, data };
}

/** Пересечения сотрудника с другими сметами / выходными; null, если проверка не ответила. */
export async function fetchAssignmentConflicts(
  quoteId: string,
  userId: string,
): Promise<{
  conflicts?: ScheduleConflict[];
  dayOffs?: DayOffConflict[];
  calendarBusy?: CalendarBusyConflict[];
} | null> {
  const res = await fetch(
    `/api/quotes/${quoteId}/assignments/conflicts?userId=${encodeURIComponent(userId)}`,
  );
  if (!res.ok) return null;
  return (await res.json()) as {
    conflicts?: ScheduleConflict[];
    dayOffs?: DayOffConflict[];
    calendarBusy?: CalendarBusyConflict[];
  };
}
