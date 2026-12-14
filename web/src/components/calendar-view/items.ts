import { lifecycleColor, type LifecycleStatus } from "@/components/ui/Badge";
import { ENTRY_KIND_COLORS, ENTRY_KIND_LABELS } from "@/lib/calendar-entries";
import { quoteCalendarCompanies } from "@/lib/catalog-owner";
import { addDays, parseEventDate, startOfDay } from "@/lib/dates";
import { resolveQuoteEventColor } from "@/lib/event-color";
import type { CalendarFilters } from "./filters";
import type { CalItem, CalendarEntryRow, Quote } from "./types";

/** Оплаченный счёт = завершённый проект. Отмена важнее оплаты. */
export function calendarQuoteStatus(q: Pick<Quote, "lifecycle" | "paid">): LifecycleStatus {
  if (q.lifecycle === "CANCELLED") return "CANCELLED";
  if (q.paid || q.lifecycle === "COMPLETED") return "COMPLETED";
  return q.lifecycle;
}

export function calendarStatusColor(status: LifecycleStatus): string {
  if (status === "CONFIRMED") return "var(--cal-green)";
  if (status === "CALCULATED") return "var(--ink)";
  if (status === "COMPLETED") return "var(--cal-completed)";
  return lifecycleColor(status);
}

export function calendarItemBarKind(item: CalItem): string {
  if (item.type === "entry" && item.entry.kind === "RENTAL") return "is-rental";
  if (item.type === "entry" && item.entry.kind === "TASK") return "is-task";
  return "";
}

export function quoteEventPaint(
  item: Extract<CalItem, { type: "quote" }>,
  vacant: boolean,
): {
  background: string;
  color: string;
  border?: string;
  boxShadow?: string;
} {
  const status = calendarQuoteStatus(item.quote);
  const outlined = status === "CALCULATED" || status === "CANCELLED";
  if (outlined) {
    return {
      background: "var(--panel)",
      color: "var(--ink)",
      border: `1px solid ${item.color}`,
      boxShadow: vacant
        ? "inset 0 0 0 2px var(--accent-ink)"
        : "inset 0 0 0 1px var(--bg)",
    };
  }
  return {
    background: item.color,
    color: item.ink,
  };
}

export function quoteLabel(q: Quote) {
  const title = q.eventName?.trim() || q.client?.trim() || "КП";
  if (q.lifecycle === "CANCELLED") return `ОТМЕНА ${title}`;
  return title;
}

export function quoteStaffHint(q: Quote) {
  if (!q.staffVacantCount) return "";
  return q.staffVacant
    ? `Нужно назначить: ${q.staffVacant}`
    : `Не назначено: ${q.staffVacantCount}`;
}

export function personName(u: {
  name: string;
  firstName?: string;
  lastName?: string;
}) {
  const fio = [u.lastName, u.firstName].filter(Boolean).join(" ").trim();
  return fio || u.name;
}

export function entryLabel(e: CalendarEntryRow) {
  if (e.kind === "DAY_OFF") {
    const u = e.assignees[0]?.user;
    const name = u ? personName(u) : "Выходной";
    return name;
  }
  if (e.kind === "TASK") return e.title || "Задача";
  const bits = [e.title?.trim(), e.client?.companyName].filter(Boolean);
  return bits.length ? `Аренда · ${bits.join(" · ")}` : "Аренда";
}

export function quoteBriefPreview(brief: string | undefined): string {
  return brief?.replace(/\s+/g, " ").trim() ?? "";
}

export function entryIsMine(e: CalendarEntryRow, meId?: string | null): boolean {
  if (!meId) return false;
  if (e.responsibleUser?.id === meId) return true;
  return e.assignees.some((a) => a.userId === meId);
}

/** Квоты и записи окна → полосы календаря с учётом фильтров. */
export function buildCalendarItems(
  quotes: Quote[],
  entries: CalendarEntryRow[],
  filters: CalendarFilters,
  meId?: string | null,
): CalItem[] {
  const list: CalItem[] = [];
  for (const q of quotes) {
    if (filters.mine && !q.mine) continue;
    const status = calendarQuoteStatus(q);
    const companies = quoteCalendarCompanies(
      q.calendarOwners,
      q.owner?.owners,
    );
    if (
      companies.length > 0 &&
      !companies.some((c) => filters.companies[c])
    ) {
      continue;
    }
    const tone = resolveQuoteEventColor(
      q.eventColor,
      q.owner?.eventColor,
      q.owner?.owners,
    );
    const eventStart = q.eventDate
      ? startOfDay(new Date(q.eventDate))
      : parseEventDate(q.date);
    if (!eventStart) continue;

    const days = Math.max(1, q.durationDays || 1);
    const eventEnd = addDays(eventStart, days - 1);
    const mount = parseEventDate(q.mountDate);
    const demount = parseEventDate(q.demountDate);
    const mountDays = Math.max(1, q.mountDurationDays || 1);
    const demountDays = Math.max(1, q.demountDurationDays || 1);

    const bounds = [eventStart, eventEnd];
    if (mount) {
      const m0 = startOfDay(mount);
      bounds.push(m0, addDays(m0, mountDays - 1));
    }
    if (demount) {
      const d0 = startOfDay(demount);
      bounds.push(d0, addDays(d0, demountDays - 1));
    }

    const start = bounds.reduce((a, b) => (a <= b ? a : b));
    const end = bounds.reduce((a, b) => (a >= b ? a : b));
    list.push({
      type: "quote",
      id: q.id,
      quote: q,
      start,
      end,
      label: quoteLabel(q),
      color: tone.fill || calendarStatusColor(status),
      ink: tone.ink,
      subtitle: quoteBriefPreview(q.brief),
    });
  }
  for (const e of entries) {
    if (!filters.kinds[e.kind]) continue;
    if (filters.mine && !entryIsMine(e, meId)) continue;
    const start = parseEventDate(e.date);
    if (!start) continue;
    const day = startOfDay(start);
    const days = Math.max(1, e.durationDays || 1);
    list.push({
      type: "entry",
      id: e.id,
      entry: e,
      start: day,
      end: addDays(day, days - 1),
      label: entryLabel(e),
      color: ENTRY_KIND_COLORS[e.kind],
      subtitle: ENTRY_KIND_LABELS[e.kind],
    });
  }
  return list;
}
