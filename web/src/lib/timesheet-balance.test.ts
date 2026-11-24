import assert from "node:assert/strict";
import {
  amountToHand,
  remainingToHand,
  carryInFor,
  carryOutAmount,
  carryOutOf,
  previousPeriodYm,
  type MonthCloseBalance,
} from "./timesheet-balance";

assert.equal(carryOutAmount(10_000, 8_000, 0), 2_000);
assert.equal(carryOutAmount(10_000, 12_000, 0), -2_000);
assert.equal(carryOutAmount(10_000, 9_000, 3_000), -2_000);
assert.equal(carryOutAmount(10_000, 7_000, 2_000), 1_000);

const underpaid: MonthCloseBalance = {
  periodYm: "2026-10",
  importedSalary: 10_000,
  paidAmount: 8_000,
  advanceAmount: 0,
  closedAt: "2026-11-01",
};
assert.equal(carryInFor("2026-11", [underpaid]), 2_000);
assert.equal(amountToHand(5_000, carryInFor("2026-11", [underpaid])), 7_000);

const advance: MonthCloseBalance = {
  periodYm: "2026-10",
  importedSalary: 10_000,
  paidAmount: 9_000,
  advanceAmount: 3_000,
  closedAt: "2026-11-01",
};
assert.equal(carryOutOf(advance), -2_000);
assert.equal(amountToHand(5_000, carryInFor("2026-11", [advance]), 1_000), 2_000);
assert.equal(remainingToHand(5_000, 2_000, 1_000, 500), 5_500);

const legacy: MonthCloseBalance = {
  periodYm: "2026-09",
  importedSalary: null,
  paidAmount: 4_000,
  advanceAmount: 1_000,
  closedAt: "2026-10-01",
};
assert.equal(carryOutOf(legacy), null);
assert.equal(carryInFor("2026-10", [legacy]), 0);

assert.equal(previousPeriodYm("2026-01"), "2025-12");
assert.equal(previousPeriodYm("2026-10"), "2026-09");

console.log("timesheet balance tests ok");
