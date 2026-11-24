import assert from "node:assert/strict";
import { expenseCompanyParts } from "./payouts";

const amount = expenseCompanyParts({
  id: "exp1",
  amount: 0,
  mode: "AMOUNT",
  owners: [],
  company: null,
  amountShowMaster: 10000,
  amountDiakom: 0,
  amountNeEvent: 5000,
});
assert.deepEqual(
  amount.map((p) => [p.company, p.amount, p.sourceKey]),
  [
    ["SHOW_MASTER", 10000, "expense:exp1:SHOW_MASTER"],
    ["NE_EVENT", 5000, "expense:exp1:NE_EVENT"],
  ],
);

const equal = expenseCompanyParts({
  id: "exp2",
  amount: 100,
  mode: "SHARE",
  owners: ["SHOW_MASTER", "DIAKOM"],
  company: null,
  amountShowMaster: 0,
  amountDiakom: 0,
  amountNeEvent: 0,
});
assert.equal(equal.length, 2);
assert.equal(equal[0].amount + equal[1].amount, 100);

const pool = expenseCompanyParts({
  id: "exp3",
  amount: 2500,
  mode: "SHARE",
  owners: [],
  company: null,
  amountShowMaster: 0,
  amountDiakom: 0,
  amountNeEvent: 0,
});
assert.equal(pool[0].sourceKey, "expense:exp3:pool");
assert.equal(pool[0].amount, 2500);

console.log("expense-payout.test.ts: ok");
