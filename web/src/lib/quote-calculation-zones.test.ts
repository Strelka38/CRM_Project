import assert from "node:assert/strict";
import {
  buildFreelancerExpenseInputs,
  buildLaborAndMontageBreakdown,
} from "./calc-labor";
import { buildCalcLines } from "./calc-lines";
import type { AssignmentLike } from "./quote-assignments";
import { blocksInActiveZones } from "./quote-calc";
import {
  montageQuoteBudget,
  personnelBudgetByOwner,
} from "./quote-assignment-slots";
import { computeQuoteCalculation } from "./quote-calculation";

// Выключенная зона не входит в итоги калькуляции: ни клиент, ни закуп,
// ни бюджет монтажа/смен, ни слоты только этой зоны, ни фриланс с них.
const zones = [
  { id: "hall", name: "Зал", active: true },
  { id: "street", name: "Улица", active: false },
];

function line(partial: {
  id: string;
  zoneId: string;
  name: string;
  unitPrice: number;
  itemKind: string;
  owners: Array<"SHOW_MASTER" | "DIAKOM" | "NE_EVENT">;
  costPrice?: number | null;
  formsMontageTotal?: boolean;
  montageCost?: number | null;
}) {
  return {
    id: partial.id,
    type: "ITEM" as const,
    sortOrder: 0,
    zoneId: partial.zoneId,
    name: partial.name,
    qty: 1,
    unitPrice: partial.unitPrice,
    dayMode: "FIXED1",
    itemKind: partial.itemKind,
    catalogItem: {
      name: partial.name,
      itemKind: partial.itemKind,
      owners: partial.owners,
      costPrice: partial.costPrice ?? null,
      montageCost: partial.montageCost ?? null,
      formsMontageTotal: partial.formsMontageTotal ?? false,
    },
    kit: null,
  };
}

const blocks = [
  line({
    id: "mixer",
    zoneId: "hall",
    name: "Микшер",
    unitPrice: 5000,
    itemKind: "EQUIPMENT",
    owners: ["SHOW_MASTER"],
    costPrice: 2000,
  }),
  line({
    id: "par",
    zoneId: "street",
    name: "Пар",
    unitPrice: 9000,
    itemKind: "EQUIPMENT",
    owners: ["DIAKOM"],
    costPrice: 4000,
    montageCost: 800,
  }),
  line({
    id: "sound",
    zoneId: "hall",
    name: "Звукооператор",
    unitPrice: 6000,
    itemKind: "PERSONNEL",
    owners: ["NE_EVENT"],
  }),
  line({
    id: "light",
    zoneId: "street",
    name: "Светооператор",
    unitPrice: 7000,
    itemKind: "PERSONNEL",
    owners: ["DIAKOM"],
  }),
  line({
    id: "mount-on",
    zoneId: "hall",
    name: "Монтаж",
    unitPrice: 1500,
    itemKind: "SERVICE",
    owners: ["SHOW_MASTER"],
    formsMontageTotal: true,
  }),
  line({
    id: "mount-off",
    zoneId: "street",
    name: "Монтаж улицы",
    unitPrice: 4000,
    itemKind: "SERVICE",
    owners: ["DIAKOM"],
    formsMontageTotal: true,
  }),
  line({
    id: "zoom-off",
    zoneId: "street",
    name: "Zoom",
    unitPrice: 3000,
    itemKind: "EQUIPMENT",
    owners: ["DIAKOM"],
  }),
];

function staff(partial: {
  id: string;
  zoneId: string | null;
  kind?: "EVENT" | "MOUNT";
  pay: number;
  montageAmount?: number;
  freelancer?: boolean;
  owners: Array<"SHOW_MASTER" | "DIAKOM" | "NE_EVENT">;
}): AssignmentLike {
  const freelancer = Boolean(partial.freelancer);
  return {
    id: partial.id,
    zoneId: partial.zoneId,
    userId: freelancer ? null : partial.id,
    specialtyId: "sp",
    kind: partial.kind ?? "EVENT",
    payMode: "SHIFT",
    hours: null,
    rateOverride: partial.pay,
    bonus: 0,
    montageAmount: partial.montageAmount ?? 0,
    isFreelancer: freelancer,
    freelancerName: freelancer ? "Фриланс" : "",
    owners: partial.owners,
    specialty: { id: "sp", name: partial.kind === "MOUNT" ? "Монтажник" : "Звук" },
    user: freelancer
      ? undefined
      : {
          id: partial.id,
          name: partial.id,
          owners: partial.owners,
          specialties: [{ specialtyId: "sp", hourlyRate: 0, shiftRate: partial.pay }],
        },
  };
}

const assignments: AssignmentLike[] = [
  staff({ id: "hall-show", zoneId: "hall", pay: 3000, owners: ["SHOW_MASTER"] }),
  staff({
    id: "street-show",
    zoneId: "street",
    pay: 8000,
    montageAmount: 2500,
    owners: ["DIAKOM"],
  }),
  staff({ id: "event-wide", zoneId: null, pay: 1000, owners: ["NE_EVENT"] }),
  staff({
    id: "hall-mount",
    zoneId: "hall",
    kind: "MOUNT",
    pay: 2000,
    owners: ["SHOW_MASTER"],
  }),
  staff({
    id: "street-mount",
    zoneId: "street",
    kind: "MOUNT",
    pay: 5000,
    owners: ["DIAKOM"],
  }),
  staff({
    id: "hall-free",
    zoneId: "hall",
    pay: 400,
    freelancer: true,
    owners: ["NE_EVENT"],
  }),
  staff({
    id: "street-free",
    zoneId: "street",
    pay: 900,
    freelancer: true,
    owners: ["DIAKOM"],
  }),
];

const activeBlocks = blocksInActiveZones(zones, blocks);
const activeAssignments = blocksInActiveZones(zones, assignments);
assert.deepEqual(
  activeBlocks.map((b) => b.id),
  ["mixer", "sound", "mount-on"],
);
assert.deepEqual(
  activeAssignments.map((a) => a.id),
  ["hall-show", "event-wide", "hall-mount", "hall-free"],
);

const lines = buildCalcLines(activeBlocks, []);
const freelancerExpenses = buildFreelancerExpenseInputs(activeAssignments);
const calc = computeQuoteCalculation({
  cashless: false,
  cashlessPercent: 10,
  durationDays: 1,
  discountPercent: 0,
  lines,
  expenses: freelancerExpenses,
  sharesCustom: false,
  zones,
});

assert.equal(calc.payable, 12500);
assert.equal(calc.cogsTotal, 2000);
assert.equal(calc.marginTotal, 10500);
assert.equal(calc.expensesTotal, 400);
const shm = calc.breakdown.find((b) => b.company === "SHOW_MASTER");
const ne = calc.breakdown.find((b) => b.company === "NE_EVENT");
const dk = calc.breakdown.find((b) => b.company === "DIAKOM");
assert.equal(shm?.revenue, 4500);
assert.equal(shm?.cogs, 2000);
assert.notEqual(shm?.revenue, 6500);
assert.equal(ne?.revenue, 6000);
assert.equal(dk, undefined);

const budgetBlocks = activeBlocks.map((b) => ({
  type: b.type,
  name: b.name,
  qty: b.qty,
  unitPrice: b.unitPrice,
  dayMode: b.dayMode,
  itemKind: b.itemKind,
  catalogName: b.catalogItem?.name ?? null,
  zoneId: b.zoneId,
  owners: b.catalogItem?.owners ?? [],
  montageCost: b.catalogItem?.montageCost ?? null,
  formsMontageTotal: b.catalogItem?.formsMontageTotal ?? false,
}));
const montage = montageQuoteBudget(budgetBlocks, 1);
const shift = personnelBudgetByOwner(budgetBlocks, 1, "EVENT");
assert.equal(montage.total, 1500);
assert.equal(shift.total, 6000);
assert.equal(montage.byCompany.DIAKOM, 0);
assert.equal(shift.byCompany.DIAKOM, 0);

const revenueByCompany = Object.fromEntries(
  calc.breakdown.map((b) => [b.company, b.revenue]),
);
const labor = buildLaborAndMontageBreakdown({
  assignments: activeAssignments,
  revenueByCompany,
  expensesByCompany: {},
  montageBudget: montage.total,
  montageBudgetByCompany: montage.byCompany,
  montageBudgetUntagged: montage.untagged,
  shiftBudget: shift.total,
  shiftBudgetByCompany: shift.byCompany,
  shiftBudgetUntagged: shift.untagged,
});
assert.equal(labor.laborTotal, 4000);
assert.equal(labor.montageTotal, 2000);
assert.equal(labor.montageActual, 2000);
assert.deepEqual(
  labor.assignmentRows.map((row) => row.id),
  ["hall-show", "event-wide", "hall-mount", "hall-free"],
);

console.log("quote-calculation-zones.test.ts: ok");
