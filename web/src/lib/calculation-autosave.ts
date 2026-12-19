import { incompleteSubAllocationMessage } from "@/lib/calc-subcontract";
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

export function calcLinesSaveBlock(lines: LineRow[]): string | null {
  return incompleteSubAllocationMessage(lines);
}

/** Валидные срезы можно писать отдельно: незаполненный Суб. строки не держит. */
export function calcSavableDirty(
  dirty: Record<CalcAutosaveSlice, boolean>,
  lines: LineRow[],
): Record<CalcAutosaveSlice, boolean> {
  if (!dirty.lines || !calcLinesSaveBlock(lines)) return dirty;
  return { ...dirty, lines: false };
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
  const savable = calcSavableDirty(dirty, current.lines);
  const patch: CalculationPatch = {};
  if (savable.shares) {
    patch.sharesCustom = current.sharesCustom;
    patch.shares = current.sharesCustom ? current.shares : [];
  }
  if (savable.expenses) patch.expenses = current.expenses;
  if (savable.lines) patch.lines = current.lines;
  if (savable.assignments) patch.assignments = current.assignments;
  return Object.keys(patch).length > 0 ? patch : null;
}

export function calcSliceUnchanged(epochAtSend: number, epochNow: number): boolean {
  return epochAtSend === epochNow;
}
