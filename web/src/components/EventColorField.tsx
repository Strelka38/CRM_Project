"use client";

import { ownerShorts, type CatalogOwnerValue } from "@/lib/catalog-owner";
import {
  EVENT_COLOR_IDS,
  EVENT_COLOR_PRESETS,
  defaultEventColorId,
  isEventColorId,
} from "@/lib/event-color";

/** Свотчи пресетов календаря: профиль менеджера или одно мероприятие. */
export function EventColorField({
  value,
  owners,
  onChange,
  label = "Цвет мероприятий",
  clearLabel = "Как у фирмы",
  disabled = false,
  emptyHint,
  className = "text-sm sm:col-span-2",
}: {
  value: string;
  owners: CatalogOwnerValue[];
  onChange: (eventColor: string) => void;
  label?: string;
  clearLabel?: string;
  disabled?: boolean;
  /** Подсказка при пустом значении; иначе — фирменный дефолт менеджера. */
  emptyHint?: string;
  className?: string;
}) {
  const picked = isEventColorId(value) ? value : "";
  const firmId = defaultEventColorId(owners);
  const hint = picked
    ? `${EVENT_COLOR_PRESETS[picked].label}. Подтверждённые — заливка, посчитанные — обводка.`
    : emptyHint
      ? emptyHint
      : firmId
        ? `Как у фирмы ${ownerShorts(owners)}: ${EVENT_COLOR_PRESETS[firmId].label.toLowerCase()}. Подтверждённые — заливка, посчитанные — обводка.`
        : "Без фирмы подтверждённые зелёные, посчитанные с тёмной обводкой.";

  return (
    <div className={className}>
      <span className="text-[var(--muted)]">{label}</span>
      <div className="mt-1 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          aria-pressed={!picked}
          disabled={disabled}
          onClick={() => onChange("")}
          className={`rounded border px-2 py-1 text-caption font-medium disabled:opacity-50 ${
            !picked
              ? "border-[var(--solid)] bg-[var(--solid)] text-[var(--on-solid)]"
              : "border-[var(--line)] bg-[var(--panel)] text-[var(--ink)] hover:bg-[var(--header-hover)]"
          }`}
        >
          {clearLabel}
        </button>
        {EVENT_COLOR_IDS.map((id) => {
          const preset = EVENT_COLOR_PRESETS[id];
          const on = picked === id;
          return (
            <button
              key={id}
              type="button"
              title={preset.label}
              aria-label={preset.label}
              aria-pressed={on}
              disabled={disabled}
              onClick={() => onChange(id)}
              className={`size-7 rounded-full border disabled:opacity-50 ${
                on
                  ? "border-[var(--ink)] ring-2 ring-[var(--ink)] ring-offset-2 ring-offset-[var(--panel)]"
                  : "border-transparent"
              }`}
              style={{ background: preset.fill }}
            />
          );
        })}
      </div>
      <p className="mt-1 text-caption text-[var(--muted)]">{hint}</p>
    </div>
  );
}
