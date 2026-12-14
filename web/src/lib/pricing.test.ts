import assert from "node:assert/strict";
import { cashlessUnitPrice, dayCoefficient } from "./pricing";

assert.ok(Math.abs(cashlessUnitPrice(4000, true, null) - 4000 / 0.9) < 1e-6);
assert.ok(Math.abs(cashlessUnitPrice(250, true, null) - 250 / 0.9) < 1e-6);
assert.ok(Math.abs(cashlessUnitPrice(10000, true, null) - 10000 / 0.9) < 1e-6);
assert.ok(Math.abs(cashlessUnitPrice(750, true, null) - 750 / 0.9) < 1e-6);
assert.ok(Math.abs(cashlessUnitPrice(6000, true, null) - 6000 / 0.9) < 1e-6);
assert.equal(cashlessUnitPrice(3500, true, 20000), 20000);
assert.equal(cashlessUnitPrice(3500, false, 20000), 3500);
assert.ok(Math.abs(cashlessUnitPrice(4000, true, null, 10) - 4000 / 0.9) < 1e-6);
assert.equal(cashlessUnitPrice(4000, true, null, 0), 4000);
assert.equal(cashlessUnitPrice(9000, true, null, 10), 10000);
assert.equal(dayCoefficient("half_extra", 1), 1);
assert.equal(dayCoefficient("half_extra", 2), 1.5);
assert.equal(dayCoefficient("half_extra", 3), 2);
assert.equal(dayCoefficient("full_days", 3), 3);
assert.equal(dayCoefficient("fixed1", 5), 1);
assert.equal(dayCoefficient("fixed2", 5), 2);

console.log("pricing tests ok");
