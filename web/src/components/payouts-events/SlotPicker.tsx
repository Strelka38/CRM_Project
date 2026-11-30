"use client";

import { useMemo, useState } from "react";
import { ICON_SIZE, IconX } from "@/components/ui/icons";
import { OWNER_SHORT } from "@/lib/catalog-owner";
import type { LedgerPerson } from "@/lib/payouts-events";
import {
  personMatchesSpecialtyFilter,
  ROSTER_MOUNT_SPECIALTY_QUERY,
  rosterPersonMatchesQuery,
} from "@/lib/roster";

/** Кого поставить на вакансию. Штат — только фирмы зоны, это режет сервер. */
export function SlotPicker({
  title,
  subtitle,
  mount,
  specialty,
  people,
  busy,
  onPick,
  onClose,
}: {
  title: string;
  subtitle: string;
  mount: boolean;
  specialty: { id: string | null; name: string } | null;
  people: LedgerPerson[];
  busy: boolean;
  onPick: (person: LedgerPerson) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<"staff" | "freelancer">("staff");
  const hasFreelancers = people.some((person) => person.kind === "freelancer");

  const list = useMemo(() => {
    const pool = people.filter(
      (person) => person.kind === kind && rosterPersonMatchesQuery(person, query),
    );
    if (mount) {
      const filter = { id: null, name: ROSTER_MOUNT_SPECIALTY_QUERY };
      return [...pool].sort(
        (a, b) =>
          Number(personMatchesSpecialtyFilter(b, filter)) -
          Number(personMatchesSpecialtyFilter(a, filter)),
      );
    }
    return pool.filter((person) => personMatchesSpecialtyFilter(person, specialty));
  }, [people, kind, query, mount, specialty]);

  return (
    <div className="max-w-xl">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{title}</p>
          <p className="mt-0.5 truncate text-xs text-[var(--muted)]">{subtitle}</p>
        </div>
        <button
          type="button"
          className="-m-1 shrink-0 rounded-md p-1 text-[var(--muted)] hover:text-[var(--ink)]"
          aria-label="Закрыть"
          onClick={onClose}
        >
          <IconX size={ICON_SIZE.sm} />
        </button>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input
          autoFocus
          className="field min-w-0 flex-1"
          placeholder="Кого поставить"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") onClose();
            if (event.key === "Enter" && list[0] && !busy) onPick(list[0]);
          }}
        />
        {hasFreelancers ? (
          <div className="ui-segmented" role="group" aria-label="Кто">
            <button type="button" aria-pressed={kind === "staff"} onClick={() => setKind("staff")}>
              Штат
            </button>
            <button
              type="button"
              aria-pressed={kind === "freelancer"}
              onClick={() => setKind("freelancer")}
            >
              Фриланс
            </button>
          </div>
        ) : null}
      </div>
      {list.length === 0 ? (
        <p className="mt-3 text-sm text-[var(--muted)]">
          {kind === "staff" ? "Нет сотрудников с этой должностью в ваших фирмах" : "Никого не нашли"}
        </p>
      ) : (
        <ul className="mt-2 max-h-64 divide-y divide-[var(--line)] overflow-y-auto">
          {list.map((person) => (
            <li key={`${person.kind}:${person.id}`}>
              <button
                type="button"
                className="flex w-full items-baseline gap-2 px-1 py-2 text-left hover:bg-[var(--header-hover)] disabled:opacity-60"
                disabled={busy}
                onClick={() => onPick(person)}
              >
                <span className="min-w-0 flex-1 truncate text-sm">{person.name}</span>
                <span className="hidden min-w-0 max-w-[50%] truncate text-xs text-[var(--muted)] sm:inline">
                  {person.specialties.map((s) => s.name).join(", ")}
                </span>
                <span className="shrink-0 text-xs text-[var(--muted)]">
                  {person.owners.map((owner) => OWNER_SHORT[owner]).join(" ")}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
