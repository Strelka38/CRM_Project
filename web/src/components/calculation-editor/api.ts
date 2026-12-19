import { staffPeopleFromUsers } from "./payload";
import type { CalcCsvKind, CalculationPayload, StaffPerson } from "./types";

export async function fetchCalculation(
  quoteId: string,
): Promise<CalculationPayload | null> {
  const res = await fetch(`/api/calculations/${quoteId}`);
  if (!res.ok) return null;
  return (await res.json()) as CalculationPayload;
}

/** Статус и сырое тело. 409 не прячется: решение о конфликте принимает план сохранения. */
export async function patchCalculation(
  quoteId: string,
  body: Record<string, unknown>,
  opts?: { keepalive?: boolean },
): Promise<{ status: number; body: unknown }> {
  const res = await fetch(`/api/calculations/${quoteId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    keepalive: Boolean(opts?.keepalive),
  });
  const parsed: unknown = await res.json().catch(() => null);
  return { status: res.status, body: parsed };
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
