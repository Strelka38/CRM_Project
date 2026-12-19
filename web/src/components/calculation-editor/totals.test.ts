import assert from "node:assert/strict";
import { emptyAmounts } from "@/lib/quote-calculation";
import {
  companyExpenses,
  displayTotals,
  extraExpensesTotal,
  freelanceTotal,
  laborPercent,
  lineAmountGap,
  lineAmountSum,
  lineCost,
  lineIncome,
  lineSubIncome,
  linesCogsTotal,
  localStaffTotals,
  rentalTotal,
  staffLaborTotal,
  staffMontageTotal,
  staffPayableTotal,
} from "./totals";
import type {
  AssignmentRow,
  CalculationTotals,
  ExpenseRow,
  LineRow,
} from "./types";

function line(over: Partial<LineRow> = {}): LineRow {
  return {
    id: "l1",
    name: "Пульт",
    type: "ITEM",
    lineTotal: 3000,
    costTotal: 1800,
    margin: 1200,
    costOverride: null,
    catalogOwners: ["SHOW_MASTER"],
    owners: ["SHOW_MASTER"],
    ownersCustom: false,
    mode: "SHARE",
    amounts: emptyAmounts(),
    hasOverride: false,
    ...over,
  };
}

function person(over: Partial<AssignmentRow> = {}): AssignmentRow {
  return {
    id: "a1",
    userId: "u1",
    userName: "Иванов",
    specialtyId: "s1",
    specialtyName: "Звукорежиссёр",
    kind: "EVENT",
    payMode: "SHIFT",
    hours: null,
    owners: [],
    isFreelancer: false,
    basePay: 5000,
    defaultBase: 5000,
    rateOverride: null,
    bonus: 1000,
    montageAmount: 0,
    pay: 6000,
    ...over,
  };
}

function expense(over: Partial<ExpenseRow> = {}): ExpenseRow {
  return {
    name: "Транспорт",
    amount: 500,
    mode: "SHARE",
    company: null,
    owners: [],
    amounts: emptyAmounts(),
    payeeKind: "NONE",
    userId: null,
    sortOrder: 0,
    ...over,
  };
}

function calc(over: Partial<CalculationTotals> = {}): CalculationTotals {
  return {
    subtotal: 3000,
    discount: 0,
    payable: 3000,
    expensesTotal: 0,
    netTotal: 0,
    sharesCustom: false,
    unassignedRevenue: 0,
    autoShares: [],
    breakdown: [],
    ...over,
  };
}

assert.equal(lineAmountSum(line().amounts), 0);
assert.equal(
  lineAmountSum({ ...line().amounts, SHOW_MASTER: 1200, DIAKOM: 800 }),
  2000,
);
assert.equal(lineAmountSum({ ...line().amounts, SHOW_MASTER: 1200 }, 800), 2000);
assert.equal(lineAmountGap(3000, 2000), 1000);
assert.equal(lineAmountGap(3000, 3000), 0);

assert.equal(lineCost(line()), 0);
assert.equal(lineCost(line({ costOverride: 0 })), 0);
assert.equal(lineCost(line({ costOverride: 2000 })), 0);
assert.equal(lineIncome(line()), 3000);
assert.equal(
  lineIncome(line({ toSub: true, lineTotal: 7500, owners: ["SHOW_MASTER"] })),
  3750,
);
assert.equal(
  lineSubIncome(line({ toSub: true, lineTotal: 7500, owners: ["SHOW_MASTER"] })),
  3750,
);
assert.equal(
  lineSubIncome(
    line({ toSub: true, lineTotal: 7500, owners: ["SHOW_MASTER"] }),
    0.9,
  ),
  3375,
);
assert.equal(
  lineIncome(
    line({
      toSub: true,
      lineTotal: 7500,
      owners: [],
      ownersCustom: true,
      catalogOwners: ["SHOW_MASTER"],
    }),
  ),
  7500,
);
assert.equal(
  lineSubIncome(
    line({
      toSub: true,
      lineTotal: 7500,
      owners: [],
      ownersCustom: true,
      catalogOwners: ["SHOW_MASTER"],
    }),
  ),
  7500,
);
assert.equal(
  lineCost(
    line({
      toSub: true,
      subAllocations: [{ subcontractorId: "s1", amount: 2000 }],
    }),
  ),
  2000,
);
assert.equal(
  lineCost(
    line({
      toSub: true,
      costOverride: 1800,
      regularCostTotal: 1800,
      subAllocations: [],
    }),
  ),
  0,
);
assert.equal(
  lineCost(
    line({
      toSub: true,
      costOverride: 1800,
      subAllocations: [
        { subcontractorId: "s1", amount: 700 },
        { subcontractorId: "s2", amount: 400 },
      ],
    }),
  ),
  1100,
);
assert.equal(
  lineCost(
    line({
      toSub: false,
      costOverride: 1800,
      subAllocations: [{ subcontractorId: "s1", amount: 700 }],
    }),
  ),
  0,
);
assert.equal(
  lineCost(
    line({
      toSub: false,
      costOverride: null,
      costTotal: 3456,
      regularCostTotal: 0,
      subAllocations: [{ subcontractorId: "s1", amount: 3456 }],
    }),
  ),
  0,
);
assert.equal(
  lineCost(
    line({
      toSub: true,
      costOverride: null,
      costTotal: 0,
      regularCostTotal: 0,
      subAllocations: [{ subcontractorId: "", amount: 3456 }],
    }),
  ),
  0,
);
assert.equal(
  lineCost(
    line({
      toSub: true,
      costOverride: null,
      costTotal: 3456,
      regularCostTotal: 0,
      subAllocations: [{ subcontractorId: "s1", amount: 3456 }],
    }),
  ),
  3456,
);
assert.equal(linesCogsTotal([line(), line({ id: "l2", costTotal: -50 })]), 0);
assert.equal(
  linesCogsTotal([
    line({
      toSub: true,
      subAllocations: [{ subcontractorId: "s1", amount: 1100 }],
    }),
  ]),
  1100,
);

// ЗП штата — без фриланса и монтажников; монтажники целиком в монтажные
const staff = [
  person(),
  person({ id: "a2", userId: "u2", isFreelancer: true, basePay: 4000, bonus: 500, montageAmount: 300 }),
  person({ id: "a3", userId: "u3", kind: "MOUNT", basePay: 3000, bonus: 0, pay: 3000, montageAmount: 200, demontageAmount: 100 }),
  person({ id: "a4", userId: "u1", montageAmount: 700, demontageAmount: 50, bonus: -10, basePay: 2000 }),
];
assert.equal(staffLaborTotal(staff), 5000 + 1000 + 2000);
assert.equal(staffMontageTotal(staff), 3000 + 200 + 100 + 700 + 50);
assert.equal(freelanceTotal(staff), 4000 + 500 + 300);
assert.equal(
  staffPayableTotal(staff),
  6000 + 4800 + 3300 + 2750,
);
assert.deepEqual(localStaffTotals(staff), {
  labor: 8000,
  montage: 4050,
  payable: 16850,
  freelance: 4800,
});

// Доля в ЗП: один знак после запятой, без ЗП — ноль
assert.equal(laborPercent({ basePay: 5000, bonus: 1000 }, 8000), 75);
assert.equal(laborPercent({ basePay: 1000, bonus: 0 }, 3000), 33.3);
assert.equal(laborPercent({ basePay: 1000, bonus: 0 }, 0), 0);

// Аренда — один раз на человека, последняя строка выигрывает
assert.equal(
  rentalTotal([
    person({ userId: "u1", rentalAmount: 1000 }),
    person({ id: "a2", userId: "u1", rentalAmount: 1500 }),
    person({ id: "a3", userId: "u2", rentalAmount: 200 }),
    person({ id: "a4", userId: "", rentalAmount: 999 }),
  ]),
  1700,
);

assert.equal(extraExpensesTotal([expense(), expense({ amount: -100 }), expense({ amount: 250 })]), 750);

assert.equal(companyExpenses(undefined), 0);
assert.equal(
  companyExpenses({ cogs: 100, expenses: 20, laborCost: 3, montageCost: 4, agency: 5 }),
  132,
);

// Без Суб. доход равен сумме КП; фактический субподряд — только выплаты
{
  const lines = [line()];
  const assignments = [person()];
  const totals = displayTotals({
    calc: calc(),
    lines,
    expenses: [expense()],
    assignments,
    autoExpenses: [],
    agency: {
      rate: 0.05,
      total: 60,
      deductedTotal: 40,
      incomeOnlyTotal: 20,
      managerOwners: [],
      byCompany: [],
    },
    staff: localStaffTotals(assignments),
    linesCogs: linesCogsTotal(lines),
  });
  assert.equal(totals.cogs, 0);
  assert.equal(totals.margin, 3000);
  assert.equal(totals.subIncome, 0);
  assert.equal(totals.laborTotal, 6000);
  assert.equal(totals.netTotal, 3000 - 0 - 500 - 0 - 6000 - 0 - 40);
  assert.equal(totals.projectExpenses, 0 + 500 + 6000 + 60);
  assert.equal(totals.rentability, Math.round((3000 / 6560) * 100) / 100);
}

{
  const lines = [
    line({
      lineTotal: 7500,
      toSub: true,
      owners: ["SHOW_MASTER"],
      catalogOwners: ["SHOW_MASTER"],
      subAllocations: [{ subcontractorId: "s1", amount: 2000 }],
    }),
  ];
  const totals = displayTotals({
    calc: calc({ subtotal: 7500, payable: 7500 }),
    lines,
    expenses: [],
    assignments: [],
    autoExpenses: [],
    agency: undefined,
    staff: localStaffTotals([]),
    linesCogs: linesCogsTotal(lines),
  });
  assert.equal(totals.subIncome, 3750);
  assert.equal(totals.cogs, 2000);
  assert.equal(totals.subRemainder, 1750);
  assert.equal(totals.margin, 5500);
  assert.equal(totals.netTotal, 5500);
}

{
  const lines = [
    line({
      lineTotal: 7500,
      toSub: true,
      owners: ["SHOW_MASTER"],
      catalogOwners: ["SHOW_MASTER"],
      subAllocations: [{ subcontractorId: "s1", amount: 2000 }],
    }),
  ];
  const totals = displayTotals({
    calc: calc({ subtotal: 7500, payable: 6750, discount: 750 }),
    lines,
    expenses: [],
    assignments: [],
    autoExpenses: [],
    agency: undefined,
    staff: localStaffTotals([]),
    linesCogs: linesCogsTotal(lines),
  });
  assert.equal(totals.subIncome, 3375);
  assert.equal(totals.cogs, 2000);
  assert.equal(totals.subRemainder, 1375);
}

// Пока строк и назначений нет — серверные итоги
{
  const totals = displayTotals({
    calc: calc({ payable: 10000, cogsTotal: 4000, laborTotal: 1000, montageTotal: 500 }),
    lines: [],
    expenses: [],
    assignments: [],
    autoExpenses: [{ name: "Фрилансер", amount: 700, owners: [] }],
    agency: undefined,
    staff: localStaffTotals([]),
    linesCogs: 0,
  });
  assert.equal(totals.cogs, 4000);
  assert.equal(totals.margin, 6000);
  assert.equal(totals.freelance, 700);
  assert.equal(totals.netTotal, 10000 - 4000 - 700 - 1000 - 500);
  assert.equal(totals.agencyTotal, 0);
}
