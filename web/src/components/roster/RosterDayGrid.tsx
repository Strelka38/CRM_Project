import { cn } from "@/lib/cn";
import { formatDateKey } from "@/lib/dates";
import { WEEKDAY_LABELS } from "./layout";

/** Липкая шапка: дни недели и числа (кнопки дня — цели для перетаскивания). */
export function RosterDateHeader({
  visibleDays,
  colCount,
  dayWidth,
  todayKey,
  selectedKey,
  dropHint,
  nextWeekFrom,
  dayNumHeight,
  showingDesktop,
  onDayClick,
}: {
  visibleDays: Date[];
  colCount: number;
  dayWidth: number;
  todayKey: string;
  selectedKey: string;
  dropHint: string | null;
  nextWeekFrom: Date;
  dayNumHeight: number;
  showingDesktop: boolean;
  onDayClick: (day: Date) => void;
}) {
  return (
    <div className="roster-dates-sticky">
      <div
        className="grid shrink-0"
        style={{
          gridTemplateColumns: `repeat(${colCount}, ${dayWidth}px)`,
        }}
      >
        {visibleDays.map((day) => {
          const weekend = day.getDay() === 0 || day.getDay() === 6;
          const wd = WEEKDAY_LABELS[(day.getDay() + 6) % 7];
          return (
            <div
              key={`wd-${formatDateKey(day)}`}
              className={cn(
                "py-1.5 text-center text-caption font-medium",
                weekend ? "text-weekend" : "text-[var(--muted)]",
              )}
            >
              {wd}
            </div>
          );
        })}
      </div>
      <div
        className="grid"
        style={{
          gridTemplateColumns: `repeat(${colCount}, ${dayWidth}px)`,
        }}
      >
        {visibleDays.map((day) => {
          const key = formatDateKey(day);
          const isToday = key === todayKey;
          const isSelected = key === selectedKey;
          const weekend = day.getDay() === 0 || day.getDay() === 6;
          const isDrop = dropHint === `day:${key}`;
          const nextWeek = day >= nextWeekFrom;
          return (
            <button
              key={`num-${key}`}
              type="button"
              data-roster-day={key}
              onClick={() => onDayClick(day)}
              className={cn(
                "relative flex items-center justify-center border-r border-[var(--line)]/70 bg-[var(--panel)] py-0.5 last:border-r-0",
                nextWeek &&
                  "bg-[color-mix(in_srgb,var(--panel)_88%,var(--bg))]",
                isDrop && "bg-[var(--selected)]",
              )}
              style={{ minHeight: dayNumHeight }}
            >
              <span
                className={cn(
                  "flex items-center justify-center rounded-full tabular-nums",
                  showingDesktop
                    ? "size-[1.85rem] text-sm"
                    : "size-[1.55rem] text-xs",
                  isSelected &&
                    "bg-[var(--ink)] font-semibold text-[var(--panel)]",
                  !isSelected &&
                    isToday &&
                    "font-semibold text-[var(--ink)] ring-1 ring-[var(--ink)]",
                  !isSelected &&
                    !isToday &&
                    weekend &&
                    "text-weekend",
                  !isSelected &&
                    !isToday &&
                    !weekend &&
                    "text-[var(--ink)]",
                )}
              >
                {day.getDate()}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Фоновые колонки дней под полосами. */
export function RosterDayColumns({
  visibleDays,
  colCount,
  dayWidth,
  dropHint,
  nextWeekFrom,
  onDayClick,
}: {
  visibleDays: Date[];
  colCount: number;
  dayWidth: number;
  dropHint: string | null;
  nextWeekFrom: Date;
  onDayClick: (day: Date) => void;
}) {
  return (
    <div
      className="roster-day-cols grid"
      style={{
        gridTemplateColumns: `repeat(${colCount}, ${dayWidth}px)`,
      }}
    >
      {visibleDays.map((day) => {
        const key = formatDateKey(day);
        const isDrop = dropHint === `day:${key}`;
        const nextWeek = day >= nextWeekFrom;
        return (
          <button
            key={key}
            type="button"
            data-roster-day={key}
            onClick={() => onDayClick(day)}
            className={cn(
              "h-full border-r border-[var(--line)]/70 bg-[var(--panel)] last:border-r-0",
              nextWeek &&
                "bg-[color-mix(in_srgb,var(--panel)_88%,var(--bg))]",
              isDrop && "bg-[var(--selected)]",
            )}
            aria-label={day.toLocaleDateString("ru-RU", {
              day: "numeric",
              month: "long",
            })}
          />
        );
      })}
    </div>
  );
}
