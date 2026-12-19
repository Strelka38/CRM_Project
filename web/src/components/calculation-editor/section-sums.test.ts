import assert from "node:assert/strict";
import { emptyAmounts } from "@/lib/quote-calculation";
import { sectionSums, type SectionSumBlock, type SectionSumLine } from "./section-sums";

function block(
  id: string,
  type: string,
  extra: Partial<SectionSumBlock> = {},
): SectionSumBlock {
  return {
    id,
    type,
    zoneId: "z1",
    zoneActive: true,
    lineTotal: 0,
    ...extra,
  };
}

function sumLine(
  over: Partial<SectionSumLine> & { lineTotal: number },
): SectionSumLine {
  return {
    mode: "SHARE",
    owners: ["SHOW_MASTER"],
    catalogOwners: ["SHOW_MASTER"],
    amounts: emptyAmounts(),
    ...over,
  };
}

const lines = new Map<string, SectionSumLine>([
  ["a", sumLine({ lineTotal: 7500 })],
  [
    "b",
    sumLine({
      lineTotal: 3000,
      toSub: true,
      subAllocations: [{ subcontractorId: "s1", amount: 200 }],
    }),
  ],
  ["kit", sumLine({ lineTotal: 9000, owners: ["DIAKOM"], catalogOwners: ["DIAKOM"] })],
]);

const blocks = [
  block("sec", "SECTION"),
  block("a", "ITEM"),
  block("note", "NOTE"),
  block("b", "ITEM"),
  block("kit", "KIT_HEADER"),
  block("sec2", "SECTION"),
  block("c", "ITEM", { lineTotal: 4000 }),
];

const sum = sectionSums(blocks, lines, 0);
assert.equal(sum.client, 7500 + 3000 + 9000);
assert.equal(sum.income, 7500 + 1500 + 9000);
assert.equal(sum.cost, 0 + 200 + 0);

const next = sectionSums(blocks, lines, 5);
assert.equal(next.client, 4000);
assert.equal(next.cost, 0);

const off = sectionSums(
  [
    block("sec", "SECTION"),
    block("a", "ITEM", { zoneActive: false }),
    block("b", "ITEM"),
  ],
  lines,
  0,
);
assert.equal(off.client, 3000);
assert.equal(off.income, 1500);
assert.equal(off.cost, 200);

const otherZone = sectionSums(
  [
    block("sec", "SECTION", { zoneId: "z1" }),
    block("a", "ITEM", { zoneId: "z2" }),
  ],
  lines,
  0,
);
assert.equal(otherZone.client, 0);

const loose = sectionSums(
  [
    block("sec", "SECTION", { zoneId: null }),
    block("a", "ITEM", { zoneId: "z2" }),
  ],
  lines,
  0,
);
assert.equal(loose.client, 7500);
assert.equal(loose.income, 7500);
assert.equal(loose.cost, 0);

const discounted = sectionSums(blocks, lines, 0, 0.9);
assert.equal(discounted.client, 7500 + 3000 + 9000);
assert.equal(discounted.income, Math.round(7500 * 0.9) + Math.round(1500 * 0.9) + Math.round(9000 * 0.9));
assert.equal(discounted.cost, 200);

const customEmpty = sectionSums(
  [block("sec", "SECTION"), block("a", "ITEM")],
  new Map([
    [
      "a",
      sumLine({
        lineTotal: 7500,
        toSub: true,
        owners: [],
        ownersCustom: true,
        catalogOwners: ["SHOW_MASTER"],
      }),
    ],
  ]),
  0,
  0.9,
);
assert.equal(customEmpty.income, 6750);
assert.equal(customEmpty.cost, 0);
