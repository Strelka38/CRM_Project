import { addDays, formatDateKey, parseEventDate, startOfDay } from "@/lib/dates";
import {
  eventDayIndexForDate,
  eventStartDate,
  isRosterFringeItem,
  packRosterGroupSkyline,
  packRosterLanes,
  solidRosterColumnHeights,
  type RosterItem,
  type RosterKind,
} from "@/lib/roster";
import type { Density, RosterSeg } from "./types";

export const WEEKDAY_LABELS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];

export const KIND_ORDER: RosterKind[] = ["EVENT", "RENTAL", "TASK"];

export function startOfWeekMonday(d: Date) {
  const day = startOfDay(d);
  return addDays(day, -((day.getDay() + 6) % 7));
}

export function buildDayRange(start: Date, count: number): Date[] {
  const s = startOfDay(start);
  return Array.from({ length: count }, (_, i) => addDays(s, i));
}

export function formatRosterRange(start: Date, end: Date) {
  const sameMonth =
    start.getMonth() === end.getMonth() &&
    start.getFullYear() === end.getFullYear();
  if (sameMonth) {
    return `${start.getDate()}–${end.getDate()} ${start.toLocaleDateString("ru-RU", {
      month: "long",
      year: "numeric",
    })}`;
  }
  const from = start.toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "short",
  });
  const to = end.toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  return `${from} – ${to}`;
}

export function assignLanes(segs: Omit<RosterSeg, "lane">[]): RosterSeg[] {
  return packRosterLanes(segs);
}

export function groupKey(item: RosterItem): string {
  return item.quoteId || item.entryId || item.title || item.id;
}

export function colRangeOf(group: Array<{ startCol: number; span: number }>) {
  const startCol = Math.min(...group.map((s) => s.startCol));
  const endExclusive = Math.max(...group.map((s) => s.startCol + s.span));
  return { startCol, endExclusive };
}

export function appendGroupedLanes(
  out: RosterSeg[],
  segs: Omit<RosterSeg, "lane">[],
  colHeight: number[],
) {
  if (segs.length === 0) return;
  const groups = new Map<string, Omit<RosterSeg, "lane">[]>();
  for (const seg of segs) {
    const key = groupKey(seg.item);
    const list = groups.get(key) || [];
    list.push(seg);
    groups.set(key, list);
  }
  const ordered = [...groups.entries()].sort((a, b) => {
    const aCore = a[1].filter((s) => !isRosterFringeItem(s.item));
    const bCore = b[1].filter((s) => !isRosterFringeItem(s.item));
    const aRange = colRangeOf(aCore.length ? aCore : a[1]);
    const bRange = colRangeOf(bCore.length ? bCore : b[1]);
    if (aRange.startCol !== bRange.startCol) {
      return aRange.startCol - bRange.startCol;
    }
    const aSpan = aRange.endExclusive - aRange.startCol;
    const bSpan = bRange.endExclusive - bRange.startCol;
    if (aSpan !== bSpan) return bSpan - aSpan;
    const aTitle = a[1][0]?.item.title || "";
    const bTitle = b[1][0]?.item.title || "";
    return aTitle.localeCompare(bTitle, "ru");
  });

  for (const [, group] of ordered) {
    const core = group.filter((s) => !isRosterFringeItem(s.item));
    const fringe = group.filter((s) => isRosterFringeItem(s.item));
    const { startCol, endExclusive } = colRangeOf(group);
    const width = Math.max(0, endExclusive - startCol);
    const columnHeights = Array.from({ length: width }, () => 0);
    const laid = core.length > 0 ? assignLanes(core) : [];

    if (core.length > 0 || fringe.length > 0) {
      for (let i = 0; i < width; i++) columnHeights[i] = 1;
    }
    if (core.length > 0) {
      for (const s of laid) {
        for (let c = s.startCol; c < s.startCol + s.span; c++) {
          const idx = c - startCol;
          if (idx < 0 || idx >= width) continue;
          columnHeights[idx] = Math.max(columnHeights[idx]!, 2 + s.lane);
        }
      }
    }

    const fringeLaid = [...fringe].sort((a, b) => {
      if (a.startCol !== b.startCol) return a.startCol - b.startCol;
      if (a.span !== b.span) return b.span - a.span;
      return (a.item.role || "").localeCompare(b.item.role || "", "ru");
    });
    const fringeLanes: number[] = [];
    for (const seg of fringeLaid) {
      let lane = 0;
      const end = seg.startCol + seg.span;
      for (let c = seg.startCol; c < end; c++) {
        const idx = c - startCol;
        if (idx < 0 || idx >= width) continue;
        lane = Math.max(lane, columnHeights[idx] ?? 0);
      }
      for (let c = seg.startCol; c < end; c++) {
        const idx = c - startCol;
        if (idx < 0 || idx >= width) continue;
        columnHeights[idx] = lane + 1;
      }
      fringeLanes.push(lane);
    }

    const offset = packRosterGroupSkyline(
      {
        startCol,
        endExclusive,
        columnHeights: solidRosterColumnHeights(columnHeights),
      },
      colHeight,
    );

    const sample = (core[0] ?? fringe[0])!;
    out.push({
      item: {
        ...sample.item,
        id: `hdr:${groupKey(sample.item)}`,
        vacant: false,
        resizable: false,
        name: "",
        role: "",
        assignmentIds: [],
      },
      startCol,
      span: width,
      continuesLeft: group.some((s) => s.continuesLeft && s.startCol === startCol),
      continuesRight: group.some(
        (s) => s.continuesRight && s.startCol + s.span === endExclusive,
      ),
      lane: offset,
      header: true,
    });
    for (const s of laid) {
      out.push({ ...s, lane: s.lane + offset + 1 });
    }

    fringeLaid.forEach((seg, i) => {
      out.push({ ...seg, lane: offset + (fringeLanes[i] ?? 0) });
    });
  }
}

export function assignLanesByKind(segs: Omit<RosterSeg, "lane">[]): RosterSeg[] {
  const out: RosterSeg[] = [];
  const colCount = segs.reduce((m, s) => Math.max(m, s.startCol + s.span), 0);
  const colHeight = Array.from({ length: colCount }, () => 0);
  for (const kind of KIND_ORDER) {
    appendGroupedLanes(
      out,
      segs.filter((s) => s.item.kind === kind),
      colHeight,
    );
  }
  return out;
}

export function segmentsForDays(days: Date[], items: RosterItem[]): RosterSeg[] {
  if (days.length === 0) return [];
  const weekDates = days.map((d) => startOfDay(d));
  const first = weekDates[0]!;
  const last = weekDates[weekDates.length - 1]!;
  const raw: Omit<RosterSeg, "lane">[] = [];

  for (const item of items) {
    const start = parseEventDate(item.start);
    const end = parseEventDate(item.end);
    if (!start || !end || end < first || start > last) continue;
    let startCol = -1;
    let endCol = -1;
    for (let c = 0; c < weekDates.length; c++) {
      const day = weekDates[c]!;
      if (day >= startOfDay(start) && day <= startOfDay(end)) {
        if (startCol < 0) startCol = c;
        endCol = c;
      }
    }
    if (startCol < 0 || endCol < 0) continue;
    raw.push({
      item,
      startCol,
      span: endCol - startCol + 1,
      continuesLeft: startOfDay(start) < weekDates[startCol]!,
      continuesRight: startOfDay(end) > weekDates[endCol]!,
    });
  }
  return assignLanesByKind(raw);
}

export function weekLaneCount(segs: RosterSeg[]) {
  let maxLane = -1;
  for (const s of segs) if (s.lane > maxLane) maxLane = s.lane;
  return Math.max(2, maxLane + 1);
}

export function weekRowHeight(d: Density, segs: RosterSeg[]) {
  return weekLaneCount(segs) * (d.laneHeight + d.laneGap) + 6;
}

export function slotRef(item: RosterItem) {
  return {
    source: item.source,
    quoteId: item.quoteId,
    entryId: item.entryId,
    assignmentIds: item.assignmentIds,
    userId: item.userId,
    entryRole: item.id.includes(":resp:")
      ? ("responsible" as const)
      : item.vacant
        ? ("vacant" as const)
        : ("assignee" as const),
    dayIndexStart: item.dayIndexStart,
    dayIndexEnd: item.dayIndexEnd,
    eventDays: item.eventDays,
    mountDuty: item.mountDuty,
  };
}

/**
 * Растянутый слот → дни мероприятия (1-based) для /api/roster/span,
 * обрезанные по датам мероприятия. null — нечего сохранять.
 */
export function resizedSpanDays(
  item: RosterItem,
  startKey: string,
  endKey: string,
): { fromDay: number; toDay: number } | null {
  if (!item.eventStart || !item.quoteId || item.vacant) return null;
  const start = eventStartDate({ eventDate: item.eventStart });
  if (!start) return null;
  const eventEnd = addDays(start, Math.max(1, item.eventDays) - 1);
  const spanStart = parseEventDate(startKey);
  const spanEnd = parseEventDate(endKey);
  const fromDay = eventDayIndexForDate(
    start,
    item.eventDays,
    spanStart && spanStart > start ? spanStart : start,
  );
  const toDay = eventDayIndexForDate(
    start,
    item.eventDays,
    spanEnd && spanEnd < eventEnd ? spanEnd : eventEnd,
  );
  if (
    fromDay == null ||
    toDay == null ||
    (item.start === formatDateKey(addDays(start, fromDay - 1)) &&
      item.end === formatDateKey(addDays(start, toDay - 1)))
  ) {
    return null;
  }
  return { fromDay, toDay };
}
