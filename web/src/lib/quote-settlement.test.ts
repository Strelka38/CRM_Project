import assert from "node:assert/strict";
import { applyManagerAgency, type CompanyProfitRow } from "./calc-agency";
import type { CatalogOwnerValue } from "./catalog-owner";
import { computeQuoteSettlement } from "./quote-settlement";

function row(
  company: CatalogOwnerValue,
  revenue: number,
  expenses: number,
): CompanyProfitRow {
  const meta = {
    NE_EVENT: { label: "НеИвент", short: "NE" },
    DIAKOM: { label: "Диаком", short: "ДК" },
    SHOW_MASTER: { label: "Шоу-Мастер", short: "ШМ" },
  }[company];
  return {
    company,
    label: meta.label,
    short: meta.short,
    revenue,
    expenses,
    laborCost: 0,
    montageCost: 0,
    net: revenue - expenses,
  };
}

const settlement = computeQuoteSettlement({
  cashless: true,
  cashlessPercent: 10,
  durationDays: 1,
  discountPercent: 0,
  sharesCustom: false,
  owner: { owners: ["NE_EVENT"], agencyPercent: 10 },
  zones: [{ id: "z", active: true }],
  blocks: [
    {
      id: "ne",
      type: "ITEM",
      zoneId: "z",
      name: "Услуга NE",
      qty: 1,
      unitPrice: 100000,
      dayMode: "FIXED1",
      catalogItem: { itemKind: "SERVICE", owners: ["NE_EVENT"], costPrice: 0 },
    },
    {
      id: "shm",
      type: "ITEM",
      zoneId: "z",
      name: "Оборудование ШМ",
      qty: 1,
      unitPrice: 80000,
      dayMode: "FIXED1",
      catalogItem: {
        itemKind: "EQUIPMENT",
        owners: ["SHOW_MASTER"],
        costPrice: 30000,
      },
    },
    {
      id: "dk-off",
      type: "ITEM",
      zoneId: "off",
      name: "Выключенная зона ДК",
      qty: 1,
      unitPrice: 20000,
      dayMode: "FIXED1",
      catalogItem: { itemKind: "SERVICE", owners: ["DIAKOM"], costPrice: 0 },
    },
  ],
  calcLineOverrides: [],
  calcLineSubAllocations: [],
  extraExpenses: [
    {
      name: "Расход NE",
      amount: 40000,
      mode: "SHARE",
      owners: ["NE_EVENT"],
    },
    {
      name: "Расход ШМ",
      amount: 20000,
      mode: "SHARE",
      owners: ["SHOW_MASTER"],
    },
  ],
  calcShares: [],
  assignments: [],
});

const expected = applyManagerAgency(
  [
    row("NE_EVENT", 100000, 40000),
    row("SHOW_MASTER", 80000, 20000),
    row("DIAKOM", 0, 0),
  ],
  ["NE_EVENT"],
  10,
);

assert.equal(settlement.agency.total, expected.agency.total);
assert.equal(settlement.agency.deductedTotal, expected.agency.deductedTotal);
assert.equal(settlement.agency.incomeOnlyTotal, expected.agency.incomeOnlyTotal);

const by = Object.fromEntries(
  settlement.agency.byCompany.map((c) => [c.company, c]),
);
assert.equal(by.NE_EVENT.agency, 6000);
assert.equal(by.NE_EVENT.deductedFromFirm, true);
assert.equal(by.SHOW_MASTER.agency, 8000);
assert.equal(by.SHOW_MASTER.deductedFromFirm, false);
assert.equal(by.DIAKOM.agency, 0);

const neNet = expected.breakdown.find((b) => b.company === "NE_EVENT");
const shmNet = expected.breakdown.find((b) => b.company === "SHOW_MASTER");
assert.equal(neNet?.net, 54000);
assert.equal(shmNet?.net, 60000);
assert.equal(settlement.cogsTotal, 0);
assert.equal(settlement.marginTotal, 180000);
assert.equal(settlement.agencyDeductedTotal, 6000);

console.log("quote-settlement tests ok");
