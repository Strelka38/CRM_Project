import { startOfDay } from "@/lib/dates";

export type EventPayTone = "none" | "yellow" | "red";

const DAY_MS = 86_400_000;

/**
 * Подтверждённая смета в кассе мероприятий.
 * Дата ещё не прошла — без подсветки.
 * Дата прошла и счёт не оплачен — жёлтый.
 * Не оплачено больше 14 дней после даты — красный.
 */
export function eventPayTone(
  eventDate: Date | null,
  paid: boolean,
  now = new Date(),
): EventPayTone {
  if (paid || !eventDate || Number.isNaN(eventDate.getTime())) return "none";
  const days = Math.floor(
    (startOfDay(now).getTime() - startOfDay(eventDate).getTime()) / DAY_MS,
  );
  if (days <= 0) return "none";
  if (days > 14) return "red";
  return "yellow";
}
