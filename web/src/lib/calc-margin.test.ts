import assert from "node:assert/strict";
import { resolveLineEconomics, isCostAwareKind } from "./calc-line-cost";
import {
  formatRentability,
  rentabilityRatio,
  rentabilityTone,
} from "./rentability";
import { emptyAmounts, computeQuoteCalculation } from "./quote-calculation";
import {
  buildFreelancerExpenseInputs,
  buildLaborAndMontageBreakdown,
  staffAssignmentTotal,
} from "./calc-labor";
import type { AssignmentLike } from "./quote-assignments";

assert.equal(isCostAwareKind("SERVICE"), true);
assert.equal(isCostAwareKind("PERSONNEL"), true);
assert.equal(isCostAwareKind("EQUIPMENT", "Zoom"), true);
assert.equal(isCostAwareKind("EQUIPMENT", "Ноутбук (контент, zoom)"), false);
assert.equal(isCostAwareKind("EQUIPMENT", "Микшер"), false);

const serviceDefault = resolveLineEconomics({
  clientTotal: 10000,
  qty: 1,
  itemKind: "SERVICE",
  name: "Монтаж оборудования",
});
assert.equal(serviceDefault.cost, 0);
assert.equal(serviceDefault.margin, 10000);
assert.equal(serviceDefault.costSource, "none");

const shiftDefault = resolveLineEconomics({
  clientTotal: 8000,
  qty: 1,
  itemKind: "PERSONNEL",
  name: "Звукооператор",
});
assert.equal(shiftDefault.cost, 0);
assert.equal(shiftDefault.margin, 8000);
assert.equal(shiftDefault.costSource, "none");

const pass = resolveLineEconomics({
  clientTotal: 3000,
  qty: 1,
  itemKind: "EQUIPMENT",
  name: "Zoom",
});
assert.equal(pass.cost, 3000);
assert.equal(pass.margin, 0);
assert.equal(pass.costSource, "passthrough");

const zoom = resolveLineEconomics({
  clientTotal: 3000,
  qty: 1,
  itemKind: "SERVICE",
  name: "Zoom",
  costOverride: 1800,
});
assert.equal(zoom.cost, 1800);
assert.equal(zoom.margin, 1200);

const fromCatalog = resolveLineEconomics({
  clientTotal: 3000,
  qty: 1,
  itemKind: "SERVICE",
  catalogUnitCost: 1800,
});
assert.equal(fromCatalog.cost, 1800);
assert.equal(fromCatalog.margin, 1200);

const gear = resolveLineEconomics({
  clientTotal: 5000,
  qty: 1,
  itemKind: "EQUIPMENT",
  name: "Микшер",
});
assert.equal(gear.cost, 0);
assert.equal(gear.margin, 5000);

const laptop = resolveLineEconomics({
  clientTotal: 2500,
  qty: 1,
  itemKind: "EQUIPMENT",
  name: "Ноутбук (контент, zoom)",
});
assert.equal(laptop.cost, 0);
assert.equal(laptop.margin, 2500);
assert.equal(laptop.costSource, "none");

const zoomLine = {
  block: {
    id: "zoom",
    type: "ITEM" as const,
    sortOrder: 0,
    name: "Zoom",
    qty: 1,
    unitPrice: 3000,
    dayMode: "FIXED1",
    itemKind: "SERVICE",
  },
  catalogOwners: ["NE_EVENT" as const],
  unitCost: null,
  override: {
    mode: "SHARE" as const,
    ownersCustom: false,
    owners: ["NE_EVENT" as const],
    amounts: emptyAmounts(),
    costOverride: 1800,
  },
};

const calc = computeQuoteCalculation({
  durationDays: 1,
  discountPercent: 0,
  lines: [zoomLine],
  expenses: [],
  sharesCustom: false,
});

assert.equal(calc.payable, 3000);
assert.equal(calc.cogsTotal, 1800);
assert.equal(calc.marginTotal, 1200);
const ne = calc.breakdown.find((b) => b.company === "NE_EVENT");
assert.ok(ne);
assert.equal(ne.revenue, 1200);
assert.equal(ne.cogs, 1800);
assert.equal(ne.expenses, 0);
assert.equal(ne.net, 1200);

const noCost = computeQuoteCalculation({
  durationDays: 1,
  discountPercent: 0,
  lines: [
    {
      ...zoomLine,
      override: {
        ...zoomLine.override,
        costOverride: null,
      },
    },
  ],
  expenses: [],
  sharesCustom: false,
});
assert.equal(noCost.marginTotal, 3000);
assert.equal(noCost.cogsTotal, 0);
assert.equal(noCost.breakdown.find((b) => b.company === "NE_EVENT")?.revenue ?? 0, 3000);

const discounted = computeQuoteCalculation({
  durationDays: 1,
  discountPercent: 10,
  lines: [zoomLine],
  expenses: [],
  sharesCustom: false,
});
assert.equal(discounted.payable, 2700);
assert.equal(discounted.cogsTotal, 1800);
assert.equal(discounted.marginTotal, 900);
assert.equal(discounted.breakdown.find((b) => b.company === "NE_EVENT")?.revenue, 900);
assert.equal(discounted.breakdown.find((b) => b.company === "NE_EVENT")?.net, 900);

const freelancer: AssignmentLike = {
  id: "a1",
  userId: null,
  specialtyId: "sp",
  payMode: "SHIFT",
  hours: null,
  rateOverride: 4000,
  bonus: 0,
  montageAmount: 1500,
  isFreelancer: true,
  freelancerName: "Иванов",
  owners: ["NE_EVENT"],
  specialty: { id: "sp", name: "Звук" },
};

const autoExp = buildFreelancerExpenseInputs([freelancer]);
assert.equal(autoExp.length, 2);
assert.match(autoExp[0].name, /Фриланс: Иванов/);
assert.equal(autoExp[0].amount, 4000);
assert.match(autoExp[1].name, /Монтаж \(фриланс\): Иванов/);
assert.equal(autoExp[1].amount, 1500);

const withFreelance = computeQuoteCalculation({
  durationDays: 1,
  discountPercent: 0,
  lines: [zoomLine],
  expenses: autoExp,
  sharesCustom: false,
});
const ne2 = withFreelance.breakdown.find((b) => b.company === "NE_EVENT");
assert.ok(ne2);
assert.equal(ne2.revenue, 1200);
assert.equal(ne2.expenses, 5500);
assert.equal(ne2.freelanceCost, 5500);
assert.equal(ne2.net, 1200 - 5500);

const mountWorker: AssignmentLike = {
  id: "m1",
  userId: "u1",
  specialtyId: "sp",
  kind: "MOUNT",
  payMode: "SHIFT",
  hours: null,
  rateOverride: 12000,
  bonus: 0,
  montageAmount: 0,
  isFreelancer: false,
  freelancerName: "",
  owners: ["NE_EVENT"],
  specialty: { id: "sp", name: "Монтажник" },
  user: {
    id: "u1",
    name: "Петров",
    owners: ["NE_EVENT"],
    specialties: [{ specialtyId: "sp", hourlyRate: 0, shiftRate: 8000 }],
  },
};

const montageDelta = buildLaborAndMontageBreakdown({
  assignments: [mountWorker],
  revenueByCompany: { NE_EVENT: 1200 },
  expensesByCompany: { NE_EVENT: 0 },
  montageBudget: 10000,
  montageBudgetByCompany: { NE_EVENT: 10000 },
});
assert.equal(montageDelta.montageBudget, 10000);
assert.equal(montageDelta.montageActual, 12000);
assert.equal(montageDelta.montageOverage, 2000);
assert.equal(montageDelta.montageSplit.overage.byCompany.NE_EVENT, 2000);
assert.equal(montageDelta.montageSplit.actual.byCompany.NE_EVENT, 12000);
assert.equal(montageDelta.laborTotal, 0);
assert.equal(montageDelta.shiftSplit.actual.total, 0);

// Демонтаж отдельным полем входит в факт монтажных, даже без маркера «Д».
const demountStored = buildLaborAndMontageBreakdown({
  assignments: [
    {
      ...mountWorker,
      id: "d1",
      onMount: true,
      onDemount: false,
      rateOverride: 0,
      montageAmount: 0,
      demontageAmount: 7000,
    },
  ],
  revenueByCompany: { NE_EVENT: 1200 },
  expensesByCompany: { NE_EVENT: 0 },
});
assert.equal(demountStored.montageActual, 7000);
assert.equal(demountStored.assignmentRows[0]?.demontageAmount, 7000);

const freelanceShift = buildLaborAndMontageBreakdown({
  assignments: [freelancer],
  revenueByCompany: { NE_EVENT: 1200 },
  expensesByCompany: { NE_EVENT: 5500 },
  shiftBudget: 4000,
  shiftBudgetByCompany: { NE_EVENT: 4000 },
});
assert.equal(freelanceShift.shiftSplit.actual.total, 4000);
assert.equal(freelanceShift.shiftSplit.actual.byCompany.NE_EVENT, 4000);
assert.equal(freelanceShift.laborTotal, 0);
assert.equal(freelanceShift.shiftSplit.overage.total, 0);
assert.equal(montageDelta.montageTotal, 12000);
const neMount = montageDelta.breakdown.find((b) => b.company === "NE_EVENT");
assert.ok(neMount);
assert.equal(neMount.revenue, 1200);
assert.equal(neMount.montageCost, 12000);
assert.equal(neMount.net, 1200 - 12000);

const zoomWithOverage = computeQuoteCalculation({
  durationDays: 1,
  discountPercent: 0,
  lines: [zoomLine],
  expenses: [],
  sharesCustom: false,
});
assert.equal(zoomWithOverage.breakdown.find((b) => b.company === "NE_EVENT")?.revenue, 1200);

const shmLine = {
  block: {
    id: "mic",
    type: "ITEM" as const,
    sortOrder: 0,
    name: "Микшер",
    qty: 1,
    unitPrice: 5000,
    dayMode: "FIXED1" as const,
    itemKind: "EQUIPMENT" as const,
  },
  catalogOwners: ["SHOW_MASTER" as const],
  unitCost: null,
  override: {
    mode: "SHARE" as const,
    ownersCustom: false,
    owners: ["SHOW_MASTER" as const],
    amounts: emptyAmounts(),
    costOverride: 2000,
  },
};

const dkLine = {
  block: {
    id: "zoom-dk",
    type: "ITEM" as const,
    sortOrder: 1,
    name: "Zoom",
    qty: 1,
    unitPrice: 3000,
    dayMode: "FIXED1" as const,
    itemKind: "SERVICE" as const,
  },
  catalogOwners: ["DIAKOM" as const],
  unitCost: null,
  override: {
    mode: "SHARE" as const,
    ownersCustom: false,
    owners: ["DIAKOM" as const],
    amounts: emptyAmounts(),
    costOverride: 1800,
  },
};

const twoOwners = computeQuoteCalculation({
  durationDays: 1,
  discountPercent: 0,
  lines: [shmLine, dkLine],
  expenses: [],
  sharesCustom: false,
});
assert.equal(twoOwners.payable, 8000);
assert.equal(twoOwners.cogsTotal, 3800);
assert.equal(twoOwners.marginTotal, 4200);
const shm = twoOwners.breakdown.find((b) => b.company === "SHOW_MASTER");
const dk = twoOwners.breakdown.find((b) => b.company === "DIAKOM");
assert.ok(shm);
assert.ok(dk);
assert.equal(shm.revenue, 3000);
assert.equal(shm.cogs, 2000);
assert.equal(dk.revenue, 1200);
assert.equal(dk.cogs, 1800);
assert.notEqual(shm.revenue, 5000);
assert.notEqual(dk.revenue, 3000);

assert.equal(rentabilityRatio(267000, 13350), 20);
assert.equal(formatRentability(20), "20.00");
assert.equal(rentabilityTone(20), "green");
assert.equal(rentabilityRatio(120, 100), 1.2);
assert.equal(rentabilityTone(1.2), "blue");
assert.equal(rentabilityTone(1), "blue");
assert.equal(rentabilityRatio(100, 101), 0.99);
assert.equal(rentabilityTone(0.99), "red");
assert.equal(rentabilityRatio(10, 0), Number.POSITIVE_INFINITY);
assert.equal(rentabilityTone(Number.POSITIVE_INFINITY), "green");
assert.equal(formatRentability(Number.POSITIVE_INFINITY), "∞");
assert.equal(rentabilityRatio(0, 0), null);
assert.equal(rentabilityTone(null), "muted");

const hdl = computeQuoteCalculation({
  cashless: true,
  cashlessPercent: 10,
  durationDays: 1,
  discountPercent: 0,
  lines: [
    {
      block: {
        id: "hdl",
        type: "ITEM" as const,
        sortOrder: 0,
        zoneId: "street",
        name: "RCF HDL10A",
        qty: 12,
        unitPrice: 3000,
        dayMode: "FIXED1",
        dayCoefOverride: 1.5,
        itemKind: "EQUIPMENT",
      },
      catalogOwners: ["SHOW_MASTER" as const],
      unitCost: null,
    },
  ],
  expenses: [],
  sharesCustom: false,
  zones: [
    {
      id: "street",
      pricing: { discountEquipment: 20 },
    },
  ],
});
assert.equal(Math.round(hdl.payable), 48000);

const receivedCash = computeQuoteCalculation({
  cashless: false,
  cashlessPercent: 10,
  durationDays: 1,
  discountPercent: 0,
  lines: [
    {
      block: {
        id: "pair",
        type: "ITEM" as const,
        sortOrder: 0,
        name: "Прибор",
        qty: 2,
        unitPrice: 3000,
        dayMode: "FIXED1",
        itemKind: "EQUIPMENT",
      },
      catalogOwners: ["SHOW_MASTER" as const],
      unitCost: null,
    },
  ],
  expenses: [],
  sharesCustom: false,
});
assert.equal(Math.round(receivedCash.payable), 6000);

const staffRows = [
  { basePay: 20000, bonus: 0, montageAmount: 4500 },
  { basePay: 14000, bonus: 0, montageAmount: 12000 },
  { basePay: 3500, bonus: 0, montageAmount: 12000 },
  { basePay: 14000, bonus: 500, montageAmount: 0 },
];
assert.equal(staffAssignmentTotal(staffRows[0]), 24500);
assert.equal(staffAssignmentTotal(staffRows[1]), 26000);
assert.equal(staffAssignmentTotal(staffRows[2]), 15500);
assert.equal(staffAssignmentTotal(staffRows[3]), 14500);
const samePerson = [
  { basePay: 14000, bonus: 0, montageAmount: 12000 },
  { basePay: 3500, bonus: 0, montageAmount: 0 },
];
assert.equal(
  samePerson.reduce((s, row) => s + staffAssignmentTotal(row), 0),
  29500,
);
assert.equal(
  staffRows.reduce((s, row) => s + staffAssignmentTotal(row), 0),
  24500 + 26000 + 15500 + 14500,
);

console.log("calc-margin.test.ts: ok");
