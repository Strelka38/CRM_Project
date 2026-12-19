import assert from "node:assert/strict";
import { emptyAmounts } from "./quote-calculation";
import {
  CALC_AUTOSAVE_MS,
  calcAnyDirty,
  calcDirtyPatch,
  calcSliceUnchanged,
  emptyCalcDirty,
} from "./calculation-autosave";
import type { LineRow } from "@/components/calculation-editor/types";

assert.equal(CALC_AUTOSAVE_MS, 800);

const line: LineRow = {
  id: "b1",
  name: "Пульт",
  type: "ITEM",
  lineTotal: 7500,
  costTotal: 0,
  margin: 3750,
  costOverride: 1800,
  catalogOwners: ["SHOW_MASTER"],
  owners: ["SHOW_MASTER"],
  ownersCustom: false,
  mode: "SHARE",
  amounts: emptyAmounts(),
  hasOverride: true,
  toSub: true,
  amountSub: 3750,
};

const current = {
  sharesCustom: false,
  shares: [{ company: "SHOW_MASTER" as const, percent: 100 }],
  expenses: [],
  lines: [line],
  assignments: [],
};

assert.equal(calcAnyDirty(emptyCalcDirty()), false);
assert.equal(calcDirtyPatch(emptyCalcDirty(), current), null);

{
  const dirty = emptyCalcDirty();
  dirty.lines = true;
  const patch = calcDirtyPatch(dirty, current);
  assert.deepEqual(Object.keys(patch ?? {}), ["lines"]);
  assert.equal(patch?.lines?.[0].amountSub, 3750);
}

{
  const dirty = emptyCalcDirty();
  dirty.shares = true;
  dirty.assignments = true;
  const patch = calcDirtyPatch(dirty, current);
  assert.deepEqual(Object.keys(patch ?? {}).sort(), [
    "assignments",
    "shares",
    "sharesCustom",
  ]);
  assert.equal(patch?.sharesCustom, false);
  assert.deepEqual(patch?.shares, []);
}

assert.equal(calcSliceUnchanged(3, 3), true);
assert.equal(calcSliceUnchanged(3, 4), false);

console.log("calculation-autosave tests ok");
