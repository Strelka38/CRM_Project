"use client";

import { DateRangePicker } from "@/components/DateRangePicker";
import type { ZoneTab } from "@/components/QuoteZoneTabs";
import { parseEventDate } from "@/lib/dates";
import {
  rangeFromWorkingDayIndexes,
  workingDayCount,
  workingDayIndexesFromRange,
} from "@/lib/quote-assignment-days";
import { pricingHint } from "@/lib/zone-pricing";

/** Под вкладками листа: подсказка по ценам листа и даты зоны. */
export function QuoteZoneSchedule({
  activeTab,
  zone,
  isManager,
  eventDate,
  durationDays,
  onSaveWorkingDays,
}: {
  activeTab: string;
  zone: ZoneTab | undefined;
  isManager: boolean;
  eventDate: string;
  durationDays: number;
  onSaveWorkingDays: (zoneId: string, indexes: number[]) => void;
}) {
  if (activeTab === "summary") return null;
  const hint = pricingHint(zone?.pricing);
  const eventStart = parseEventDate(eventDate);
  const zoneRange = eventStart
    ? rangeFromWorkingDayIndexes(
        eventStart,
        durationDays,
        zone?.workingDayIndexes ?? [],
      )
    : null;

  return (
    <>
      {hint ? <p className="text-caption text-[var(--muted)]">{hint}</p> : null}

      {isManager && workingDayCount(durationDays) >= 2 ? (
        <div className="max-w-sm">
          {eventStart && zoneRange ? (
            <DateRangePicker
              dense
              label="Даты зоны"
              emptyLabel="Выберите даты зоны…"
              date={zoneRange.date}
              durationDays={zoneRange.durationDays}
              onChange={(date, nextDurationDays) => {
                const rangeStart = parseEventDate(date);
                if (!rangeStart || !activeTab) return;
                onSaveWorkingDays(
                  activeTab,
                  workingDayIndexesFromRange(
                    eventStart,
                    durationDays,
                    rangeStart,
                    nextDurationDays,
                  ),
                );
              }}
            />
          ) : (
            <p className="text-xs text-[var(--muted)]">
              Сначала укажите даты мероприятия — по ним зона попадёт в расчёт дней и календарь Сроста.
            </p>
          )}
        </div>
      ) : null}
    </>
  );
}
