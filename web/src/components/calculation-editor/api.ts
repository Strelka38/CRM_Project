import { staffPeopleFromUsers } from "./payload";
import type { CalcCsvKind, CalculationPayload, StaffPerson } from "./types";

export async function fetchCalculation(
  quoteId: string,
): Promise<CalculationPayload | null> {
  const res = await fetch(`/api/calculations/${quoteId}`);
  if (!res.ok) return null;
  return (await res.json()) as CalculationPayload;
}

export async function patchCalculation(
  quoteId: string,
  body: Record<string, unknown>,
): Promise<{ ok: true; data: CalculationPayload } | { ok: false; error: string }> {
  const res = await fetch(`/api/calculations/${quoteId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => null);
    return {
      ok: false,
      error: typeof err?.error === "string" ? err.error : "Не удалось сохранить",
    };
  }
  return { ok: true, data: (await res.json()) as CalculationPayload };
}

export async function fetchStaffPeople(): Promise<StaffPerson[] | null> {
  const list: unknown = await fetch("/api/users").then((r) =>
    r.ok ? r.json() : [],
  );
  return Array.isArray(list) ? staffPeopleFromUsers(list) : null;
}

export function calcCsvUrl(quoteId: string, kind: CalcCsvKind) {
  return `/api/calculations/${quoteId}/csv?kind=${kind}`;
}
