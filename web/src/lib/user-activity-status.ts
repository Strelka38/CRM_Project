import { briefChanged } from "@/lib/brief-seen";
import { parseEventDate } from "@/lib/dates";
import { calendarDayYm } from "@/lib/task-timesheet";
import { irkutskDayKey, shiftDayKey } from "@/lib/timesheet-list";

export type TimesheetAttentionInput = {
  userId: string;
  title: string;
  dayKey: string;
  locked: boolean;
  seen: boolean;
  brief: string;
  briefSeenHash: string;
};

export type AttentionHit = {
  userId: string;
  title: string;
  reason: "shift" | "brief";
};

export function quoteDayKey(eventDate: Date | null, dateLabel: string): string {
  if (eventDate instanceof Date && !Number.isNaN(eventDate.getTime())) {
    return irkutskDayKey(eventDate);
  }
  const parsed = parseEventDate(dateLabel);
  return parsed ? irkutskDayKey(parsed) : "";
}

export function quotePeriodYm(eventDate: Date | null, dateLabel: string): string {
  if (eventDate instanceof Date && !Number.isNaN(eventDate.getTime())) {
    return calendarDayYm(eventDate);
  }
  const parsed = parseEventDate(dateLabel);
  return parsed ? calendarDayYm(parsed) : "";
}

export function timesheetItemTitle(name: string, proposalNumber = ""): string {
  const title = name.trim();
  if (title) return title;
  const num = proposalNumber.trim();
  return num ? `№${num}` : "Смена";
}

/**
 * Текущее окно табеля (вчера и вперёд), без закрытых месяцев.
 * Смена без открытия — «не открыл». ТЗ, которое уже видели и которое сменилось,
 * или отмеченная смена без отпечатка текста — «не прочитал обновление».
 */
export function timesheetAttention(
  items: TimesheetAttentionInput[],
  todayKey: string,
): AttentionHit[] {
  const yesterday = shiftDayKey(todayKey, -1);
  const hits: AttentionHit[] = [];
  for (const item of items) {
    if (item.locked || !item.dayKey || item.dayKey < yesterday) continue;
    if (!item.seen) {
      hits.push({ userId: item.userId, title: item.title, reason: "shift" });
    }
    if (briefNeedsRead(item)) {
      hits.push({ userId: item.userId, title: item.title, reason: "brief" });
    }
  }
  return hits;
}

function briefNeedsRead(item: TimesheetAttentionInput): boolean {
  const brief = item.brief.trim();
  if (!brief) return false;
  if (briefChanged(item.briefSeenHash, brief)) return true;
  return Boolean(item.seen && !item.briefSeenHash);
}

export function timesheetReadLog(opts: {
  title: string;
  wasUnseen: boolean;
  previousHash: string;
  brief: string;
  markedSeen: boolean;
  markedBrief: boolean;
}): { kind: "BRIEF_READ" | "SHIFT_SEEN"; summary: string } | null {
  const brief = opts.brief.trim();
  const changed = briefChanged(opts.previousHash, brief);
  const firstBrief =
    opts.markedBrief && !opts.previousHash && brief.length > 0 && !opts.wasUnseen;
  if (opts.markedBrief && (changed || firstBrief)) {
    return {
      kind: "BRIEF_READ",
      summary: changed
        ? `Прочитал обновление в табеле: ${opts.title}`
        : `Прочитал ТЗ в табеле: ${opts.title}`,
    };
  }
  if (opts.markedSeen && opts.wasUnseen) {
    return {
      kind: "SHIFT_SEEN",
      summary: `Открыл в табеле: ${opts.title}`,
    };
  }
  return null;
}
