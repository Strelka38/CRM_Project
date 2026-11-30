"use client";

import { useState } from "react";
import { ICON_SIZE, IconX } from "@/components/ui/icons";
import { OWNER_SHORT, type CatalogOwnerValue } from "@/lib/catalog-owner";
import type { LedgerEvent } from "@/lib/payouts-events";

export type NewSlotInput = {
  kind: "EVENT" | "MOUNT";
  specialtyId: string | null;
  dayIndex: number | null;
  duty: "mount" | "demount" | "both";
  owners: CatalogOwnerValue[];
};

/** Новая вакансия на мероприятии. Фирмы — только из зоны зрителя. */
export function NewSlotForm({
  event,
  specialties,
  firms,
  allowUntagged,
  defaultFirm,
  busy,
  onSubmit,
  onClose,
}: {
  event: LedgerEvent;
  specialties: Array<{ id: string; name: string }>;
  firms: CatalogOwnerValue[];
  allowUntagged: boolean;
  defaultFirm: CatalogOwnerValue | null;
  busy: boolean;
  onSubmit: (input: NewSlotInput) => void;
  onClose: () => void;
}) {
  const [kind, setKind] = useState<"EVENT" | "MOUNT">("EVENT");
  const [specialtyId, setSpecialtyId] = useState("");
  const [day, setDay] = useState("");
  const [duty, setDuty] = useState<"mount" | "demount" | "both">("both");
  const [firm, setFirm] = useState<CatalogOwnerValue | "">(
    defaultFirm ?? (allowUntagged ? "" : (firms[0] ?? "")),
  );
  const ready = (kind === "MOUNT" || Boolean(specialtyId)) && (allowUntagged || Boolean(firm));

  return (
    <form
      className="max-w-3xl"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ready || busy) return;
        onSubmit({
          kind,
          specialtyId: kind === "EVENT" ? specialtyId : null,
          dayIndex: kind === "EVENT" && day ? Number(day) : null,
          duty,
          owners: firm ? [firm] : [],
        });
      }}
    >
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">Новый слот</p>
          <p className="mt-0.5 truncate text-xs text-[var(--muted)]">{event.title}</p>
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
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <div className="ui-segmented" role="group" aria-label="Тип слота">
          <button type="button" aria-pressed={kind === "EVENT"} onClick={() => setKind("EVENT")}>
            Смена
          </button>
          <button type="button" aria-pressed={kind === "MOUNT"} onClick={() => setKind("MOUNT")}>
            Монтажник
          </button>
        </div>
        {kind === "EVENT" ? (
          <>
            <label className="ui-label min-w-44 flex-1">
              Должность
              <select
                className="field mt-1 text-[var(--ink)]"
                value={specialtyId}
                onChange={(e) => setSpecialtyId(e.target.value)}
                required
              >
                <option value="">Выберите</option>
                {specialties.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            {event.eventDays > 1 ? (
              <label className="ui-label w-32">
                День
                <select
                  className="field mt-1 text-[var(--ink)]"
                  value={day}
                  onChange={(e) => setDay(e.target.value)}
                >
                  <option value="">Все дни</option>
                  {Array.from({ length: event.eventDays }, (_, i) => (
                    <option key={i + 1} value={i + 1}>
                      День {i + 1}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
          </>
        ) : (
          <div className="ui-segmented" role="group" aria-label="Когда">
            {(
              [
                ["both", "Монтаж и демонтаж"],
                ["mount", "Монтаж"],
                ["demount", "Демонтаж"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={duty === value}
                onClick={() => setDuty(value)}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <span className="ui-label">Фирма</span>
        <div className="ui-segmented" role="group" aria-label="Фирма">
          {allowUntagged ? (
            <button type="button" aria-pressed={firm === ""} onClick={() => setFirm("")}>
              Без фирмы
            </button>
          ) : null}
          {firms.map((owner) => (
            <button
              key={owner}
              type="button"
              aria-pressed={firm === owner}
              onClick={() => setFirm(owner)}
            >
              {OWNER_SHORT[owner]}
            </button>
          ))}
        </div>
        <button
          type="submit"
          className="ml-auto rounded-lg bg-[var(--solid)] px-3 py-2 text-sm text-[var(--on-solid)] disabled:opacity-50"
          disabled={!ready || busy}
        >
          Добавить
        </button>
      </div>
    </form>
  );
}
