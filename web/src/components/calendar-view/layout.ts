import { formatRuDate, startOfDay } from "@/lib/dates";
import type { CalItem, CalendarDensity, EventSeg } from "./types";

export const DENSITY_TIMETREE: CalendarDensity = {
  maxLanes: 6,
  laneHeight: 17,
  laneGap: 1,
  dayNumHeight: 20,
  overflowRow: 0,
};

export const MOBILE_LANE_MIN = 14;
export const MOBILE_LANE_MAX = 22;

export const DENSITY_TIMETREE_DESKTOP: CalendarDensity = {
  maxLanes: 6,
  laneHeight: 24,
  laneGap: 3,
  dayNumHeight: 30,
  overflowRow: 18,
};


export function weekLaneStats(d: CalendarDensity, segs: EventSeg[]) {
  let maxLane = -1;
  let overflow = false;
  for (const s of segs) {
    if (s.lane > maxLane) maxLane = s.lane;
    if (s.lane >= d.maxLanes) overflow = true;
  }
  const shown = Math.min(d.maxLanes, Math.max(1, maxLane + 1));
  return {
    shown,
    overflow,
    height:
      d.dayNumHeight +
      shown * (d.laneHeight + d.laneGap) +
      (overflow ? d.overflowRow : 6),
  };
}

export function assignLanes(segs: Omit<EventSeg, "lane">[]): EventSeg[] {
  const sorted = [...segs].sort((a, b) => {
    if (a.startCol !== b.startCol) return a.startCol - b.startCol;
    return b.span - a.span;
  });
  const laneEnds: number[] = [];
  return sorted.map((seg) => {
    let lane = 0;
    while (lane < laneEnds.length && laneEnds[lane]! > seg.startCol) {
      lane += 1;
    }
    laneEnds[lane] = seg.startCol + seg.span;
    return { ...seg, lane };
  });
}

export function segmentsForWeek(week: Date[], items: CalItem[]): EventSeg[] {
  const weekDates = week.map((d) => startOfDay(d));
  const first = weekDates[0]!;
  const last = weekDates[6]!;

  const raw: Omit<EventSeg, "lane">[] = [];

  for (const item of items) {
    if (item.end < first || item.start > last) continue;

    let startCol = -1;
    let endCol = -1;
    for (let c = 0; c < 7; c++) {
      const day = weekDates[c]!;
      if (day >= item.start && day <= item.end) {
        if (startCol < 0) startCol = c;
        endCol = c;
      }
    }
    if (startCol < 0 || endCol < 0) continue;

    raw.push({
      item,
      startCol,
      span: endCol - startCol + 1,
      continuesLeft: item.start < weekDates[startCol]!,
      continuesRight: item.end > weekDates[endCol]!,
    });
  }

  return assignLanes(raw);
}

export function itemsOnDay(items: CalItem[], day: Date): CalItem[] {
  const d = startOfDay(day);
  return items
    .filter((ev) => d >= ev.start && d <= ev.end)
    .sort((a, b) => {
      const byStart = a.start.getTime() - b.start.getTime();
      if (byStart !== 0) return byStart;
      return a.label.localeCompare(b.label, "ru");
    });
}

export function itemTimeLabel(item: CalItem): string {
  if (item.type === "entry") {
    const { startTime, endTime } = item.entry;
    if (startTime && endTime) return `${startTime}–${endTime}`;
    if (startTime) return startTime;
  }
  if (item.start.getTime() !== item.end.getTime()) {
    return `${formatRuDate(item.start)} — ${formatRuDate(item.end)}`;
  }
  return "Весь день";
}
