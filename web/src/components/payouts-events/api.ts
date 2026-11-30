import type { CatalogOwnerValue } from "@/lib/catalog-owner";
import type {
  LedgerPay,
  LedgerSlotRef,
  PayoutEventsLedger,
} from "@/lib/payouts-events";

/** pay — оплаты по мероприятиям; roster — срост сеткой, без сумм. */
export type LedgerMode = "pay" | "roster";

const ENDPOINT: Record<LedgerMode, string> = {
  pay: "/api/payouts/events",
  roster: "/api/roster/board",
};

export type ShiftPatch = {
  payCoef?: number | null;
  rateOverride?: number | null;
  bonus?: number;
  montageAmount?: number;
  demontageAmount?: number;
  fuelAmount?: number;
};

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

async function send<T>(
  mode: LedgerMode,
  method: string,
  body: unknown,
  fallback: string,
): Promise<Result<T>> {
  const res = await fetch(ENDPOINT[mode], {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => null)) as (T & { error?: unknown }) | null;
  if (!res.ok || !data) {
    const error = typeof data?.error === "string" ? data.error : fallback;
    return { ok: false, error: error === "Forbidden" ? "Нет доступа к этой смене" : error };
  }
  return { ok: true, data };
}

export async function fetchLedger(
  ym: string,
  mode: LedgerMode = "pay",
): Promise<Result<PayoutEventsLedger>> {
  const res = await fetch(`${ENDPOINT[mode]}?ym=${encodeURIComponent(ym)}`);
  if (!res.ok) return { ok: false, error: "Не удалось загрузить мероприятия" };
  return { ok: true, data: (await res.json()) as PayoutEventsLedger };
}

export function patchShift(assignmentId: string, patch: ShiftPatch) {
  return send<{ pay: LedgerPay }>(
    "pay",
    "PATCH",
    { assignmentId, ...patch },
    "Не удалось сохранить смену",
  );
}

export function assignSlot(
  slot: LedgerSlotRef,
  person: { kind: "staff" | "freelancer"; id: string },
  forcePast: boolean,
  mode: LedgerMode = "pay",
) {
  return send<{ ok: true }>(
    mode,
    "POST",
    { action: "assign", slot, person, forcePast },
    "Не удалось поставить на слот",
  );
}

export function unassignSlot(slot: LedgerSlotRef, forcePast: boolean) {
  return send<{ ok: true }>(
    "roster",
    "POST",
    { action: "unassign", slot, forcePast },
    "Не удалось снять со смены",
  );
}

export function createSlot(
  body: {
    quoteId: string;
    kind: "EVENT" | "MOUNT";
    specialtyId?: string | null;
    dayIndex?: number | null;
    duty?: "mount" | "demount" | "both";
    owners: CatalogOwnerValue[];
  },
  mode: LedgerMode = "pay",
) {
  return send<{ ok: true; id: string }>(
    mode,
    "POST",
    { action: "slot", ...body },
    "Не удалось создать слот",
  );
}
