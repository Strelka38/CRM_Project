import assert from "node:assert/strict";
import { emptyAmounts, computeQuoteCalculation } from "./quote-calculation";
import {
  calcDiscountScale,
  discountedIncome,
  lineDisplayIncome,
  lineRecipientOwners,
  seedRecipientAmounts,
  shareRecipientCount,
  splitLineRecipients,
} from "./calc-line-split";

const ownersShm = ["SHOW_MASTER"] as const;
const ownersShmDk = ["SHOW_MASTER", "DIAKOM"] as const;

assert.deepEqual(
  lineRecipientOwners({
    ownersCustom: true,
    owners: [],
    catalogOwners: ["SHOW_MASTER"],
  }),
  [],
);
assert.deepEqual(
  lineRecipientOwners({
    ownersCustom: false,
    owners: [],
    catalogOwners: ["SHOW_MASTER"],
  }),
  ["SHOW_MASTER"],
);
assert.equal(calcDiscountScale(7500, 6750), 0.9);
assert.equal(discountedIncome(3750, 0.9), 3375);
assert.equal(discountedIncome(2000, 0.9), 1800);

assert.equal(shareRecipientCount(["SHOW_MASTER"], true), 2);
assert.equal(shareRecipientCount(["SHOW_MASTER", "DIAKOM"], true), 3);
assert.equal(shareRecipientCount([], true), 1);
assert.equal(shareRecipientCount(["SHOW_MASTER"], false), 1);

{
  const split = splitLineRecipients({
    lineTotal: 7500,
    mode: "SHARE",
    owners: [...ownersShm],
    amounts: emptyAmounts(),
    toSub: true,
  });
  assert.equal(split.companies.SHOW_MASTER, 3750);
  assert.equal(split.sub, 3750);
  assert.equal(split.unassigned, 0);
}

{
  const split = splitLineRecipients({
    lineTotal: 7500,
    mode: "SHARE",
    owners: [...ownersShmDk],
    amounts: emptyAmounts(),
    toSub: true,
  });
  assert.equal(split.companies.SHOW_MASTER, 2500);
  assert.equal(split.companies.DIAKOM, 2500);
  assert.equal(split.sub, 2500);
}

{
  const split = splitLineRecipients({
    lineTotal: 7500,
    mode: "SHARE",
    owners: [],
    amounts: emptyAmounts(),
    toSub: true,
  });
  assert.equal(split.sub, 7500);
  assert.equal(split.companies.SHOW_MASTER, 0);
}

{
  const split = splitLineRecipients({
    lineTotal: 7500,
    mode: "SHARE",
    owners: [...ownersShm],
    amounts: emptyAmounts(),
    toSub: false,
  });
  assert.equal(split.sub, 0);
  assert.equal(split.companies.SHOW_MASTER, 7500);
}

{
  const split = splitLineRecipients({
    lineTotal: 7500,
    mode: "AMOUNT",
    owners: [...ownersShm],
    amounts: { SHOW_MASTER: 4000, DIAKOM: 0, NE_EVENT: 0 },
    toSub: true,
    amountSub: 0,
  });
  assert.equal(split.sub, 0);
  assert.equal(split.companies.SHOW_MASTER, 4000);
  assert.equal(split.unassigned, 3500);
}

{
  const split = splitLineRecipients({
    lineTotal: 7500,
    mode: "AMOUNT",
    owners: [...ownersShm],
    amounts: { SHOW_MASTER: 3750, DIAKOM: 0, NE_EVENT: 0 },
    toSub: true,
    amountSub: 3750,
  });
  assert.equal(split.sub, 3750);
  assert.equal(split.unassigned, 0);
}

assert.deepEqual(seedRecipientAmounts(["SHOW_MASTER"], 7500, true), {
  amounts: { SHOW_MASTER: 3750, DIAKOM: 0, NE_EVENT: 0 },
  amountSub: 3750,
});
assert.deepEqual(seedRecipientAmounts(["SHOW_MASTER", "DIAKOM"], 7500, true), {
  amounts: { SHOW_MASTER: 2500, DIAKOM: 2500, NE_EVENT: 0 },
  amountSub: 2500,
});
assert.equal(seedRecipientAmounts([], 7500, true).amountSub, 7500);

assert.equal(
  lineDisplayIncome({
    lineTotal: 7500,
    mode: "SHARE",
    owners: [...ownersShm],
    amounts: emptyAmounts(),
    toSub: true,
  }),
  3750,
);
assert.equal(
  lineDisplayIncome({
    lineTotal: 7500,
    mode: "SHARE",
    owners: [...ownersShm],
    amounts: emptyAmounts(),
    toSub: false,
  }),
  7500,
);

function item(over: {
  id: string;
  unitPrice: number;
  owners: Array<"SHOW_MASTER" | "DIAKOM" | "NE_EVENT">;
  catalogOwners?: Array<"SHOW_MASTER" | "DIAKOM" | "NE_EVENT">;
  ownersCustom?: boolean;
  toSub?: boolean;
  amountSub?: number;
  mode?: "SHARE" | "AMOUNT";
  amounts?: ReturnType<typeof emptyAmounts>;
  allocations?: Array<{ subcontractorId: string; amount: number }>;
  costOverride?: number | null;
  unitCost?: number | null;
  days?: number;
}) {
  return {
    block: {
      id: over.id,
      type: "ITEM" as const,
      sortOrder: 0,
      name: over.id,
      qty: 1,
      unitPrice: over.unitPrice,
      dayMode: "FIXED1" as const,
      itemKind: "SERVICE" as const,
    },
    catalogOwners: over.catalogOwners ?? over.owners,
    unitCost: over.unitCost ?? 1800,
    override: {
      mode: over.mode ?? ("SHARE" as const),
      ownersCustom: Boolean(over.ownersCustom),
      owners: over.owners,
      amounts: over.amounts ?? emptyAmounts(),
      costOverride: over.costOverride ?? 1800,
      toSub: Boolean(over.toSub),
      amountSub: over.amountSub ?? 0,
      subAllocations: over.allocations ?? [],
    },
  };
}

{
  const calc = computeQuoteCalculation({
    durationDays: 1,
    discountPercent: 0,
    lines: [item({ id: "shm-sub", unitPrice: 7500, owners: ["SHOW_MASTER"], toSub: true })],
    expenses: [],
    sharesCustom: false,
  });
  assert.equal(calc.payable, 7500);
  assert.equal(calc.breakdown.find((b) => b.company === "SHOW_MASTER")?.revenue, 3750);
  assert.equal(calc.subIncomeTotal, 3750);
  assert.equal(calc.cogsTotal, 0);
  assert.equal(calc.subRemainder, 3750);
  assert.equal(calc.marginTotal, 3750);
  assert.equal(calc.netTotal, 3750 + 3750);
}

{
  const calc = computeQuoteCalculation({
    durationDays: 1,
    discountPercent: 0,
    lines: [
      item({
        id: "three",
        unitPrice: 7500,
        owners: ["SHOW_MASTER", "DIAKOM"],
        toSub: true,
      }),
    ],
    expenses: [],
    sharesCustom: false,
  });
  assert.equal(calc.breakdown.find((b) => b.company === "SHOW_MASTER")?.revenue, 2500);
  assert.equal(calc.breakdown.find((b) => b.company === "DIAKOM")?.revenue, 2500);
  assert.equal(calc.subIncomeTotal, 2500);
}

{
  const calc = computeQuoteCalculation({
    durationDays: 1,
    discountPercent: 0,
    lines: [item({ id: "only-sub", unitPrice: 7500, owners: [], toSub: true })],
    expenses: [],
    sharesCustom: false,
  });
  assert.equal(calc.subIncomeTotal, 7500);
  assert.equal(calc.marginTotal, 0);
  assert.equal(calc.unassignedRevenue, 0);
}

{
  const calc = computeQuoteCalculation({
    durationDays: 1,
    discountPercent: 0,
    lines: [item({ id: "plain", unitPrice: 7500, owners: ["SHOW_MASTER"] })],
    expenses: [],
    sharesCustom: false,
  });
  assert.equal(calc.subIncomeTotal, 0);
  assert.equal(calc.cogsTotal, 0);
  assert.equal(calc.marginTotal, 7500);
  assert.equal(calc.breakdown.find((b) => b.company === "SHOW_MASTER")?.revenue, 7500);
}

{
  const calc = computeQuoteCalculation({
    durationDays: 1,
    discountPercent: 0,
    lines: [
      item({
        id: "paid",
        unitPrice: 7500,
        owners: ["SHOW_MASTER"],
        toSub: true,
        allocations: [{ subcontractorId: "s1", amount: 2000 }],
      }),
    ],
    expenses: [],
    sharesCustom: false,
  });
  assert.equal(calc.subIncomeTotal, 3750);
  assert.equal(calc.subExpenseTotal, 2000);
  assert.equal(calc.cogsTotal, 2000);
  assert.equal(calc.subRemainder, 1750);
  assert.equal(calc.breakdown.find((b) => b.company === "SHOW_MASTER")?.cogs, 0);
  assert.equal(calc.breakdown.find((b) => b.company === "SHOW_MASTER")?.revenue, 3750);
  assert.equal(calc.netTotal, 3750 + 1750);
  assert.equal(calc.payable, 7500);
}

{
  const calc = computeQuoteCalculation({
    durationDays: 1,
    discountPercent: 10,
    lines: [
      item({
        id: "disc",
        unitPrice: 7500,
        owners: ["SHOW_MASTER"],
        toSub: true,
        allocations: [{ subcontractorId: "s1", amount: 2000 }],
      }),
    ],
    expenses: [],
    sharesCustom: false,
  });
  assert.equal(calc.payable, 6750);
  assert.equal(calc.subIncomeTotal, 3375);
  assert.equal(calc.breakdown.find((b) => b.company === "SHOW_MASTER")?.revenue, 3375);
  assert.equal(calc.subExpenseTotal, 2000);
  assert.equal(calc.subRemainder, 1375);
}

{
  const calc = computeQuoteCalculation({
    durationDays: 1,
    discountPercent: 0,
    lines: [
      item({
        id: "custom-empty",
        unitPrice: 7500,
        owners: [],
        catalogOwners: ["SHOW_MASTER"],
        ownersCustom: true,
        toSub: true,
      }),
    ],
    expenses: [],
    sharesCustom: false,
  });
  assert.equal(calc.subIncomeTotal, 7500);
  assert.equal(calc.breakdown.find((b) => b.company === "SHOW_MASTER")?.revenue ?? 0, 0);
  assert.equal(calc.unassignedRevenue, 0);
}

{
  const calc = computeQuoteCalculation({
    durationDays: 2,
    discountPercent: 0,
    lines: [
      {
        ...item({
          id: "days",
          unitPrice: 3750,
          owners: ["SHOW_MASTER"],
          toSub: true,
        }),
        block: {
          id: "days",
          type: "ITEM" as const,
          sortOrder: 0,
          name: "days",
          qty: 1,
          unitPrice: 3750,
          dayMode: "FULL_DAYS" as const,
          itemKind: "SERVICE" as const,
        },
      },
    ],
    expenses: [],
    sharesCustom: false,
  });
  assert.equal(calc.payable, 7500);
  assert.equal(calc.subIncomeTotal, 3750);
}

{
  const calc = computeQuoteCalculation({
    durationDays: 1,
    discountPercent: 0,
    lines: [
      item({
        id: "amount",
        unitPrice: 7500,
        owners: ["SHOW_MASTER"],
        toSub: true,
        mode: "AMOUNT",
        amounts: { SHOW_MASTER: 5000, DIAKOM: 0, NE_EVENT: 0 },
        amountSub: 2500,
      }),
    ],
    expenses: [],
    sharesCustom: true,
    customShares: [
      { company: "SHOW_MASTER", percent: 100 },
      { company: "DIAKOM", percent: 0 },
      { company: "NE_EVENT", percent: 0 },
    ],
  });
  assert.equal(calc.breakdown.find((b) => b.company === "SHOW_MASTER")?.revenue, 5000);
  assert.equal(calc.subIncomeTotal, 2500);
  assert.equal(calc.unassignedRevenue, 0);
}

{
  const calc = computeQuoteCalculation({
    durationDays: 1,
    discountPercent: 0,
    lines: [
      item({
        id: "share-custom",
        unitPrice: 7500,
        owners: ["SHOW_MASTER"],
        toSub: true,
      }),
    ],
    expenses: [],
    sharesCustom: true,
    customShares: [
      { company: "DIAKOM", percent: 100 },
      { company: "SHOW_MASTER", percent: 0 },
      { company: "NE_EVENT", percent: 0 },
    ],
  });
  assert.equal(calc.subIncomeTotal, 3750);
  assert.equal(calc.breakdown.find((b) => b.company === "DIAKOM")?.revenue, 3750);
  assert.equal(calc.breakdown.find((b) => b.company === "SHOW_MASTER")?.revenue ?? 0, 0);
}

console.log("calc-line-split tests ok");
