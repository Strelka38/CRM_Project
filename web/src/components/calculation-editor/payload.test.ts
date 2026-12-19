import assert from "node:assert/strict";
import { emptyAmounts } from "@/lib/quote-calculation";
import {
  assignmentPayload,
  buildSaveBody,
  draftFromPayload,
  expensePayload,
  mergeDraftAfterSave,
  mergeExpenseDrafts,
  sharesForSave,
  staffPeopleFromUsers,
} from "./payload";
import type {
  AssignmentRow,
  CalculationPayload,
  ExpenseRow,
  LineRow,
  ShareRow,
} from "./types";

const expense: ExpenseRow = {
  name: "  ",
  amount: -5,
  mode: "SHARE",
  company: null,
  owners: ["DIAKOM"],
  amounts: emptyAmounts(),
  payeeKind: "NONE",
  userId: "u9",
  sortOrder: 7,
};

const lineRow: LineRow = {
  id: "b1",
  name: "Пульт",
  type: "ITEM",
  lineTotal: 3000,
  costTotal: 1800,
  margin: 1200,
  costOverride: 1500,
  catalogOwners: ["SHOW_MASTER"],
  owners: ["SHOW_MASTER"],
  ownersCustom: true,
  mode: "SHARE",
  amounts: emptyAmounts(),
  hasOverride: true,
};

const assignment: AssignmentRow = {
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
  rateOverride: 6000,
  bonus: -1,
  montageAmount: 300,
  employeeNote: "Ок За монтаж просит 2 000 ₽.",
  montageRequest: 2000,
  pay: 5000,
};

const shares: ShareRow[] = [{ company: "DIAKOM", percent: 100 }];

assert.deepEqual(expensePayload([expense, { ...expense, id: "e1", name: "Такси", payeeKind: "RENTAL", owners: [] }]), [
  {
    name: "Расход",
    amount: 0,
    mode: "SHARE",
    company: "DIAKOM",
    owners: ["DIAKOM"],
    amounts: emptyAmounts(),
    payeeKind: "NONE",
    userId: null,
    sortOrder: 0,
  },
  {
    id: "e1",
    name: "Такси",
    amount: 0,
    mode: "SHARE",
    company: null,
    owners: [],
    amounts: emptyAmounts(),
    payeeKind: "RENTAL",
    userId: "u9",
    sortOrder: 1,
  },
]);

assert.deepEqual(assignmentPayload([assignment]), [
  {
    id: "a1",
    bonus: 0,
    montageAmount: 300,
    demontageAmount: 0,
    rateOverride: 6000,
    payCoef: null,
    employeeNote: "Ок",
    employeeReport: "",
    montageRequest: 2000,
    rentalAmount: 0,
  },
]);

const current = {
  sharesCustom: false,
  shares,
  expenses: [expense],
  lines: [lineRow],
  assignments: [assignment],
};

// Частичное сохранение не трогает чужие блоки — премии не ломают доли
assert.deepEqual(Object.keys(buildSaveBody({ assignments: [assignment] }, current)), [
  "assignmentPay",
]);
assert.deepEqual(Object.keys(buildSaveBody({ lines: [lineRow] }, current)), ["lineOverrides"]);
assert.deepEqual(
  Object.keys(buildSaveBody({ lines: [lineRow], expenses: [expense] }, current)).sort(),
  ["expenses", "lineOverrides"],
);
assert.deepEqual(sharesForSave(true, shares), { sharesCustom: true, shares });
assert.deepEqual(sharesForSave(false, shares), { sharesCustom: false, shares: [] });
assert.deepEqual(Object.keys(buildSaveBody(sharesForSave(true, shares), current)).sort(), [
  "shares",
  "sharesCustom",
]);
assert.deepEqual(buildSaveBody({ sharesCustom: true }, current), {
  sharesCustom: true,
  shares,
});
assert.deepEqual(buildSaveBody({ sharesCustom: false, shares: [] }, current), {
  sharesCustom: false,
  shares: [],
});
assert.deepEqual(buildSaveBody({ lines: [lineRow] }, current).lineOverrides, [
  {
    blockId: "b1",
    mode: "SHARE",
    ownersCustom: true,
    owners: ["SHOW_MASTER"],
    amounts: emptyAmounts(),
    amountSub: 0,
    toSub: false,
    subAllocations: [],
  },
]);

assert.deepEqual(
  buildSaveBody(
    {
      lines: [
        {
          ...lineRow,
          toSub: true,
          amountSub: 1200,
          subAllocations: [
            { subcontractorId: "s1", amount: 700 },
            { subcontractorId: "", amount: 50 },
            { subcontractorId: "s2", amount: -3 },
          ],
        },
      ],
    },
    current,
  ).lineOverrides,
  [
    {
      blockId: "b1",
      mode: "SHARE",
      ownersCustom: true,
      owners: ["SHOW_MASTER"],
      amounts: emptyAmounts(),
      amountSub: 1200,
      toSub: true,
      subAllocations: [
        { subcontractorId: "s1", amount: 700 },
        { subcontractorId: "s2", amount: 0 },
      ],
    },
  ],
);

// Полное сохранение: авто-доли не отправляются
{
  const body = buildSaveBody(undefined, current);
  assert.deepEqual(Object.keys(body), [
    "sharesCustom",
    "expenses",
    "lineOverrides",
    "assignmentPay",
  ]);
  assert.equal(body.sharesCustom, false);
  const custom = buildSaveBody({}, { ...current, sharesCustom: true });
  assert.deepEqual(custom.shares, shares);
}

function payload(over: Partial<CalculationPayload> = {}): CalculationPayload {
  return {
    id: "q1",
    baseCalculationRevision: 0,
    proposalNumber: "12",
    eventName: "Форум",
    date: "2026-12-01",
    client: "ООО",
    lifecycle: "CONFIRMED",
    paid: false,
    owner: { id: "m1", name: "Менеджер" },
    sharesCustom: false,
    shares: [],
    expenses: [],
    companies: [],
    lineDetails: [],
    calculation: {
      subtotal: 0,
      discount: 0,
      payable: 0,
      expensesTotal: 0,
      netTotal: 0,
      sharesCustom: false,
      unassignedRevenue: 0,
      autoShares: [],
      breakdown: [],
    },
    ...over,
  };
}

// Доли: авто с сервера, без них — нули по всем фирмам
assert.deepEqual(draftFromPayload(payload()).shares, [
  { company: "SHOW_MASTER", percent: 0 },
  { company: "DIAKOM", percent: 0 },
  { company: "NE_EVENT", percent: 0 },
]);
{
  const auto = [{ company: "NE_EVENT" as const, percent: 100 }];
  const base = payload();
  assert.deepEqual(
    draftFromPayload({ ...base, calculation: { ...base.calculation, autoShares: auto } }).shares,
    auto,
  );
  assert.deepEqual(draftFromPayload({ ...base, sharesCustom: true, shares }).shares, shares);
}

{
  const draft = draftFromPayload(
    payload({
      expenses: [
        {
          name: "Старый",
          amount: 100,
          company: "DIAKOM",
          payeeKind: undefined as unknown as "NONE",
          userId: undefined as unknown as null,
          sortOrder: undefined as unknown as number,
        },
      ],
      lineDetails: [
        {
          ...lineRow,
          costTotal: "1800" as unknown as number,
          costOverride: "1500" as unknown as number,
          owners: ["NE_EVENT", "SHOW_MASTER"],
          amounts: undefined as unknown as LineRow["amounts"],
        },
      ],
      assignments: [
        {
          ...assignment,
          rateOverride: "abc" as unknown as number,
          bonus: -5,
          rentalComment: undefined,
        },
      ],
      estimateBlocks: undefined,
    }),
  );
  assert.deepEqual(draft.expenses[0].owners, ["DIAKOM"]);
  assert.equal(draft.expenses[0].mode, "SHARE");
  assert.equal(draft.expenses[0].payeeKind, "NONE");
  assert.equal(draft.expenses[0].userId, null);
  assert.equal(draft.expenses[0].sortOrder, 0);
  assert.equal(draft.lines[0].costTotal, 1800);
  assert.equal(draft.lines[0].costOverride, 1500);
  assert.equal(draft.lines[0].amountSub, 0);
  assert.equal(draft.lines[0].toSub, false);
  assert.deepEqual(draft.lines[0].subAllocations, []);
  assert.deepEqual(draft.lines[0].owners, ["SHOW_MASTER", "NE_EVENT"]);
  assert.deepEqual(draft.lines[0].amounts, emptyAmounts());
  assert.equal(draft.assignments[0].rateOverride, null);
  assert.equal(draft.assignments[0].bonus, 0);
  assert.equal(draft.assignments[0].employeeNote, "Ок");
  assert.equal(draft.assignments[0].rentalComment, "");
  assert.equal(draft.assignments[0].isFreelancer, false);
  assert.deepEqual(draft.estimateBlocks, []);
}

{
  const incoming = draftFromPayload(
    payload({
      sharesCustom: true,
      shares,
      expenses: [{ ...expense, name: "Сервер", amount: 10 }],
      lineDetails: [{ ...lineRow, name: "Серверная строка" }],
      assignments: [{ ...assignment, bonus: 50 }],
    }),
  );
  const local = {
    sharesCustom: false,
    shares: [{ company: "SHOW_MASTER" as const, percent: 40 }],
    expenses: [{ ...expense, name: "Черновик расхода", amount: 77 }],
    lines: [{ ...lineRow, toSub: true, subAllocations: [{ subcontractorId: "s1", amount: 3456 }] }],
    assignments: [{ ...assignment, bonus: 12 }],
  };
  const afterStaff = mergeDraftAfterSave(local, incoming, { assignments: local.assignments });
  assert.equal(afterStaff.assignments[0].bonus, 50);
  assert.equal(afterStaff.expenses[0].name, "Черновик расхода");
  assert.equal(afterStaff.lines[0].subAllocations?.[0].amount, 3456);
  assert.equal(afterStaff.shares[0].percent, 40);
  const incomplete = mergeDraftAfterSave(
    {
      ...local,
      lines: [
        {
          ...lineRow,
          toSub: true,
          subAllocations: [
            { subcontractorId: "s1", amount: 100 },
            { subcontractorId: "", amount: 50 },
          ],
        },
      ],
    },
    {
      ...incoming,
      lines: [
        {
          ...incoming.lines[0],
          toSub: true,
          subAllocations: [{ subcontractorId: "s1", amount: 100 }],
        },
      ],
    },
    { lines: local.lines },
  );
  assert.equal(incomplete.lines[0].name, "Серверная строка");
  assert.equal(incomplete.lines[0].subAllocations?.length, 2);
  assert.equal(incomplete.lines[0].subAllocations?.[0].subcontractorId, "s1");
  assert.equal(incomplete.lines[0].subAllocations?.[1].subcontractorId, "");
  const afterExpenses = mergeDraftAfterSave(local, incoming, {
    lines: local.lines,
    expenses: local.expenses,
  });
  assert.equal(afterExpenses.lines[0].name, "Серверная строка");
  assert.equal(afterExpenses.expenses[0].name, "Сервер");
  assert.equal(afterExpenses.assignments[0].bonus, 12);
  const keptLocal = mergeDraftAfterSave(local, incoming, {});
  assert.equal(keptLocal.expenses[0].name, "Черновик расхода");
  assert.equal(keptLocal.lines[0].subAllocations?.[0].amount, 3456);
  assert.equal(keptLocal.assignments[0].bonus, 12);
}

assert.equal(
  mergeExpenseDrafts(
    [{ ...expense, clientKey: "exp-new" }],
    [{ ...expense, id: "e-server", name: "Расход" }],
  )[0].clientKey,
  "exp-new",
);

assert.deepEqual(
  staffPeopleFromUsers([
    null,
    { id: "u3", name: "Отключён", active: false },
    { id: "u2", email: "b@x", lastName: "Борисов", firstName: "Пётр" },
    { id: "u1", email: "a@x", name: "admin" },
    { id: "u4", lastName: " ", firstName: "" },
    { email: "noid@x", name: "Без id" },
  ]),
  [
    { id: "u2", email: "b@x", name: "Борисов Пётр" },
    { id: "u4", email: "", name: "Сотрудник" },
    { id: "u1", email: "a@x", name: "admin" },
  ],
);
