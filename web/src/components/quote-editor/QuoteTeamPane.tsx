"use client";

import { QuoteAssignments } from "@/components/QuoteAssignments";
import type { ZoneTab } from "@/components/QuoteZoneTabs";

/** Вкладка «Команда»: шоу и монтаж рядом. */
export function QuoteTeamPane({
  quoteId,
  canEdit,
  zones,
  durationDays,
  eventDate,
  onZoneWorkingDaysChange,
  onChanged,
}: {
  quoteId: string;
  canEdit: boolean;
  zones: ZoneTab[];
  durationDays: number;
  eventDate: string;
  onZoneWorkingDaysChange: (zoneId: string, workingDayIndexes: number[]) => void;
  onChanged: () => void;
}) {
  return (
    <section className="team-pane rounded-xl border border-[var(--line)] bg-[var(--panel)] p-3">
      <div className="team-pane-grid grid items-start gap-4 lg:grid-cols-2">
        <QuoteAssignments
          quoteId={quoteId}
          canEdit={canEdit}
          hidePay
          compact
          kind="EVENT"
          zones={zones}
          durationDays={durationDays}
          eventDate={eventDate}
          onZoneWorkingDaysChange={onZoneWorkingDaysChange}
          onChanged={onChanged}
        />
        <QuoteAssignments
          quoteId={quoteId}
          canEdit={canEdit}
          hidePay
          compact
          kind="MOUNT"
          zones={zones}
          onChanged={onChanged}
        />
      </div>
    </section>
  );
}
