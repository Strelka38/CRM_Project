/** Состояние чата мероприятия. Без Prisma — можно звать из тестов. */

export const CHAT_ARCHIVE_AFTER_MS = 30 * 24 * 60 * 60 * 1000;

export type EventChatPhase = "open" | "closed" | "archived";

export function eventChatPhase(
  quote: { lifecycle: string; completedAt: Date | null },
  now = Date.now(),
): EventChatPhase {
  if (quote.lifecycle !== "COMPLETED") return "open";
  const closedAt = quote.completedAt?.getTime();
  if (closedAt == null || now - closedAt < CHAT_ARCHIVE_AFTER_MS) return "closed";
  return "archived";
}

export function chatWriteError(phase: EventChatPhase): string | null {
  if (phase === "open") return null;
  if (phase === "archived") return "Чат в архиве: остался только текст";
  return "Мероприятие завершено — писать уже нельзя";
}
