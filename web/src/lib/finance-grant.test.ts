import assert from "node:assert/strict";
import {
  ownersInScope,
  payeeVisible,
  payoutViewRestricted,
  scopedStaffAccrued,
  scopeLiveRow,
} from "./finance-grant";

assert.equal(ownersInScope(["DIAKOM"], []), true);
assert.equal(ownersInScope(["DIAKOM"], ["SHOW_MASTER"]), false);
assert.equal(ownersInScope(["SHOW_MASTER", "DIAKOM"], ["DIAKOM"]), true);
assert.equal(ownersInScope([], ["NE_EVENT"]), false);

assert.equal(payoutViewRestricted({ owners: [], staff: true, managers: true }), false);
assert.equal(
  payoutViewRestricted({ owners: ["SHOW_MASTER"], staff: true, managers: true }),
  true,
);
assert.equal(payoutViewRestricted({ owners: [], staff: false, managers: true }), true);

assert.equal(
  scopedStaffAccrued({ liveAccrued: 15000, agency: 4000, view: { owners: [], staff: true, managers: true } }),
  15000,
);
assert.equal(
  scopedStaffAccrued({ liveAccrued: 15000, agency: 4000, view: { owners: [], staff: false, managers: true } }),
  4000,
);
assert.equal(
  scopedStaffAccrued({ liveAccrued: 15000, agency: 4000, view: { owners: [], staff: true, managers: false } }),
  11000,
);

const staffRow = {
  kind: "STAFF_MONTH",
  userId: "u1",
  sourceKey: "staff:u1:2026-10",
  amount: 15000,
  owners: ["SHOW_MASTER" as const],
  breakdown: {
    monthlySalary: 0,
    assignmentPay: 11000,
    montage: 0,
    rental: 0,
    agency: 4000,
  },
};
assert.equal(
  scopeLiveRow(staffRow, { owners: ["DIAKOM"], staff: true, managers: true }),
  null,
);
assert.equal(
  scopeLiveRow(staffRow, { owners: ["SHOW_MASTER"], staff: false, managers: true })?.amount,
  4000,
);

assert.equal(
  payeeVisible({ owners: ["DIAKOM"], role: "EMPLOYEE" }, { owners: ["SHOW_MASTER"], staff: true, managers: true }),
  false,
);
assert.equal(
  payeeVisible({ owners: ["SHOW_MASTER"], role: "EMPLOYEE" }, { owners: ["SHOW_MASTER"], staff: false, managers: true }),
  false,
);
assert.equal(
  payeeVisible({ owners: ["SHOW_MASTER"], role: "MANAGER" }, { owners: ["SHOW_MASTER"], staff: false, managers: true }),
  true,
);

console.log("finance-grant.test.ts ok");
