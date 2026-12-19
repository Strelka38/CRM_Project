import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { emptyAmounts } from "@/lib/quote-calculation";
import {
  incompleteSubAllocationMessage,
  lineSubExpense,
  nextCostOverrideAfterCsvImport,
  previouslyAssignedOnBlock,
} from "@/lib/calc-subcontract";
import { lineCost, lineSubIncome } from "@/components/calculation-editor/totals";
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
    margin: 2500,
    costOverride: null,
    regularCostTotal: 0,
    toSub: true,
    amountSub: 2500,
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
assert.equal(lineSubIncome(saved), 2500);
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

assert.equal(
  lineSubExpense({
    toSub: true,
    allocations: [{ subcontractorId: "s1", amount: 3456 }],
  }),
  3456,
);
assert.equal(nextCostOverrideAfterCsvImport({ stored: null }), null);
assert.equal(nextCostOverrideAfterCsvImport({ stored: 1800 }), 1800);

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
assert.equal(
  (buildSaveBody({ lines: [saved] }, current).lineOverrides as Array<{ amountSub: number }>)[0]
    .amountSub,
  2500,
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

const amountSubMigration = readFileSync(
  new URL(
    "../../../../prisma/migrations/20261219233000_calc_amount_sub/migration.sql",
    import.meta.url,
  ),
  "utf8",
);
assert.match(amountSubMigration, /ADD COLUMN IF NOT EXISTS "amountSub"/);
assert.doesNotMatch(amountSubMigration, /DROP TABLE/);
assert.doesNotMatch(amountSubMigration, /DROP COLUMN/);

const ensure = readFileSync(
  new URL("../../../../prisma/ensure-columns.sql", import.meta.url),
  "utf8",
);
assert.match(ensure, /CREATE TABLE IF NOT EXISTS "Subcontractor"/);
assert.match(ensure, /ADD COLUMN IF NOT EXISTS "amountSub"/);
assert.doesNotMatch(ensure, /DROP TABLE IF EXISTS "Subcontractor"/);

const dockerEnsure = readFileSync(
  new URL("../../../../prisma/ensure-schema.ts", import.meta.url),
  "utf8",
);
assert.match(dockerEnsure, /ADD COLUMN IF NOT EXISTS "amountSub"/);

const runtimeEnsure = readFileSync(
  new URL("../../../../src/lib/ensure-schema.ts", import.meta.url),
  "utf8",
);
assert.match(runtimeEnsure, /ADD COLUMN IF NOT EXISTS "amountSub"/);

const db = readFileSync(
  new URL("../../../../src/lib/db.ts", import.meta.url),
  "utf8",
);
assert.match(db, /SCHEMA_VERSION = "calc-amount-sub-v1"/);

const calcRoute = readFileSync(
  new URL("./[id]/route.ts", import.meta.url),
  "utf8",
);
assert.match(calcRoute, /subIncome: discountedIncome\(split\.sub, incomeScale\)/);
assert.match(calcRoute, /lineRecipientOwners/);

const backup = readFileSync(
  new URL("../../../../src/lib/quote-backup.ts", import.meta.url),
  "utf8",
);
assert.match(backup, /amountSub: num\(rec.amountSub, 0\)/);
