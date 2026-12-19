import assert from "node:assert/strict";
import { emptyAmounts, computeQuoteCalculation } from "./quote-calculation";
import {
  allocationSum,
  assignedAllocationSum,
  assertKnownSubcontractors,
  hasAssignedAllocations,
  incompleteSubAllocationMessage,
  lineSubExpense,
  nextCostOverrideAfterCsvImport,
  parseSubAllocations,
  previouslyAssignedOnBlock,
  SUBCONTRACTOR_DIRECTORY_SELECT,
  SUBCONTRACTOR_PICKER_SELECT,
  subcontractorListSearchWhere,
  toSubcontractorDirectoryRow,
  toSubcontractorPickerRow,
  totalsBySubcontractor,
} from "./calc-subcontract";

const parsed = parseSubAllocations([
  { subcontractorId: "a", amount: 700 },
  { subcontractorId: "b", amount: 400 },
]);
assert.equal(parsed.ok, true);
if (parsed.ok) {
  assert.equal(allocationSum(parsed.allocations), 1100);
}

assert.equal(parseSubAllocations([{ subcontractorId: "", amount: 1 }]).ok, false);
assert.equal(
  parseSubAllocations([
    { subcontractorId: "a", amount: 1 },
    { subcontractorId: "a", amount: 2 },
  ]).ok,
  false,
);
assert.equal(parseSubAllocations([{ subcontractorId: "a", amount: -5 }]).ok, false);
assert.equal(parseSubAllocations([{ subcontractorId: "a", amount: Number.NaN }]).ok, false);
assert.equal(parseSubAllocations("nope").ok, false);

assert.equal(hasAssignedAllocations([]), false);
assert.equal(hasAssignedAllocations([{ subcontractorId: "a" }]), true);
assert.equal(
  assignedAllocationSum([
    { subcontractorId: "", amount: 3456 },
    { subcontractorId: "a", amount: 700 },
  ]),
  700,
);
assert.equal(
  incompleteSubAllocationMessage([
    { toSub: true, subAllocations: [{ subcontractorId: "", amount: 3456 }] },
  ]),
  "Укажите субподрядчика для введённой суммы расхода",
);
assert.equal(
  incompleteSubAllocationMessage([
    { toSub: true, subAllocations: [{ subcontractorId: "", amount: 0 }] },
  ]),
  "Выберите субподрядчика или удалите незаполненную строку расхода",
);
assert.equal(
  incompleteSubAllocationMessage([
    {
      toSub: true,
      subAllocations: [
        { subcontractorId: "s1", amount: 100 },
        { subcontractorId: "", amount: 50 },
      ],
    },
  ]),
  "Укажите субподрядчика для введённой суммы расхода",
);
assert.deepEqual(
  [...previouslyAssignedOnBlock(
    [
      { blockId: "b1", subcontractorId: "old" },
      { blockId: "b2", subcontractorId: "other" },
    ],
    "b2",
  )],
  ["other"],
);

assert.equal(
  assertKnownSubcontractors(
    [{ subcontractorId: "missing", amount: 1 }],
    new Set(["a"]),
  ),
  "Субподрядчик не найден",
);
assert.equal(
  assertKnownSubcontractors(
    [{ subcontractorId: "old", amount: 1 }],
    new Set(["old"]),
    new Set(),
    new Set(),
  ),
  "Нельзя назначить архивного субподрядчика",
);
assert.equal(
  assertKnownSubcontractors(
    [{ subcontractorId: "old", amount: 1 }],
    new Set(["old"]),
    new Set(["old"]),
    new Set(),
  ),
  null,
);
assert.equal(
  assertKnownSubcontractors(
    [{ subcontractorId: "old", amount: 1 }],
    new Set(["old"]),
    previouslyAssignedOnBlock(
      [{ blockId: "other-block", subcontractorId: "old" }],
      "new-block",
    ),
    new Set(),
  ),
  "Нельзя назначить архивного субподрядчика",
);

assert.equal(
  lineSubExpense({
    toSub: true,
    allocations: [],
  }),
  0,
);
assert.equal(
  lineSubExpense({
    toSub: true,
    allocations: [
      { subcontractorId: "a", amount: 700 },
      { subcontractorId: "b", amount: 400 },
    ],
  }),
  1100,
);
assert.equal(
  lineSubExpense({
    toSub: false,
    allocations: [{ subcontractorId: "a", amount: 700 }],
  }),
  0,
);
assert.equal(
  lineSubExpense({
    toSub: true,
    allocations: [
      { subcontractorId: "", amount: 3456 },
      { subcontractorId: "a", amount: 700 },
    ],
  }),
  700,
);
assert.equal(nextCostOverrideAfterCsvImport({ stored: 1800 }), 1800);
assert.equal(nextCostOverrideAfterCsvImport({ stored: null }), null);

const calc = computeQuoteCalculation({
  durationDays: 1,
  discountPercent: 0,
  lines: [
    {
      block: {
        id: "zoom",
        type: "ITEM",
        sortOrder: 0,
        name: "Zoom",
        qty: 1,
        unitPrice: 3000,
        dayMode: "FIXED1",
        itemKind: "SERVICE",
      },
      catalogOwners: ["NE_EVENT"],
      unitCost: null,
      override: {
        mode: "SHARE",
        ownersCustom: false,
        owners: ["NE_EVENT"],
        amounts: emptyAmounts(),
        costOverride: 1800,
        toSub: true,
        subAllocations: [
          { subcontractorId: "a", amount: 700 },
          { subcontractorId: "b", amount: 400 },
        ],
      },
    },
  ],
  expenses: [],
  sharesCustom: false,
});
assert.equal(calc.cogsTotal, 1100);
assert.equal(calc.subIncomeTotal, 1500);
assert.equal(calc.subExpenseTotal, 1100);
assert.equal(calc.subRemainder, 400);
assert.equal(calc.marginTotal, 1500);
assert.equal(calc.breakdown.find((b) => b.company === "NE_EVENT")?.cogs, 0);
assert.equal(calc.breakdown.find((b) => b.company === "NE_EVENT")?.revenue, 1500);
assert.equal(calc.netTotal, 1900);

const emptySub = computeQuoteCalculation({
  durationDays: 1,
  discountPercent: 0,
  lines: [
    {
      block: {
        id: "zoom",
        type: "ITEM",
        sortOrder: 0,
        name: "Zoom",
        qty: 1,
        unitPrice: 3000,
        dayMode: "FIXED1",
        itemKind: "SERVICE",
      },
      catalogOwners: ["NE_EVENT"],
      unitCost: null,
      override: {
        mode: "SHARE",
        ownersCustom: false,
        owners: ["NE_EVENT"],
        amounts: emptyAmounts(),
        costOverride: 1800,
        toSub: true,
        subAllocations: [],
      },
    },
  ],
  expenses: [],
  sharesCustom: false,
});
assert.equal(emptySub.cogsTotal, 0);
assert.equal(emptySub.subIncomeTotal, 1500);
assert.equal(emptySub.marginTotal, 1500);
assert.equal(emptySub.subRemainder, 1500);

assert.deepEqual(
  totalsBySubcontractor([
    {
      toSub: true,
      subAllocations: [
        { subcontractorId: "b", amount: 400 },
        { subcontractorId: "a", amount: 700 },
      ],
    },
    {
      toSub: true,
      subAllocations: [{ subcontractorId: "a", amount: 100 }],
    },
    {
      toSub: false,
      subAllocations: [{ subcontractorId: "a", amount: 999 }],
    },
  ]),
  [
    { subcontractorId: "a", amount: 800 },
    { subcontractorId: "b", amount: 400 },
  ],
);

assert.deepEqual(SUBCONTRACTOR_PICKER_SELECT, {
  id: true,
  name: true,
  active: true,
});
assert.equal("contact" in SUBCONTRACTOR_PICKER_SELECT, false);
assert.equal("phone" in SUBCONTRACTOR_PICKER_SELECT, false);
assert.equal("comment" in SUBCONTRACTOR_PICKER_SELECT, false);
assert.equal("_count" in SUBCONTRACTOR_PICKER_SELECT, false);
assert.equal(SUBCONTRACTOR_DIRECTORY_SELECT.contact, true);
assert.equal(SUBCONTRACTOR_DIRECTORY_SELECT.phone, true);
assert.equal(SUBCONTRACTOR_DIRECTORY_SELECT.comment, true);
assert.deepEqual(SUBCONTRACTOR_DIRECTORY_SELECT._count, {
  select: { allocations: true },
});

assert.deepEqual(subcontractorListSearchWhere("иван", false), {
  OR: [{ name: { contains: "иван", mode: "insensitive" } }],
});
assert.equal(
  JSON.stringify(subcontractorListSearchWhere("иван", false)).includes("phone"),
  false,
);
assert.equal(subcontractorListSearchWhere("  ", false), undefined);
const directorySearch = subcontractorListSearchWhere("иван", true);
assert.equal(directorySearch?.OR.length, 4);
assert.equal(
  directorySearch?.OR.some((clause) => "phone" in clause),
  true,
);

assert.deepEqual(
  toSubcontractorPickerRow({
    id: "s1",
    name: "Свет",
    active: true,
    contact: "Иван",
    phone: "123",
    comment: "секрет",
  } as { id: string; name: string; active: boolean }),
  { id: "s1", name: "Свет", active: true },
);
assert.equal(
  "contact" in
    toSubcontractorPickerRow({ id: "s1", name: "Свет", active: true }),
  false,
);

const directoryRow = toSubcontractorDirectoryRow({
  id: "s1",
  name: "Свет",
  contact: "Иван",
  phone: "123",
  comment: "ок",
  active: true,
  createdAt: new Date("2026-01-01"),
  updatedAt: new Date("2026-01-02"),
  _count: { allocations: 2 },
});
assert.equal(directoryRow.contact, "Иван");
assert.equal(directoryRow.phone, "123");
assert.equal(directoryRow.comment, "ок");
assert.equal(directoryRow.allocationCount, 2);
assert.equal(directoryRow.used, true);
