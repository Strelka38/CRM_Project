import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import {
  CalculationsView,
  calculationListStatus,
  calculationRequestKey,
  calculationSummaryValue,
} from "./CalculationsView";

assert.equal(
  calculationRequestKey("mine", "settlement", "month", { year: 2026, month: 11 }),
  ["mine", "settlement", "month", "2026-12"].join("\0"),
);

assert.equal(
  calculationListStatus({ key: "prev", status: "ready" }, "next"),
  "loading",
);
assert.equal(
  calculationListStatus({ key: "next", status: "error" }, "next"),
  "error",
);
assert.equal(
  calculationListStatus({ key: "next", status: "ready" }, "next"),
  "ready",
);

assert.deepEqual(calculationSummaryValue("loading", 1500, (n) => `${n} ₽`), {
  pending: true,
  value: "",
});
assert.deepEqual(calculationSummaryValue("error", 1500, (n) => `${n} ₽`), {
  pending: false,
  value: "—",
});
assert.deepEqual(calculationSummaryValue("ready", 0, (n) => `${n} ₽`), {
  pending: false,
  value: "0 ₽",
});

const html = renderToStaticMarkup(
  <CalculationsView initialManagerId="mine" />,
);
assert.match(html, /Выручка/);
assert.match(html, /Итого к распределению/);
assert.match(html, /Загрузка…/);
assert.match(html, /animate-pulse/);
assert.equal(html.includes("0 ₽"), false);
assert.equal(html.includes(">Нетто<"), false);
assert.match(html, /Подтверждено \+ завершено/);
assert.match(html, />Подтверждено</);
assert.match(html, />Завершено</);
assert.equal(html.includes(">Посчитано<"), false);
assert.equal(html.includes("Все (кроме отменённых)"), false);
