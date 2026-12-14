"use client";

import Link from "next/link";
import { ICON_SIZE, IconX } from "@/components/ui/icons";
import { OWNER_SHORT } from "@/lib/catalog-owner";
import { formatMoney } from "@/lib/format";
import { dutyFlags } from "@/lib/payroll";
import type { LedgerEvent, LedgerPay, LedgerSlot } from "@/lib/payouts-events";
import type { ShiftPatch } from "./api";

function money(raw: string) {
  return Math.max(0, Number(raw.replace(/\s/g, "").replace(",", ".")) || 0);
}

function MoneyField({
  label,
  title,
  value,
  placeholder,
  disabled,
  onCommit,
}: {
  label: string;
  title?: string;
  value: number | null;
  placeholder?: string;
  disabled: boolean;
  onCommit: (raw: string) => void;
}) {
  return (
    <label className="ui-label" title={title}>
      {label}
      <input
        type="number"
        inputMode="decimal"
        min={0}
        className={`field mt-1 w-full tabular-nums text-[var(--ink)]${placeholder ? " field-hint" : ""}`}
        defaultValue={value ? value : ""}
        placeholder={placeholder}
        disabled={disabled}
        onBlur={(event) => {
          const raw = event.target.value.trim();
          const prev = value ? String(value) : "";
          if (raw !== prev) onCommit(raw);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
        }}
      />
    </label>
  );
}

/** Суммы одной смены — те же поля, что в карточке сотрудника. */
export function ShiftEditor({
  event,
  slot,
  pay,
  busy,
  onSave,
  onClose,
}: {
  event: LedgerEvent;
  slot: LedgerSlot;
  pay: LedgerPay;
  busy: boolean;
  onSave: (patch: ShiftPatch) => void;
  onClose: () => void;
}) {
  const duty = dutyFlags({ kind: slot.kind, onMount: slot.onMount, onDemount: slot.onDemount });
  const demountOnly = duty.onDemount && !duty.onMount;
  const demountValue =
    pay.demontageAmount > 0 ? pay.demontageAmount : demountOnly ? pay.montageAmount : pay.demontageAmount;
  const firm = slot.owners.map((owner) => OWNER_SHORT[owner]).join(" ");
  return (
    <div>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">
            {slot.name}
            {slot.freelancer ? (
              <span className="ml-1.5 font-normal text-[var(--muted)]">фриланс</span>
            ) : null}
          </p>
          <p className="mt-0.5 truncate text-xs text-[var(--muted)]">
            {[event.date || event.eventStart, slot.specialtyName, firm].filter(Boolean).join(" · ")}
          </p>
        </div>
        <span className="shrink-0 text-sm tabular-nums">{formatMoney(pay.total)}</span>
        <Link
          href={`/calculations/${event.quoteId}?tab=staff#event-staff`}
          className="shrink-0 text-xs text-[var(--accent)]"
        >
          в смету
        </Link>
        <button
          type="button"
          className="-m-1 shrink-0 rounded-md p-1 text-[var(--muted)] hover:text-[var(--ink)]"
          aria-label="Свернуть"
          onClick={onClose}
        >
          <IconX size={ICON_SIZE.sm} />
        </button>
      </div>
      <div className="mt-3 grid max-w-4xl grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <MoneyField
          label="Сопровождение"
          title="Пусто — ставка из карточки сотрудника"
          value={pay.rateOverride}
          placeholder={pay.baseRate > 0 ? String(pay.baseRate) : undefined}
          disabled={busy}
          onCommit={(raw) => onSave({ rateOverride: raw === "" ? null : money(raw) })}
        />
        {slot.kind === "MOUNT" ? null : (
          <label
            className="ui-label"
            title="Коэффициент, с которым смена продана в смете: сопровождение × коэф"
          >
            Коэф
            <input
              key={pay.payCoef ?? "none"}
              type="text"
              inputMode="decimal"
              className="field mt-1 w-full"
              placeholder="1"
              defaultValue={pay.payCoef == null ? "" : String(pay.payCoef).replace(".", ",")}
              disabled={busy}
              onBlur={(e) => {
                const raw = e.target.value.trim().replace(",", ".");
                const n = Number(raw);
                const next = raw === "" || !(n > 0) ? null : n;
                if (next !== pay.payCoef) onSave({ payCoef: next });
              }}
            />
          </label>
        )}
        <MoneyField
          label="Премия"
          title="Премия к этому мероприятию. Входит в сумму, даже если человек выходил только на монтаж или только на демонтаж."
          value={pay.bonus}
          disabled={busy}
          onCommit={(raw) => onSave({ bonus: money(raw) })}
        />
        {duty.onMount ? (
          <MoneyField
            label="Монтаж"
            value={pay.montageAmount}
            disabled={busy}
            onCommit={(raw) => onSave({ montageAmount: money(raw) })}
          />
        ) : null}
        {duty.onDemount ? (
          <MoneyField
            label="Демонтаж"
            value={demountValue}
            disabled={busy}
            onCommit={(raw) =>
              onSave({
                demontageAmount: money(raw),
                ...(demountOnly ? { montageAmount: 0 } : {}),
              })
            }
          />
        ) : null}
        <MoneyField
          label="ГСМ"
          title="Дополнительный доход по мероприятию. В калькуляцию не входит."
          value={pay.fuelAmount}
          disabled={busy}
          onCommit={(raw) => onSave({ fuelAmount: money(raw) })}
        />
      </div>
    </div>
  );
}
