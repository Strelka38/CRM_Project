import assert from "node:assert/strict";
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

const lines = new Map<string, SectionSumLine>([
  ["a", { lineTotal: 7500, costTotal: 1000, costOverride: null }],
  ["b", { lineTotal: 3000, costTotal: 500, costOverride: 200 }],
  ["kit", { lineTotal: 9000, costTotal: 0, costOverride: null }],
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
assert.equal(sum.cost, 1000 + 200 + 0);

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
assert.equal(loose.cost, 1000);
