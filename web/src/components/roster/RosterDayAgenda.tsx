import { cn } from "@/lib/cn";
import {
  groupRosterByEvent,
  groupRosterByKind,
  isRosterDutyMark,
  isRosterPersonSlotLocked,
  isRosterZoneMark,
  ROSTER_KIND_COLORS,
  type RosterItem,
} from "@/lib/roster";

export function RosterDayAgenda({
  date,
  items,
  selectedId,
  onOpen,
  onUnassign,
  busy,
  onClose,
}: {
  date: Date;
  items: RosterItem[];
  selectedId: string | null;
  onOpen: (item: RosterItem) => void;
  onUnassign: (item: RosterItem) => void;
  busy: boolean;
  onClose: () => void;
}) {
  const heading = date.toLocaleDateString("ru-RU", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  const softMarks = items.filter(
    (item) => isRosterDutyMark(item) || isRosterZoneMark(item),
  );
  const slotCount = items.filter(
    (item) => !isRosterDutyMark(item) && !isRosterZoneMark(item),
  ).length;
  const groups = groupRosterByKind(items);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-start gap-2 px-3 pb-3 pt-1">
        <button
          type="button"
          onClick={onClose}
          className="drawer-close flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-lg leading-none text-[var(--muted)] hover:bg-[var(--ink)]/10 hover:text-[var(--ink)]"
          aria-label="Закрыть"
        >
          ×
        </button>
        <div className="min-w-0 flex-1">
          <h2
            id="roster-day-title"
            className="font-display capitalize text-lg leading-tight text-[var(--ink)] sm:text-xl"
          >
            {heading}
          </h2>
          <p className="mt-0.5 text-xs text-[var(--muted)]">
            {slotCount
              ? `${slotCount} ${slotCount === 1 ? "слот" : "слотов"}`
              : softMarks.length
                ? softMarks
                    .map((item) =>
                      isRosterZoneMark(item)
                        ? item.zoneName || item.role
                        : item.role,
                    )
                    .join(" · ")
                : "Никто не занят"}
          </p>
        </div>
      </div>
      {groups.length === 0 ? (
        <p className="px-4 text-sm text-[var(--muted)]">
          На этот день нет потребностей и назначений.
        </p>
      ) : (
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-3 pb-4">
          {groups.map((group) => (
            <section key={group.kind}>
              <h3 className="mb-1.5 flex items-center gap-1.5 px-1 text-caption font-medium text-[var(--muted)]">
                <span
                  className="inline-block size-2 rounded-full"
                  style={{ background: ROSTER_KIND_COLORS[group.kind] }}
                />
                {group.label}
              </h3>
              <div className="space-y-3">
                {groupRosterByEvent(group.items).map((block, blockIdx) => {
                  const dutyMarks = block.items.filter(isRosterDutyMark);
                  const zoneMarks = block.items.filter(isRosterZoneMark);
                  const slots = block.items.filter(
                    (item) =>
                      !isRosterDutyMark(item) && !isRosterZoneMark(item),
                  );
                  return (
                  <div key={block.title || group.kind}>
                    {block.title ? (
                      <p
                        className={cn(
                          "mb-1.5 text-caption font-medium text-[var(--ink)]",
                          blockIdx > 0 && "border-t border-[var(--line)] pt-2",
                          (slots[0] || dutyMarks[0] || zoneMarks[0]) &&
                            isRosterPersonSlotLocked(
                              slots[0] || dutyMarks[0] || zoneMarks[0]!,
                            ) &&
                            "opacity-50",
                        )}
                      >
                        {(() => {
                          const sample =
                            slots[0] || dutyMarks[0] || zoneMarks[0];
                          if (sample?.quoteId) {
                            return (
                              <button
                                type="button"
                                className="hover:underline"
                                onClick={() => onOpen(sample)}
                              >
                                {block.title}
                              </button>
                            );
                          }
                          return block.title;
                        })()}
                        {zoneMarks.length || dutyMarks.length ? (
                          <span className="ml-1.5 font-normal text-[var(--muted)]">
                            {[
                              ...zoneMarks.map(
                                (item) => item.zoneName || item.role,
                              ),
                              ...dutyMarks.map((item) => item.role),
                            ].join(" · ")}
                          </span>
                        ) : null}
                      </p>
                    ) : null}
                    {slots.length ? (
                    <ul className="space-y-1.5">
                      {slots.map((item) => {
                        const locked = isRosterPersonSlotLocked(item);
                        return (
                        <li key={item.id}>
                          <div
                            className={cn(
                              "flex items-stretch gap-1",
                              locked && "opacity-50",
                            )}
                          >
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => onOpen(item)}
                              title={
                                locked
                                  ? "Посчитано — откройте смету"
                                  : undefined
                              }
                              className={cn(
                                "flex min-w-0 flex-1 items-stretch gap-3 rounded-xl border bg-[var(--panel)] px-3 py-2.5 text-left transition-colors",
                                locked
                                  ? "border-[var(--line)] hover:border-[var(--ink)]/30"
                                  : "hover:border-[var(--accent)]",
                                !locked &&
                                  selectedId === item.id
                                  ? "border-[var(--accent)] ring-2 ring-[var(--accent)]/40"
                                  : !locked && "border-[var(--line)]",
                                locked && "border-[var(--line)]",
                              )}
                            >
                              <span
                                className="w-1 shrink-0 self-stretch rounded-full"
                                style={{ background: item.color }}
                              />
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm font-medium text-[var(--ink)]">
                                  {item.vacant
                                    ? "Не назначен"
                                    : item.name || "Сотрудник"}
                                </span>
                                <span className="text-caption text-[var(--muted)]">
                                  {locked
                                    ? "Посчитано · открыть смету"
                                    : item.zoneName
                                      ? `${item.zoneName} · ${item.role}`
                                      : item.role}
                                </span>
                              </span>
                            </button>
                            {!item.vacant && !locked ? (
                              <button
                                type="button"
                                disabled={busy}
                                title="Снять сотрудника"
                                aria-label="Снять сотрудника"
                                onClick={() => onUnassign(item)}
                                className="shrink-0 rounded-xl border border-[var(--line)] px-2.5 text-lg leading-none text-[var(--muted)] hover:border-[var(--danger)] hover:text-[var(--danger)]"
                              >
                                ×
                              </button>
                            ) : null}
                          </div>
                        </li>
                        );
                      })}
                    </ul>
                    ) : dutyMarks.length ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onOpen(dutyMarks[0]!)}
                        className="px-1 text-left text-sm text-[var(--muted)] hover:text-[var(--ink)]"
                      >
                        {dutyMarks.map((item) => item.role).join(" · ")}
                      </button>
                    ) : null}
                  </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
