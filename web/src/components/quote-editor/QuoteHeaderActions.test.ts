import assert from "node:assert/strict";
import { calculationLink } from "./QuoteHeaderActions";

assert.deepEqual(calculationLink("q1", "CONFIRMED"), {
  href: "/calculations/q1",
  title: "Открыть калькуляцию",
});
assert.deepEqual(calculationLink("q1", "COMPLETED"), {
  href: "/calculations/q1",
  title: "Открыть калькуляцию",
});
assert.deepEqual(calculationLink("q1", "CALCULATED"), {
  href: null,
  title: "Доступно после подтверждения сметы",
});
assert.deepEqual(calculationLink("q1", "CANCELLED"), {
  href: null,
  title: "Калькуляция недоступна для отменённой сметы",
});
assert.equal(calculationLink("", "CONFIRMED").href, null);
assert.equal(calculationLink("", "COMPLETED").title, "Калькуляция ещё не создана");

console.log("QuoteHeaderActions.test.ts ok");
