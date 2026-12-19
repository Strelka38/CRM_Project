import assert from "node:assert/strict";
import {
  allocateAmountByOwners,
  allocateExpenseInputs,
  buildSummaryPeople,
  buildSummarySheet,
  emptyCompanyAmounts,
  eventTitle,
  parseSummaryDate,
  personExportKey,
  summaryEventFromCalcRow,
  type SummaryEvent,
} from "./calc-summary";
import { buildCalcSummaryWorkbook } from "./calc-summary-excel";

assert.equal(eventTitle("138", "Елочка"), "№138 Елочка");
assert.equal(personExportKey({
  userId: "u1",
  userName: "Иванов",
  isFreelancer: false,
  owners: ["NE_EVENT"],
  pay: 1000,
  montageAmount: 0,
}), "st:u1");
assert.equal(personExportKey({
  userId: "",
  userName: "Петров",
  isFreelancer: true,
  owners: ["NE_EVENT"],
  pay: 500,
  montageAmount: 0,
}), "fl:петров");
assert.equal(personExportKey({
  userId: "",
  userName: "",
  isFreelancer: false,
  vacant: true,
  owners: [],
  pay: 0,
  montageAmount: 0,
}), null);

const split = allocateAmountByOwners(1000, ["NE_EVENT"], {});
assert.equal(split.NE_EVENT, 1000);
assert.equal(split.SHOW_MASTER, 0);

const half = allocateAmountByOwners(1000, ["NE_EVENT", "SHOW_MASTER"], {});
assert.equal(half.NE_EVENT, 500);
assert.equal(half.SHOW_MASTER, 500);

const byRev = allocateAmountByOwners(1000, [], {
  NE_EVENT: 300,
  SHOW_MASTER: 700,
  DIAKOM: 0,
});
assert.equal(byRev.NE_EVENT, 300);
assert.equal(byRev.SHOW_MASTER, 700);

const extras = allocateExpenseInputs(
  [
    { name: "Такси", amount: 400, owners: ["NE_EVENT"], mode: "SHARE" },
    {
      name: "Фикс",
      amount: 0,
      mode: "AMOUNT",
      amounts: { SHOW_MASTER: 100, DIAKOM: 50, NE_EVENT: 0 },
    },
  ],
  emptyCompanyAmounts(),
);
assert.equal(extras.NE_EVENT, 400);
assert.equal(extras.SHOW_MASTER, 100);
assert.equal(extras.DIAKOM, 50);

const people = buildSummaryPeople(
  [
    {
      userId: "u1",
      userName: "Иванов",
      isFreelancer: false,
      owners: ["NE_EVENT"],
      pay: 8000,
      montageAmount: 2000,
    },
    {
      userId: "u1",
      userName: "Иванов",
      isFreelancer: false,
      owners: ["NE_EVENT"],
      pay: 0,
      montageAmount: 1500,
    },
    {
      userId: "",
      userName: "Сидоров",
      isFreelancer: true,
      owners: ["SHOW_MASTER"],
      pay: 12000,
      montageAmount: 0,
    },
    {
      userId: "u2",
      userName: "Петрова",
      isFreelancer: false,
      owners: ["DIAKOM"],
      pay: 3000,
      montageAmount: 0,
    },
  ],
  { NE_EVENT: 100, SHOW_MASTER: 100, DIAKOM: 100 },
);
assert.equal(people.length, 3);
const ivanov = people.find((p) => p.key === "st:u1");
assert.equal(ivanov?.amounts.NE_EVENT, 11500);
assert.equal(ivanov?.freelancer, false);
const sidorov = people.find((p) => p.key === "fl:сидоров");
assert.equal(sidorov?.amounts.SHOW_MASTER, 12000);
assert.equal(sidorov?.freelancer, true);

const d = parseSummaryDate("2026-08-14T00:00:00.000Z", "14.08.2026");
assert.ok(d);
assert.equal(d.getFullYear(), 2026);
assert.equal(d.getMonth(), 7);
assert.equal(d.getDate(), 14);

const events: SummaryEvent[] = [
  summaryEventFromCalcRow({
    id: "q1",
    proposalNumber: "138",
    eventName: "Елочка",
    date: "14.08.2026",
    eventDate: "2026-08-14",
    owner: { name: "Стрельченко" },
    breakdown: [
      {
        company: "SHOW_MASTER",
        revenue: 120000,
        cogs: 10000,
        agency: 2000,
        agencyCost: 2000,
        // Маржа уже без закупа: 120000 − 12000 сотрудники − 2000 агентские.
        net: 106000,
      },
      {
        company: "DIAKOM",
        revenue: 80000,
        cogs: 0,
        agency: 1500,
        agencyCost: 0,
        net: 77000,
      },
      {
        company: "NE_EVENT",
        revenue: 85000,
        cogs: 5000,
        agency: 2040,
        agencyCost: 2040,
        // 85000 − 400 доп. − 11500 сотрудники − 2040 агентские. Субподряд в расходы фирм не входит.
        net: 71060,
      },
    ],
    extraByCompany: { NE_EVENT: 400, SHOW_MASTER: 0, DIAKOM: 0 },
    cogsTotal: 15000,
    subExpenseTotal: 15000,
    people,
  }),
  summaryEventFromCalcRow({
    id: "q2",
    proposalNumber: "139",
    eventName: "Форум",
    date: "20.08.2026",
    eventDate: "2026-08-20",
    owner: { name: "Стрельченко" },
    breakdown: [
      {
        company: "NE_EVENT",
        revenue: 50000,
        cogs: 0,
        agency: 1000,
        agencyCost: 1000,
        net: 49000,
      },
    ],
    extraByCompany: {},
    people: [],
  }),
];

const ne = buildSummarySheet(events, "NE_EVENT");
assert.equal(ne.sheetName, "NE");
assert.equal(ne.titleFirm, "NeEvent");
assert.equal(ne.rows.length, 2);
assert.equal(ne.rows[0].title, "№138 Елочка");
assert.equal(ne.rows[0].firmRevenue.NE_EVENT, 71060);
assert.equal(ne.rows[0].firmRevenue.DIAKOM, 80000);
assert.equal(ne.rows[0].firmRevenue.SHOW_MASTER, 120000);
assert.equal(ne.rows[0].expenses, 400);
assert.equal(ne.rows[0].cogs, 15000);
assert.equal(ne.rows[0].agency.NE_EVENT, 2040);
assert.ok(ne.personColumns.some((p) => p.key === "st:u1"));
assert.ok(!ne.personColumns.some((p) => p.key === "fl:сидоров"));
assert.equal(ne.rows[0].personAmounts["st:u1"], 11500);
assert.equal(ne.rows[1].firmRevenue.NE_EVENT, 49000);

const shm = buildSummarySheet(events, "SHOW_MASTER");
assert.ok(shm.personColumns.some((p) => p.freelancer));
assert.equal(shm.rows[0].firmRevenue.SHOW_MASTER, 106000);
assert.equal(shm.rows[0].firmRevenue.NE_EVENT, 85000);
assert.equal(shm.rows[0].firmRevenue.DIAKOM, 80000);
assert.equal(shm.rows[0].personAmounts[sidorov!.key], 12000);
assert.ok(!shm.personColumns.some((p) => p.key === "st:u1"));

async function main() {
  const wb = await buildCalcSummaryWorkbook(events);
  assert.deepEqual(wb.worksheets.map((s) => s.name), ["NE", "ДК", "ШМ"]);
  const neSheet = wb.getWorksheet("NE")!;
  assert.equal(
    String(neSheet.getCell("A1").value),
    "Сводная таблица доходность (NeEvent)",
  );
  assert.equal(neSheet.getCell("B1").value, "от");
  assert.equal(neSheet.getCell("D1").value, "до");
  assert.equal(neSheet.getCell("A2").value, "Название мероприятия (аренда)");
  assert.equal(neSheet.getCell("B2").value, "дата");
  assert.equal(neSheet.getCell("C2").value, "Менеджер");
  assert.equal(neSheet.getCell("D2").value, "NE");
  assert.equal(neSheet.getCell("E2").value, "ДК");
  assert.equal(neSheet.getCell("F2").value, "ШМ");
  assert.equal(neSheet.getCell("G2").value, "Иванов");
  assert.equal(neSheet.getCell("H2").value, "Субподряд");
  assert.equal(neSheet.getCell("I2").value, "Расходы");
  assert.equal(neSheet.getCell("J2").value, "Агентские НЕЕ");
  assert.equal(neSheet.getCell("A3").value, "№138 Елочка");
  assert.equal(neSheet.getCell("C3").value, "Стрельченко");
  assert.equal(neSheet.getCell("D3").value, 71060);
  assert.equal(neSheet.getCell("E3").value, 80000);
  assert.equal(neSheet.getCell("F3").value, 120000);
  assert.equal(neSheet.getCell("G3").value, 11500);
  assert.equal(neSheet.getCell("H3").value, 15000);
  assert.equal(neSheet.getCell("I3").value, 400);
  assert.equal(neSheet.getCell("J3").value, 2040);
  assert.equal(neSheet.getCell("K3").value, 1500);
  assert.equal(neSheet.getCell("L3").value, 2000);
  assert.equal(neSheet.getCell("A4").value, null);
  assert.equal(neSheet.getCell("A5").value, "Название мероприятия (аренда)");
  // Форум: нулевые ДК/ШМ/расходы/агентские ДК·ШМ выкинуты, NE и агентские НЕЕ сдвинуты влево.
  assert.equal(neSheet.getCell("D5").value, "NE");
  assert.equal(neSheet.getCell("E5").value, "Агентские НЕЕ");
  assert.equal(neSheet.getCell("F5").value, null);
  assert.equal(neSheet.getCell("A6").value, "№139 Форум");
  assert.equal(neSheet.getCell("D6").value, 49000);
  assert.equal(neSheet.getCell("E6").value, 1000);
  assert.equal(neSheet.getCell("F6").value, null);
  assert.equal(neSheet.getCell("G4").value, null);
  assert.notEqual(neSheet.getCell("D2").value, "нетто");
  assert.equal(neSheet.getCell("A7").value, null);

  const shmSheet = wb.getWorksheet("ШМ")!;
  assert.equal(
    String(shmSheet.getCell("A1").value),
    "Сводная таблица доходность (Шоу-Мастер)",
  );
  assert.equal(shmSheet.getCell("D2").value, "NE");
  assert.equal(shmSheet.getCell("E2").value, "ДК");
  assert.equal(shmSheet.getCell("F2").value, "ШМ");
  assert.equal(shmSheet.getCell("G2").value, "Сидоров");
  assert.equal(shmSheet.getCell("H2").value, "Субподряд");
  assert.equal(shmSheet.getCell("H3").value, 15000);
  assert.equal(shmSheet.getCell("F3").value, 106000);
  assert.equal(shmSheet.getCell("D3").value, 85000);
  assert.equal(shmSheet.getCell("G3").value, 12000);
  assert.equal(shmSheet.getCell("A5").value, "Название мероприятия (аренда)");
  assert.equal(shmSheet.getCell("D5").value, "NE");
  assert.equal(shmSheet.getCell("E5").value, "Агентские НЕЕ");
  assert.equal(shmSheet.getCell("F5").value, null);

  const dkSheet = wb.getWorksheet("ДК")!;
  assert.equal(dkSheet.getCell("E2").value, "ДК");
  assert.equal(dkSheet.getCell("G2").value, "Петрова");
  assert.equal(dkSheet.getCell("E3").value, 77000);
  assert.equal(dkSheet.getCell("D3").value, 85000);
  assert.equal(dkSheet.getCell("F3").value, 120000);

  const mayak = summaryEventFromCalcRow({
    id: "q81",
    proposalNumber: "81",
    eventName: "НЕС_Лор_Маяк",
    date: "03.10.2026",
    eventDate: "2026-10-03",
    owner: { name: "Стрельченко Артем Романович" },
    breakdown: [
      {
        company: "NE_EVENT",
        revenue: 63075,
        cogs: 0,
        agency: 0,
        agencyCost: 0,
        net: 46075,
      },
      {
        company: "DIAKOM",
        revenue: 5000,
        cogs: 0,
        agency: 2425,
        agencyCost: 0,
        net: 0,
      },
      {
        company: "SHOW_MASTER",
        revenue: 0,
        cogs: 0,
        agency: 0,
        agencyCost: 0,
        net: 0,
      },
    ],
    extraByCompany: { NE_EVENT: 10000 },
    people: [
      {
        key: "st:popov",
        name: "Попов Николай",
        freelancer: false,
        amounts: { NE_EVENT: 7000, DIAKOM: 0, SHOW_MASTER: 0 },
      },
    ],
  });
  const mayakWb = await buildCalcSummaryWorkbook([mayak]);
  const mayakNe = mayakWb.getWorksheet("NE")!;
  // Нулевые ШМ / агентские НЕЕ·ШМ удалены: NE, ДК, сотрудник, Расходы, Агентские ДК.
  assert.equal(mayakNe.getCell("D2").value, "NE");
  assert.equal(mayakNe.getCell("E2").value, "ДК");
  assert.equal(mayakNe.getCell("F2").value, "Попов Николай");
  assert.equal(mayakNe.getCell("G2").value, "Расходы");
  assert.equal(mayakNe.getCell("H2").value, "Агентские ДК");
  assert.equal(mayakNe.getCell("I2").value, null);
  assert.equal(mayakNe.getCell("D3").value, 46075);
  assert.equal(mayakNe.getCell("E3").value, 5000);
  assert.equal(mayakNe.getCell("F3").value, 7000);
  assert.equal(mayakNe.getCell("G3").value, 10000);
  assert.equal(mayakNe.getCell("H3").value, 2425);
  assert.equal(mayakNe.getCell("I3").value, null);
  assert.equal(mayakNe.getCell("A4").value, null);
  const mayakDk = mayakWb.getWorksheet("ДК")!;
  // Нетто ДК = 0 и расходы = 0 — колонки убраны; остаются NE и агентские ДК.
  assert.equal(mayakDk.getCell("D2").value, "NE");
  assert.equal(mayakDk.getCell("E2").value, "Агентские ДК");
  assert.equal(mayakDk.getCell("F2").value, null);
  assert.equal(mayakDk.getCell("D3").value, 63075);
  assert.equal(mayakDk.getCell("E3").value, 2425);
  const mayakShm = mayakWb.getWorksheet("ШМ")!;
  assert.equal(mayakShm.getCell("D2").value, "NE");
  assert.equal(mayakShm.getCell("E2").value, "ДК");
  assert.equal(mayakShm.getCell("F2").value, "Агентские ДК");
  assert.equal(mayakShm.getCell("G2").value, null);
  assert.equal(mayakShm.getCell("D3").value, 63075);
  assert.equal(mayakShm.getCell("E3").value, 5000);
  assert.equal(mayakShm.getCell("F3").value, 2425);

  console.log("calc-summary tests ok");
}

void main().catch((err) => {
  console.error(err);
  process.exit(1);
});