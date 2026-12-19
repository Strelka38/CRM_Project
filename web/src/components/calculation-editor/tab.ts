import type { CalcTabId } from "@/components/CalcTabs";

export const STAFF_ANCHOR = "event-staff";

export function isCalcTab(value: unknown): value is CalcTabId {
  return (
    value === "estimate" ||
    value === "staff" ||
    value === "stats" ||
    value === "expenses"
  );
}

/**
 * Вкладка, которую задаёт переход: якорь #event-staff, затем ?tab=,
 * затем запомненная в сессии. null — переход вкладку не задаёт.
 */
export function navTab(input: {
  hash: string;
  initialTab?: CalcTabId;
  stored: unknown;
}): CalcTabId | null {
  if (input.hash === `#${STAFF_ANCHOR}`) return "staff";
  if (input.initialTab) return input.initialTab;
  return isCalcTab(input.stored) ? input.stored : null;
}
