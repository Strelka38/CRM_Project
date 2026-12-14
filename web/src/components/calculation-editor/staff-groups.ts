import { staffAssignmentTotal } from "@/lib/calc-labor";
import { occupationLabel } from "@/lib/payroll";
import type { AssignmentRow } from "./types";

/** Шоу и монтаж одного человека на этой смете. */
export type StaffGroup = {
  id: string;
  /** Строка смены. В неё пишутся база, коэффициент и премия. */
  event: AssignmentRow | null;
  /** Отдельные выходы на монтаж и демонтаж. */
  mounts: AssignmentRow[];
  rows: AssignmentRow[];
};

function personKey(row: AssignmentRow): string {
  if (row.userId) return `user:${row.userId}`;
  if (row.isFreelancer) return `free:${row.userName.trim().toLowerCase()}`;
  return `row:${row.id}`;
}

/**
 * Шоу и монтаж/демонтаж одного сотрудника — одна строка.
 * Только монтаж остаётся отдельной строкой: свою ставку не с чем совмещать.
 */
export function groupStaffRows(rows: AssignmentRow[]): StaffGroup[] {
  const byPerson = new Map<string, AssignmentRow[]>();
  for (const row of rows) {
    const key = personKey(row);
    const list = byPerson.get(key) ?? [];
    list.push(row);
    byPerson.set(key, list);
  }

  const emitted = new Set<string>();
  const out: StaffGroup[] = [];
  for (const row of rows) {
    const key = personKey(row);
    if (emitted.has(key)) continue;
    emitted.add(key);
    const parts = byPerson.get(key) ?? [row];
    const events = parts.filter((part) => part.kind !== "MOUNT");
    const mounts = parts.filter((part) => part.kind === "MOUNT");
    if (events.length > 0 && mounts.length > 0) {
      out.push({
        id: events[0]!.id,
        event: events[0]!,
        mounts,
        rows: [events[0]!, ...mounts],
      });
      for (const extra of events.slice(1)) {
        out.push({ id: extra.id, event: extra, mounts: [], rows: [extra] });
      }
      continue;
    }
    for (const part of parts) {
      out.push({
        id: part.id,
        event: part.kind === "MOUNT" ? null : part,
        mounts: part.kind === "MOUNT" ? [part] : [],
        rows: [part],
      });
    }
  }
  return out;
}

export function staffGroupRole(group: StaffGroup): string {
  const primary = group.event ?? group.mounts[0];
  if (!primary) return "";
  if (!group.event || group.mounts.length === 0) return primary.specialtyName;
  return occupationLabel(
    group.rows.map((row) => ({
      kind: row.kind,
      onMount: row.onMount,
      onDemount: row.onDemount,
      specialtyName: row.specialtyName,
      montageAmount: row.montageAmount,
      demontageAmount: row.demontageAmount,
    })),
  );
}

/** База, которую видно в колонке «База»: смена, либо ставка монтажника без смены. */
export function staffGroupBaseRow(group: StaffGroup): AssignmentRow | null {
  return group.event ?? group.mounts[0] ?? null;
}

export function staffGroupBonus(group: StaffGroup): number {
  const row = staffGroupBaseRow(group);
  return Math.max(0, Number(row?.bonus) || 0);
}

/** Сумма в колонке «Монтажные»: выход на монтаж/демонтаж и отдельные суммы смены. */
export function staffGroupDutyPay(group: StaffGroup): number {
  const eventExtra = group.event
    ? Math.max(0, group.event.montageAmount || 0) +
      Math.max(0, group.event.demontageAmount || 0)
    : 0;
  if (!group.event) {
    return group.mounts.reduce(
      (sum, row) =>
        sum +
        Math.max(0, row.montageAmount || 0) +
        Math.max(0, row.demontageAmount || 0),
      0,
    );
  }
  const mountPay = group.mounts.reduce((sum, row) => sum + staffAssignmentTotal(row), 0);
  return eventExtra + mountPay;
}

export function staffGroupTotal(group: StaffGroup): number {
  return group.rows.reduce((sum, row) => sum + staffAssignmentTotal(row), 0);
}

export function staffGroupRental(group: StaffGroup): { amount: number; comment: string } {
  const row =
    group.rows.find((item) => (item.rentalAmount ?? 0) > 0) ?? group.rows[0];
  return {
    amount: Math.max(0, row?.rentalAmount ?? 0),
    comment: row?.rentalComment ?? "",
  };
}
