import type { CatalogOwnerValue } from "@/lib/catalog-owner";
import type {
  LedgerPay,
  LedgerSlotRef,
  PayoutEventsLedger,
} from "@/lib/payouts-events";

export type ShiftPatch = {
  payCoef?: number | null;
  rateOverride?: number | null;
  bonus?: number;
  montageAmount?: number;
  demontageAmount?: number;
  fuelAmount?: number;
};

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

async function send<T>(method: string, body: unknown, fallback: string): Promise<Result<T>> {
  const res = await fetch("/api/payouts/events", {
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

export async function fetchLedger(ym: string): Promise<Result<PayoutEventsLedger>> {
  const res = await fetch(`/api/payouts/events?ym=${encodeURIComponent(ym)}`);
  if (!res.ok) return { ok: false, error: "Не удалось загрузить мероприятия" };
  return { ok: true, data: (await res.json()) as PayoutEventsLedger };
}

export function patchShift(assignmentId: string, patch: ShiftPatch) {
  return send<{ pay: LedgerPay }>(
    "PATCH",
    { assignmentId, ...patch },
    "Не удалось сохранить смену",
  );
}

export function assignSlot(
  slot: LedgerSlotRef,
  person: { kind: "staff" | "freelancer"; id: string },
  forcePast: boolean,
) {
  return send<{ ok: true }>(
    "POST",
    { action: "assign", slot, person, forcePast },
    "Не удалось поставить на слот",
  );
}

export function createSlot(body: {
  quoteId: string;
  kind: "EVENT" | "MOUNT";
  specialtyId?: string | null;
  dayIndex?: number | null;
  duty?: "mount" | "demount" | "both";
  owners: CatalogOwnerValue[];
}) {
  return send<{ ok: true; id: string }>(
    "POST",
    { action: "slot", ...body },
    "Не удалось создать слот",
  );
}
