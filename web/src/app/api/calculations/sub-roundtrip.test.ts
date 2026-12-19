import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { emptyAmounts } from "@/lib/quote-calculation";
import {
  csvLinePurchase,
  incompleteSubAllocationMessage,
  nextCostOverrideAfterCsvImport,
  previouslyAssignedOnBlock,
  resolveLineCostWithSub,
} from "@/lib/calc-subcontract";
import { lineCost } from "@/components/calculation-editor/totals";
import {
  buildSaveBody,
  mergeDraftAfterSave,
} from "@/components/calculation-editor/payload";
import type { LineRow } from "@/components/calculation-editor/types";
import { reuseBackupSubcontractors } from "@/lib/quote-backup";

function line(over: Partial<LineRow> = {}): LineRow {
  return {
    id: "b1",
    name: "Пульт",
    type: "ITEM",
    lineTotal: 5000,
    costTotal: 3456,
    margin: 1544,
    costOverride: null,
    regularCostTotal: 0,
    toSub: true,
    subAllocations: [{ subcontractorId: "s1", amount: 3456 }],
    catalogOwners: ["SHOW_MASTER"],
    owners: ["SHOW_MASTER"],
    ownersCustom: false,
    mode: "SHARE",
    amounts: emptyAmounts(),
    hasOverride: true,
    ...over,
  };
}

const saved = line();
assert.equal(lineCost(saved), 3456);
assert.equal(lineCost({ ...saved, toSub: false }), 0);

assert.equal(
  lineCost(
    line({
      subAllocations: [{ subcontractorId: "", amount: 3456 }],
    }),
  ),
  0,
);
assert.equal(
  incompleteSubAllocationMessage([
    line({ subAllocations: [{ subcontractorId: "", amount: 3456 }] }),
  ]),
  "Укажите субподрядчика для введённой суммы расхода",
);

const eco = resolveLineCostWithSub({
  clientTotal: 5000,
  qty: 1,
  itemKind: "SERVICE",
  costOverride: null,
  toSub: true,
  allocations: [{ subcontractorId: "s1", amount: 3456 }],
});
assert.equal(eco.cost, 3456);

assert.deepEqual(
  csvLinePurchase({
    costOverride: null,
    toSub: true,
    allocations: [{ subcontractorId: "s1", amount: 3456 }],
  }),
  { costOverride: 3456, costTotal: 3456 },
);
assert.equal(
  nextCostOverrideAfterCsvImport({
    toSub: true,
    hasCost: true,
    imported: 3456,
    stored: null,
  }),
  null,
);

const current = {
  sharesCustom: false,
  shares: [],
  expenses: [],
  lines: [saved],
  assignments: [],
};
assert.deepEqual(Object.keys(buildSaveBody({ assignments: [] }, current)), [
  "assignmentPay",
]);
assert.deepEqual(
  Object.keys(buildSaveBody({ lines: [saved], expenses: [] }, current)).sort(),
  ["expenses", "lineOverrides"],
);

const kept = mergeDraftAfterSave(
  {
    ...current,
    lines: [line({ toSub: true, subAllocations: [{ subcontractorId: "s1", amount: 111 }] })],
  },
  {
    ...current,
    estimateBlocks: [],
    lines: [saved],
  },
  { assignments: [] },
);
assert.equal(kept.lines[0].subAllocations?.[0].amount, 111);

assert.equal(
  previouslyAssignedOnBlock(
    [{ blockId: "other", subcontractorId: "archived" }],
    "b1",
  ).has("archived"),
  false,
);

assert.equal(reuseBackupSubcontractors(new Map([["s1", "s1"]])), true);
assert.equal(reuseBackupSubcontractors(undefined), false);

const migration = readFileSync(
  new URL(
    "../../../../prisma/migrations/20261219220000_subcontractor_expense_split/migration.sql",
    import.meta.url,
  ),
  "utf8",
);
assert.match(migration, /CREATE TABLE IF NOT EXISTS "Subcontractor"/);
assert.match(migration, /CREATE TABLE IF NOT EXISTS "QuoteCalcLineSubAllocation"/);
assert.doesNotMatch(migration, /DROP TABLE/);
assert.doesNotMatch(migration, /DROP COLUMN/);

const ensure = readFileSync(
  new URL("../../../../prisma/ensure-columns.sql", import.meta.url),
  "utf8",
);
assert.match(ensure, /CREATE TABLE IF NOT EXISTS "Subcontractor"/);
assert.doesNotMatch(ensure, /DROP TABLE IF EXISTS "Subcontractor"/);
