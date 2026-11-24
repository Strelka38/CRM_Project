import { irkutskDayKey, shiftDayKey } from "@/lib/timesheet-list";
import { DEFAULT_TIMEZONE } from "@/lib/timezone";

/** Свежий пульс: вкладка CRM открыта. */
export const ONLINE_WITHIN_MS = 90_000;
/** Пауза, после которой снова пишем «в сети», а не каждый пульс. */
export const PRESENCE_GAP_MS = 15 * 60_000;
/** Повторное открытие табеля в этом окне не плодит журнал. */
export const TIMESHEET_OPEN_GAP_MS = 10 * 60_000;

export function isOnline(lastSeenAt: Date | string | null, now = new Date()): boolean {
  if (!lastSeenAt) return false;
  const at = lastSeenAt instanceof Date ? lastSeenAt : new Date(lastSeenAt);
  if (Number.isNaN(at.getTime())) return false;
  const age = now.getTime() - at.getTime();
  return age >= 0 && age <= ONLINE_WITHIN_MS;
}

/** «только что», «5 мин назад», «сегодня 14:02» — часы Иркутска. */
export function formatActivityTime(
  raw: string | Date | null | undefined,
  now = new Date(),
): string {
  if (raw == null || raw === "") return "—";
  const date = raw instanceof Date ? raw : new Date(raw);
  if (Number.isNaN(date.getTime())) return "—";
  const diff = now.getTime() - date.getTime();
  if (diff < 60_000) return "только что";
  if (diff < 60 * 60_000) {
    const minutes = Math.floor(diff / 60_000);
    return `${minutes} мин назад`;
  }
  const day = irkutskDayKey(date);
  const today = irkutskDayKey(now);
  const time = new Intl.DateTimeFormat("ru-RU", {
    timeZone: DEFAULT_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
  if (day === today) return `сегодня ${time}`;
  if (day === shiftDayKey(today, -1)) return `вчера ${time}`;
  const short = new Intl.DateTimeFormat("ru-RU", {
    timeZone: DEFAULT_TIMEZONE,
    day: "numeric",
    month: "short",
  })
    .format(date)
    .replace(/\./g, "")
    .replace(/\u00a0/g, " ");
  return `${short} ${time}`;
}
