import assert from "node:assert/strict";
import { emptyAmounts } from "@/lib/quote-calculation";
import {
  expenseAmountSum,
  expenseToAmountMode,
  expenseWithOwners,
  initialCustomShares,
  newExpenseRow,
  seedAmounts,
  withAssignmentBonus,
  withAssignmentMontage,
  withAssignmentNote,
  withAssignmentRate,
  withLineAmount,
  withLineCost,
  withLineMode,
  withLineOwners,
  withLineReset,
  withShare,
} from "./rows";
import type { AssignmentRow, LineRow } from "./types";

function line(over: Partial<LineRow> = {}): LineRow {
  return {
    id: "l1",
    name: "Пульт",
    type: "ITEM",
    lineTotal: 3000,
    costTotal: 1800,
    margin: 1200,
    costOverride: null,
    catalogOwners: ["DIAKOM", "SHOW_MASTER"],
    owners: [],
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
    specialtyName: "Свет",
    payMode: "SHIFT",
    hours: null,
    owners: [],
    basePay: 5000,
    defaultBase: 5000,
    rateOverride: null,
    bonus: 1000,
    montageAmount: 0,
    pay: 6000,
    ...over,
  };
}

// Целые суммы поровну, остаток рубля — последней фирме в порядке справочника
assert.deepEqual(seedAmounts(["NE_EVENT", "SHOW_MASTER", "DIAKOM"], 1000), {
  SHOW_MASTER: 333,
  DIAKOM: 333,
  NE_EVENT: 334,
});
assert.deepEqual(seedAmounts(["DIAKOM", "NE_EVENT"], 100.6), {
  SHOW_MASTER: 0,
  DIAKOM: 50,
  NE_EVENT: 51,
});
assert.deepEqual(seedAmounts([], 1000), emptyAmounts());
assert.deepEqual(seedAmounts(["DIAKOM"], 0), emptyAmounts());

// Свой закуп: маржа = клиент − закуп, не ниже нуля; null — снова каталог
{
  const rows = [line(), line({ id: "l2" })];
  const own = withLineCost(rows, "l1", 2000);
  assert.equal(own[0].costOverride, 2000);
  assert.equal(own[0].margin, 1000);
  assert.equal(own[1], rows[1]);
  assert.equal(withLineCost(rows, "l1", 5000)[0].margin, 0);
  const negative = withLineCost(rows, "l1", -5)[0];
  assert.equal(negative.costOverride, 0);
  assert.equal(negative.margin, 3000);
  const reset = withLineCost(own, "l1", null)[0];
  assert.equal(reset.costOverride, null);
  assert.equal(reset.margin, 1200);
}

// «Суммы» без своих фирм — раскладка по фирмам каталога
{
  const [amount] = withLineMode([line()], "l1", "AMOUNT");
  assert.equal(amount.mode, "AMOUNT");
  assert.equal(amount.ownersCustom, false);
  assert.deepEqual(amount.amounts, { SHOW_MASTER: 1500, DIAKOM: 1500, NE_EVENT: 0 });
  const [own] = withLineMode([line({ owners: ["NE_EVENT"] })], "l1", "AMOUNT");
  assert.equal(own.ownersCustom, true);
  assert.deepEqual(own.amounts, { SHOW_MASTER: 0, DIAKOM: 0, NE_EVENT: 3000 });
  const [share] = withLineMode([amount], "l1", "SHARE");
  assert.equal(share.mode, "SHARE");
  assert.deepEqual(share.amounts, amount.amounts);
}

{
  const [shareMode] = withLineOwners([line()], "l1", ["NE_EVENT", "DIAKOM"]);
  assert.deepEqual(shareMode.owners, ["DIAKOM", "NE_EVENT"]);
  assert.equal(shareMode.ownersCustom, true);
  assert.deepEqual(shareMode.amounts, emptyAmounts());
  const [amountMode] = withLineOwners([line({ mode: "AMOUNT" })], "l1", ["DIAKOM"]);
  assert.deepEqual(amountMode.amounts, { SHOW_MASTER: 0, DIAKOM: 3000, NE_EVENT: 0 });
}

{
  const [row] = withLineAmount([line()], "l1", "DIAKOM", -10);
  assert.equal(row.mode, "AMOUNT");
  assert.equal(row.amounts.DIAKOM, 0);
  assert.equal(withLineAmount([line()], "l1", "NE_EVENT", 700)[0].amounts.NE_EVENT, 700);
}

{
  const [row] = withLineReset(
    [line({ mode: "AMOUNT", owners: ["NE_EVENT"], ownersCustom: true, costOverride: 10 })],
    "l1",
  );
  assert.equal(row.mode, "SHARE");
  assert.equal(row.ownersCustom, false);
  assert.deepEqual(row.owners, ["DIAKOM", "SHOW_MASTER"]);
  assert.equal(row.costOverride, null);
  assert.deepEqual(row.amounts, { SHOW_MASTER: 1500, DIAKOM: 1500, NE_EVENT: 0 });
}

// База на мероприятие: pay = база + премия; пусто — ставка специальности
{
  const [own] = withAssignmentRate([person()], "a1", 7000);
  assert.equal(own.basePay, 7000);
  assert.equal(own.rateOverride, 7000);
  assert.equal(own.pay, 8000);
  const [back] = withAssignmentRate([own], "a1", null);
  assert.equal(back.basePay, 5000);
  assert.equal(back.pay, 6000);
  assert.equal(withAssignmentRate([person()], "a1", -1)[0].basePay, 0);
}

{
  const [row] = withAssignmentBonus([person()], "a1", 2500);
  assert.equal(row.bonus, 2500);
  assert.equal(row.pay, 7500);
  assert.equal(withAssignmentBonus([person()], "a1", -3)[0].pay, 5000);
  assert.equal(withAssignmentMontage([person()], "a1", -3)[0].montageAmount, 0);
  assert.equal(withAssignmentNote([person()], "a1", "Ок")[0].employeeNote, "Ок");
}

assert.deepEqual(withShare([{ company: "DIAKOM", percent: 10 }], "DIAKOM", 40), [
  { company: "DIAKOM", percent: 40 },
]);
assert.deepEqual(withShare([], "NE_EVENT", 5), [{ company: "NE_EVENT", percent: 5 }]);

assert.deepEqual(initialCustomShares([]), [
  { company: "SHOW_MASTER", percent: 33.33 },
  { company: "DIAKOM", percent: 33.33 },
  { company: "NE_EVENT", percent: 33.33 },
]);
assert.deepEqual(initialCustomShares([{ company: "DIAKOM", percent: 100 }]), [
  { company: "DIAKOM", percent: 100 },
]);

// Расход в «Суммы»: без тегов — на все три фирмы, без суммы — из текущих сумм
{
  const row = newExpenseRow(2);
  assert.equal(row.sortOrder, 2);
  assert.equal(row.payeeKind, "NONE");
  const toAmount = expenseToAmountMode({ ...row, amount: 900 }, 0);
  assert.equal(toAmount.mode, "AMOUNT");
  assert.deepEqual(toAmount.amounts, { SHOW_MASTER: 300, DIAKOM: 300, NE_EVENT: 300 });
  const fromSum = expenseToAmountMode({ ...row, owners: ["DIAKOM"] }, 450);
  assert.deepEqual(fromSum.amounts, { SHOW_MASTER: 0, DIAKOM: 450, NE_EVENT: 0 });
  assert.equal(expenseAmountSum(toAmount), 900);

  const single = expenseWithOwners(row, ["NE_EVENT"]);
  assert.equal(single.company, "NE_EVENT");
  const many = expenseWithOwners(row, ["NE_EVENT", "SHOW_MASTER"]);
  assert.deepEqual(many.owners, ["SHOW_MASTER", "NE_EVENT"]);
  assert.equal(many.company, null);
}
