import assert from "node:assert/strict";
import { emptyAmounts } from "./quote-calculation";
import {
  CALC_AUTOSAVE_MS,
  calcAnyDirty,
  calcDirtyPatch,
  calcLinesSaveBlock,
  calcSavableDirty,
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

{
  const incomplete = {
    ...line,
    subAllocations: [
      { subcontractorId: "s1", amount: 100 },
      { subcontractorId: "", amount: 40 },
    ],
  };
  const dirty = emptyCalcDirty();
  dirty.lines = true;
  dirty.expenses = true;
  const blocked = {
    ...current,
    lines: [incomplete],
    expenses: [
      {
        name: "Такси",
        amount: 100,
        mode: "SHARE" as const,
        company: null,
        owners: [],
        amounts: emptyAmounts(),
        payeeKind: "NONE" as const,
        userId: null,
        sortOrder: 0,
      },
    ],
  };
  assert.equal(
    calcLinesSaveBlock(blocked.lines),
    "Укажите субподрядчика для введённой суммы расхода",
  );
  assert.deepEqual(calcSavableDirty(dirty, blocked.lines), {
    shares: false,
    expenses: true,
    lines: false,
    assignments: false,
  });
  const patch = calcDirtyPatch(dirty, blocked);
  assert.deepEqual(Object.keys(patch ?? {}), ["expenses"]);
}

{
  const incomplete = {
    ...line,
    subAllocations: [{ subcontractorId: "", amount: 0 }],
  };
  const dirty = emptyCalcDirty();
  dirty.lines = true;
  const blocked = { ...current, lines: [incomplete] };
  assert.equal(
    calcLinesSaveBlock(blocked.lines),
    "Выберите субподрядчика или удалите незаполненную строку расхода",
  );
  assert.equal(calcDirtyPatch(dirty, blocked), null);
}

assert.equal(calcSliceUnchanged(3, 3), true);
assert.equal(calcSliceUnchanged(3, 4), false);

console.log("calculation-autosave tests ok");
