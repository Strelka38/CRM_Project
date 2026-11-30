import assert from "node:assert/strict";
import { soldCoefFor, soldShiftCoefs } from "./assignment-pay-coef";

const specialties = [
  { id: "sound", name: "Звукооператор" },
  { id: "dj", name: "Программный диджей" },
];
const zones = [
  { id: "z1", workingDayIndexes: [] },
  { id: "z2", workingDayIndexes: [1] },
];
const line = (over: Record<string, unknown>) => ({
  type: "ITEM",
  name: "звукооператор",
  qty: 1,
  unitPrice: 10000,
  itemKind: "PERSONNEL",
  dayMode: "HALF_EXTRA",
  dayCoefOverride: null,
  zoneId: "z1",
  ...over,
});

// 3 дня, «1-й 100% / +50%» → 2; зона с одним рабочим днём → 1; ручной коэф важнее режима.
const coefs = soldShiftCoefs(
  [
    line({}),
    line({ zoneId: "z2" }),
    line({ name: "Программный диджей", dayCoefOverride: 1.5 }),
  ],
  specialties,
  3,
  zones,
);
assert.equal(soldCoefFor(coefs, "sound", "z1"), 2);
assert.equal(soldCoefFor(coefs, "sound", "z2"), 1);
assert.equal(soldCoefFor(coefs, "dj", "z1"), 1.5);
// Слот без зоны берёт первую строку этой должности.
assert.equal(soldCoefFor(coefs, "dj", null), 1.5);
// Должности нет в смете — коэф не знаем.
assert.equal(soldCoefFor(coefs, "light", "z1"), null);

console.log("assignment-pay-coef tests ok");
