import type {
  AssignmentRow,
  CalculationPatch,
  ExpenseRow,
  LineRow,
  ShareRow,
} from "@/components/calculation-editor/types";

export const CALC_AUTOSAVE_MS = 800;

export type CalcAutosaveSlice = "shares" | "expenses" | "lines" | "assignments";

export function emptyCalcDirty(): Record<CalcAutosaveSlice, boolean> {
  return {
    shares: false,
    expenses: false,
    lines: false,
    assignments: false,
  };
}

export function calcAnyDirty(dirty: Record<CalcAutosaveSlice, boolean>): boolean {
  return Object.values(dirty).some(Boolean);
}

/** PATCH только изменённых срезов. Пустой набор — писать нечего. */
export function calcDirtyPatch(
  dirty: Record<CalcAutosaveSlice, boolean>,
  current: {
    sharesCustom: boolean;
    shares: ShareRow[];
    expenses: ExpenseRow[];
    lines: LineRow[];
    assignments: AssignmentRow[];
  },
): CalculationPatch | null {
  const patch: CalculationPatch = {};
  if (dirty.shares) {
    patch.sharesCustom = current.sharesCustom;
    patch.shares = current.sharesCustom ? current.shares : [];
  }
  if (dirty.expenses) patch.expenses = current.expenses;
  if (dirty.lines) patch.lines = current.lines;
  if (dirty.assignments) patch.assignments = current.assignments;
  return Object.keys(patch).length > 0 ? patch : null;
}

export function calcSliceUnchanged(epochAtSend: number, epochNow: number): boolean {
  return epochAtSend === epochNow;
}
