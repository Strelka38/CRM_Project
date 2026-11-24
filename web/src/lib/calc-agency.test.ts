import assert from "node:assert/strict";
import { applyManagerAgency, type CompanyProfitRow } from "./calc-agency";
import type { CatalogOwnerValue } from "./catalog-owner";

function row(
  company: CatalogOwnerValue,
  revenue: number,
  expenses: number,
  laborCost = 0,
  montageCost = 0,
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
    laborCost,
    montageCost,
    net: revenue - expenses - laborCost - montageCost,
  };
}

function byCompany(
  result: ReturnType<typeof applyManagerAgency>,
): Record<CatalogOwnerValue, (typeof result.breakdown)[number]> {
  return Object.fromEntries(result.breakdown.map((r) => [r.company, r])) as Record<
    CatalogOwnerValue,
    (typeof result.breakdown)[number]
  >;
}

const neManager = applyManagerAgency(
  [
    row("NE_EVENT", 100000, 40000),
    row("SHOW_MASTER", 50000, 20000),
    row("DIAKOM", 0, 0),
  ],
  ["NE_EVENT"],
  10,
);
const ne = byCompany(neManager);
assert.equal(ne.NE_EVENT.agency, 6000);
assert.equal(ne.NE_EVENT.agencyCost, 6000);
assert.equal(ne.NE_EVENT.net, 54000);
assert.equal(ne.SHOW_MASTER.agency, 5000);
assert.equal(ne.SHOW_MASTER.agencyCost, 0);
assert.equal(ne.SHOW_MASTER.net, 30000);
assert.equal(ne.DIAKOM.agency, 0);
assert.equal(ne.DIAKOM.net, 0);
assert.equal(neManager.agency.total, 11000);
assert.equal(neManager.agency.deductedTotal, 6000);
assert.equal(neManager.agency.incomeOnlyTotal, 5000);
assert.equal(neManager.agency.byCompany.find((c) => c.company === "SHOW_MASTER")?.agency, 5000);

const withLabor = byCompany(
  applyManagerAgency(
    [
      row("NE_EVENT", 100000, 20000, 10000, 10000),
      row("SHOW_MASTER", 50000, 10000, 5000, 5000),
      row("DIAKOM", 0, 5000),
    ],
    ["NE_EVENT"],
    10,
  ),
);
assert.equal(withLabor.NE_EVENT.agency, 6000);
assert.equal(withLabor.NE_EVENT.net, 54000);
assert.equal(withLabor.SHOW_MASTER.agency, 5000);
assert.equal(withLabor.SHOW_MASTER.net, 30000);
assert.equal(withLabor.DIAKOM.agency, 0);

const twoFirms = byCompany(
  applyManagerAgency(
    [
      row("NE_EVENT", 100000, 40000),
      row("DIAKOM", 80000, 30000),
      row("SHOW_MASTER", 50000, 20000),
    ],
    ["NE_EVENT", "DIAKOM"],
    10,
  ),
);
assert.equal(twoFirms.NE_EVENT.agency, 6000);
assert.equal(twoFirms.NE_EVENT.agencyCost, 6000);
assert.equal(twoFirms.DIAKOM.agency, 5000);
assert.equal(twoFirms.DIAKOM.agencyCost, 5000);
assert.equal(twoFirms.DIAKOM.net, 45000);
assert.equal(twoFirms.SHOW_MASTER.agency, 5000);
assert.equal(twoFirms.SHOW_MASTER.agencyCost, 0);

const noFirms = byCompany(
  applyManagerAgency(
    [
      row("NE_EVENT", 100000, 40000),
      row("SHOW_MASTER", 50000, 20000),
      row("DIAKOM", 0, 0),
    ],
    [],
    10,
  ),
);
assert.equal(noFirms.NE_EVENT.agency, 10000);
assert.equal(noFirms.NE_EVENT.agencyCost, 0);
assert.equal(noFirms.NE_EVENT.net, 60000);
assert.equal(noFirms.SHOW_MASTER.agency, 5000);

const negative = byCompany(
  applyManagerAgency(
    [
      row("NE_EVENT", 10000, 40000),
      row("SHOW_MASTER", -1000, 0),
      row("DIAKOM", 0, 0),
    ],
    ["NE_EVENT"],
    10,
  ),
);
assert.equal(negative.NE_EVENT.agency, 0);
assert.equal(negative.NE_EVENT.net, -30000);
assert.equal(negative.SHOW_MASTER.agency, 0);

for (const percent of [0, null, undefined] as const) {
  const zero = byCompany(
    applyManagerAgency(
      [
        row("NE_EVENT", 100000, 40000),
        row("SHOW_MASTER", 50000, 20000),
        row("DIAKOM", 10000, 0),
      ],
      ["NE_EVENT"],
      percent,
    ),
  );
  assert.equal(zero.NE_EVENT.agency, 0);
  assert.equal(zero.SHOW_MASTER.agency, 0);
  assert.equal(zero.DIAKOM.agency, 0);
  assert.equal(zero.NE_EVENT.net, 60000);
}

console.log("calc-agency tests ok");
