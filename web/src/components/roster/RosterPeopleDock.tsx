import type {
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
  Ref,
} from "react";
import { ICON_SIZE, IconUsers, IconX } from "@/components/ui/icons";
import { cn } from "@/lib/cn";
import {
  isRosterDutyMark,
  rosterBarLabel,
  type rankRosterPeople,
  type RosterItem,
  type RosterPerson,
} from "@/lib/roster";

export type RankedRosterPerson = ReturnType<typeof rankRosterPeople>[number];

/** Док сотрудников / фрилансеров: поиск, ранжированный список, зона снятия. */
export function RosterPeopleDock({
  peopleOpen,
  peopleKind,
  peopleQuery,
  rankedPeople,
  highlightedPersonId,
  selectedSlot,
  dropHint,
  dragMoving,
  searchRef,
  listRef,
  onOpen,
  onClose,
  onPeopleKind,
  onQueryChange,
  onKeyDown,
  onHoverIndex,
  onAssign,
  onUserPointerDown,
  onPointerMove,
  onPointerUp,
}: {
  peopleOpen: boolean;
  peopleKind: "staff" | "freelancer";
  peopleQuery: string;
  rankedPeople: RankedRosterPerson[];
  highlightedPersonId: string | null;
  selectedSlot: RosterItem | null;
  dropHint: string | null;
  dragMoving: boolean;
  searchRef: Ref<HTMLInputElement>;
  listRef: Ref<HTMLUListElement>;
  onOpen: () => void;
  onClose: () => void;
  onPeopleKind: (kind: "staff" | "freelancer") => void;
  onQueryChange: (query: string) => void;
  onKeyDown: (e: ReactKeyboardEvent) => void;
  onHoverIndex: (index: number) => void;
  onAssign: (person: RosterPerson, slot: RosterItem) => Promise<void>;
  onUserPointerDown: (e: ReactPointerEvent, person: RosterPerson) => void;
  onPointerMove: (e: ReactPointerEvent) => void;
  onPointerUp: (e: ReactPointerEvent) => Promise<void>;
}) {
  const peopleList = (
    <div
      className={cn(
        "flex min-h-0 flex-1 flex-col",
        dropHint === "unassign" && "bg-[var(--selected)]",
      )}
    >
      <input
        ref={searchRef}
        value={peopleQuery}
        onChange={(e) => onQueryChange(e.target.value)}
        placeholder="Фамилия или имя"
        aria-controls="roster-people-list"
        aria-activedescendant={
          highlightedPersonId ? `roster-person-${highlightedPersonId}` : undefined
        }
        className="mb-2 w-full rounded-md border border-[var(--line)] bg-[var(--field-bg)] px-2.5 py-1.5 text-sm text-[var(--ink)] outline-none placeholder:text-[var(--muted)] focus:border-[var(--accent)]"
      />
      {selectedSlot ? (
        <p className="mb-2 text-caption text-[var(--accent)]">
          {isRosterDutyMark(selectedSlot)
            ? `День ${selectedSlot.role}.`
            : `Слот: ${selectedSlot.vacant ? selectedSlot.role : rosterBarLabel(selectedSlot)}.`}{" "}
          Стрелки вверх/вниз и Enter — выбрать.
        </p>
      ) : null}
      {dragMoving ? (
        <p className="mb-2 text-caption text-[var(--muted)]">
          Бросьте сюда, чтобы снять сотрудника со слота
        </p>
      ) : null}
      <ul
        id="roster-people-list"
        ref={listRef}
        role="listbox"
        className="min-h-0 flex-1 space-y-1 overflow-y-auto pr-0.5"
      >
        {rankedPeople.length === 0 ? (
          <li className="px-1 py-2 text-xs text-[var(--muted)]">
            Никого не найдено
            {peopleKind === "freelancer"
              ? ". Специальности задаются в карточке фрилансера."
              : ""}
          </li>
        ) : (
          rankedPeople.map(({ person: p, free, earnRatio }, idx) => (
            <li key={p.id} role="presentation">
              <button
                type="button"
                id={`roster-person-${p.id}`}
                role="option"
                aria-selected={highlightedPersonId === p.id}
                data-roster-user={p.id}
                data-roster-kind={p.kind === "freelancer" ? "freelancer" : "staff"}
                onPointerDown={(e) => onUserPointerDown(e, p)}
                onPointerMove={onPointerMove}
                onPointerUp={(e) => void onPointerUp(e)}
                onMouseEnter={() => onHoverIndex(idx)}
                onClick={() => {
                  if (selectedSlot) void onAssign(p, selectedSlot);
                }}
                className={cn(
                  "flex w-full flex-col rounded-lg border bg-[var(--panel)] px-2.5 py-1.5 text-left hover:border-[var(--accent)]",
                  highlightedPersonId === p.id
                    ? "border-[var(--accent)] ring-2 ring-[var(--accent)]/35"
                    : "border-[var(--line)]",
                  !free && "opacity-70",
                )}
              >
                <span className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-sm text-[var(--ink)]">{p.name}</span>
                  {!free ? (
                    <span className="shrink-0 text-caption text-[var(--muted)]">
                      занят
                    </span>
                  ) : null}
                </span>
                <span
                  className="roster-earn-track mt-1"
                  title="Относительный заработок за месяц"
                >
                  <span
                    className="roster-earn-fill"
                    style={{ width: `${Math.round(earnRatio * 100)}%` }}
                  />
                </span>
                {p.specialties.length > 0 ? (
                  <span className="mt-0.5 truncate text-caption text-[var(--muted)]">
                    {p.specialties.map((s) => s.name).join(" · ")}
                  </span>
                ) : null}
              </button>
            </li>
          ))
        )}
      </ul>
    </div>
  );

  return (
    <div
      data-roster-people=""
      data-roster-unassign=""
      onKeyDown={onKeyDown}
      className={cn(
        "roster-people-dock",
        dropHint === "unassign" && "is-drop",
      )}
    >
      <button
        type="button"
        className={cn("roster-people-fab", peopleOpen && "is-open")}
        aria-label={peopleOpen ? "Свернуть сотрудников" : "Сотрудники"}
        title={peopleOpen ? "Свернуть сотрудников" : "Сотрудники"}
        aria-pressed={peopleOpen}
        onClick={() => {
          if (peopleOpen) {
            onClose();
          } else {
            onOpen();
          }
        }}
      >
        {peopleOpen ? (
          <IconX size={ICON_SIZE.lg} />
        ) : (
          <IconUsers size={ICON_SIZE.lg} />
        )}
      </button>
      {peopleOpen ? (
        <div className="roster-people-panel">
          <div className="mb-2 flex rounded-md border border-[var(--line)] p-0.5">
            <button
              type="button"
              aria-pressed={peopleKind === "staff"}
              onClick={() => onPeopleKind("staff")}
              className={cn(
                "flex-1 rounded-[5px] px-2 py-1 text-xs font-medium",
                peopleKind === "staff"
                  ? "bg-[var(--accent)] text-white"
                  : "text-[var(--muted)] hover:text-[var(--ink)]",
              )}
            >
              Сотрудники
            </button>
            <button
              type="button"
              aria-pressed={peopleKind === "freelancer"}
              onClick={() => onPeopleKind("freelancer")}
              className={cn(
                "flex-1 rounded-[5px] px-2 py-1 text-xs font-medium",
                peopleKind === "freelancer"
                  ? "bg-[var(--accent)] text-white"
                  : "text-[var(--muted)] hover:text-[var(--ink)]",
              )}
            >
              Фрилансеры
            </button>
          </div>
          {peopleList}
        </div>
      ) : null}
    </div>
  );
}
