/** Попадание указателя в слот / человека / зону снятия / день сроста. */
export function hitTarget(x: number, y: number, ignoreId?: string) {
  const stack = document.elementsFromPoint(x, y);
  for (const node of stack) {
    const slotEl = (node as HTMLElement).closest?.("[data-roster-slot]") as
      | HTMLElement
      | null;
    const slotId = slotEl?.dataset.rosterSlot;
    if (slotId && slotId !== ignoreId) return { type: "slot" as const, id: slotId };
  }
  for (const node of stack) {
    const userEl = (node as HTMLElement).closest?.("[data-roster-user]") as
      | HTMLElement
      | null;
    const userId = userEl?.dataset.rosterUser;
    if (userId) {
      const kind =
        userEl.dataset.rosterKind === "freelancer" ? "freelancer" : "staff";
      return { type: "user" as const, userId, kind };
    }
  }
  for (const node of stack) {
    if ((node as HTMLElement).closest?.("[data-roster-unassign]")) {
      return { type: "unassign" as const };
    }
  }
  const dayKey = dateFromPoint(x, y);
  if (dayKey) return { type: "day" as const, dateKey: dayKey };
  return null;
}

export function dateFromPoint(x: number, y: number): string | null {
  const el = document.elementFromPoint(x, y) as HTMLElement | null;
  const weekEl = el?.closest("[data-roster-week]") as HTMLElement | null;
  if (weekEl) {
    const keys = (weekEl.dataset.rosterWeek || "").split(",").filter(Boolean);
    const rect = weekEl.getBoundingClientRect();
    if (rect.width > 0 && keys.length > 0) {
      const col = Math.min(
        keys.length - 1,
        Math.max(0, Math.floor(((x - rect.left) / rect.width) * keys.length)),
      );
      return keys[col] ?? null;
    }
  }
  return el?.closest("[data-roster-day]")?.getAttribute("data-roster-day") ?? null;
}
