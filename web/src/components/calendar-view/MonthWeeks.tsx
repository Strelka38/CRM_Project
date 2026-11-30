import type { Ref } from "react";
import { cn } from "@/lib/cn";
import { formatDateKey, isoWeekNumber, startOfDay } from "@/lib/dates";
import { calendarItemBarKind, quoteEventPaint, quoteStaffHint } from "./items";
import { weekLaneStats } from "./layout";
import type { CalItem, CalendarDensity, EventSeg } from "./types";

export function MonthWeeks({
  layouts,
  month,
  density,
  showingDesktop,
  todayKey,
  selectedKey,
  barFont,
  weeksRef,
  onDayClick,
  onOpenItem,
}: {
  layouts: { week: Date[]; segs: EventSeg[] }[];
  month: number;
  density: CalendarDensity;
  showingDesktop: boolean;
  todayKey: string;
  selectedKey: string;
  barFont: number;
  weeksRef?: Ref<HTMLDivElement>;
  onDayClick: (day: Date) => void;
  onOpenItem: (item: CalItem, day: Date) => void;
}) {
  return (
    <div ref={weeksRef} className="cal-tt-weeks">
      {layouts.map(({ week, segs }, weekIdx) => {
        const visibleSegs = segs.filter((s) => s.lane < density.maxLanes);
        const { shown } = weekLaneStats(density, segs);
        const weekNo = isoWeekNumber(week[0]!);
        return (
          <div key={weekIdx} className="cal-tt-week is-fill relative flex">
            <div
              className="cal-tt-weeknum"
              aria-label={`Неделя ${weekNo}`}
              title={`Неделя ${weekNo}`}
            >
              {weekNo}
            </div>
            <div className="cal-tt-week-grid relative min-h-0 min-w-0 flex-1 grid grid-cols-7">
            {week.map((day, col) => {
              const key = formatDateKey(day);
              const isToday = key === todayKey;
              const isSelected = key === selectedKey;
              const outside = day.getMonth() !== month;
              const weekend = day.getDay() === 0 || day.getDay() === 6;
              const hiddenOnDay = segs.filter(
                (s) =>
                  s.lane >= density.maxLanes &&
                  col >= s.startCol &&
                  col < s.startCol + s.span,
              ).length;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => onDayClick(day)}
                  className={cn(
                    "cal-tt-cell relative flex flex-col items-center pt-0.5",
                    isSelected && "is-selected",
                    outside && "is-outside",
                  )}
                >
                  <span
                    className={cn(
                      "relative z-10 flex items-center justify-center rounded-full tabular-nums",
                      showingDesktop
                        ? "size-[1.7rem] text-[13px]"
                        : "size-5 text-[11px]",
                      isToday &&
                        "bg-[var(--ink)] font-semibold text-[var(--panel)]",
                      !isToday &&
                        isSelected &&
                        "font-semibold text-[var(--ink)]",
                      !isToday &&
                        !isSelected &&
                        outside &&
                        "text-[var(--muted)]/40",
                      !isToday &&
                        !isSelected &&
                        !outside &&
                        weekend &&
                        "text-weekend",
                      !isToday &&
                        !isSelected &&
                        !outside &&
                        !weekend &&
                        "text-[var(--ink)]",
                    )}
                  >
                    {day.getDate()}
                  </span>
                  {hiddenOnDay > 0 ? (
                    <span
                      className={cn(
                        "cal-tt-more",
                        !showingDesktop && "is-corner",
                      )}
                    >
                      +{hiddenOnDay}
                    </span>
                  ) : null}
                </button>
              );
            })}

            <div
              className="pointer-events-none absolute inset-x-0"
              style={{
                top: density.dayNumHeight,
                height: shown * (density.laneHeight + density.laneGap),
              }}
            >
              {visibleSegs.map((seg) => {
                const left = `calc(${(seg.startCol / 7) * 100}% + 2px)`;
                const width = `calc(${(seg.span / 7) * 100}% - 4px)`;
                const top = seg.lane * (density.laneHeight + density.laneGap);
                const radiusLeft = seg.continuesLeft ? "4px" : "6px";
                const radiusRight = seg.continuesRight ? "4px" : "6px";
                const vacant =
                  seg.item.type === "quote" &&
                  (seg.item.quote.staffVacantCount ?? 0) > 0;
                const staffHint =
                  seg.item.type === "quote"
                    ? quoteStaffHint(seg.item.quote)
                    : "";
                const barKind = calendarItemBarKind(seg.item);
                const quotePaint =
                  seg.item.type === "quote"
                    ? quoteEventPaint(seg.item, vacant)
                    : null;
                const startOutside = week[seg.startCol]!.getMonth() !== month;
                const endOutside =
                  week[seg.startCol + seg.span - 1]!.getMonth() !== month;
                const segKey = `${seg.item.type}-${seg.item.id}-${weekIdx}-${seg.startCol}`;
                const segClass = cn(
                  "cal-bar absolute truncate px-1.5 text-left font-medium",
                  barKind || "text-white",
                  vacant && "cal-event-vacant",
                );
                const segStyle = {
                  left,
                  width,
                  top,
                  height: density.laneHeight,
                  lineHeight: `${density.laneHeight}px`,
                  fontSize: barFont,
                  background: quotePaint
                    ? quotePaint.background
                    : barKind
                      ? undefined
                      : seg.item.color,
                  color: quotePaint?.color,
                  border: quotePaint?.border,
                  boxShadow: quotePaint?.boxShadow,
                  borderRadius: `${radiusLeft} ${radiusRight} ${radiusRight} ${radiusLeft}`,
                  opacity: startOutside && endOutside ? 0.45 : 1,
                };
                const segTitle = `${seg.item.subtitle} · ${seg.item.label}${staffHint ? ` · ${staffHint}` : ""}`;
                if (!showingDesktop) {
                  return (
                    <span
                      key={segKey}
                      className={segClass}
                      style={segStyle}
                      title={segTitle}
                    >
                      {seg.item.label}
                    </span>
                  );
                }
                return (
                  <button
                    key={segKey}
                    type="button"
                    className={`pointer-events-auto ${segClass}`}
                    style={segStyle}
                    title={segTitle}
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenItem(seg.item, startOfDay(week[seg.startCol]!));
                    }}
                  >
                    {seg.item.label}
                  </button>
                );
              })}
            </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
