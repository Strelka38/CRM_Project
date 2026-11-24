import assert from "node:assert/strict";
import {
  briefTelegramText,
  briefTextsDiffer,
  eventAssignedTelegramText,
  salaryTelegramText,
  taskAssignedTelegramText,
} from "./telegram-notify";

assert.equal(briefTextsDiffer("  то же  ", "то же"), false);
assert.equal(briefTextsDiffer("было", "стало"), true);
assert.equal(briefTextsDiffer(null, ""), false);

assert.match(
  eventAssignedTelegramText({
    eventName: "Свадьба",
    proposalNumber: "12",
    date: "24.11.2026",
    specialtyName: "Звук",
  }),
  /Свадьба.*24\.11\.2026.*Звук/,
);

assert.match(
  briefTelegramText({
    eventName: "",
    proposalNumber: "7",
    date: "",
    brief: "",
  }),
  /КП №7.*очищено/,
);

assert.match(
  taskAssignedTelegramText({
    title: "  Забрать пульты ",
    date: new Date(Date.UTC(2026, 10, 24)),
    note: "со склада",
  }),
  /Забрать пульты[\s\S]*24\.11\.2026[\s\S]*со склада/,
);

const salary = salaryTelegramText({
  periodLabel: "Ноябрь 2026 г.",
  issuedNow: 12000,
  paidTotal: 45000,
  monthlySalary: 30000,
  shifts: 15000,
  montage: 0,
  agency: 2000,
});
assert.match(salary, /Выдано:/);
assert.match(salary, /Агентские:/);
assert.doesNotMatch(salary, /Монтаж:[\s\S]*Агентские:[\s\S]*Монтаж:/);
