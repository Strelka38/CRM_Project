import assert from "node:assert/strict";
import {
  bothMountDuties,
  calcAssignmentBasePay,
  calcAssignmentPay,
  coversBothDuties,
  employeeEventPay,
  payCoefValue,
} from "./payroll";

assert.equal(
  calcAssignmentPay({
    payMode: "SHIFT",
    shiftRate: 12000,
    hourlyRate: 1500,
  }),
  12000,
);

assert.equal(
  calcAssignmentPay({
    payMode: "HOURLY",
    hours: 8,
    shiftRate: 12000,
    hourlyRate: 1500,
  }),
  12000,
);

assert.equal(
  calcAssignmentPay({
    payMode: "SHIFT",
    shiftRate: 12000,
    hourlyRate: 1500,
    rateOverride: 20000,
  }),
  20000,
);

assert.equal(
  bothMountDuties({ kind: "MOUNT", onMount: true, onDemount: true }),
  true,
);
assert.equal(
  bothMountDuties({ kind: "EVENT", onMount: true, onDemount: true }),
  false,
);
assert.equal(
  coversBothDuties({ kind: "EVENT", onMount: true, onDemount: true }),
  true,
);
assert.equal(
  bothMountDuties({ kind: "MOUNT", onMount: true, onDemount: false }),
  false,
);

assert.equal(
  employeeEventPay({
    kind: "EVENT",
    pay: 12000,
    bonus: 2000,
    montageAmount: 1500,
    fuelAmount: 800,
  }),
  14300,
);

assert.equal(
  employeeEventPay({
    kind: "EVENT",
    onMount: true,
    onDemount: true,
    pay: 5500,
    bonus: 2000,
    montageAmount: 12000,
    demontageAmount: 4000,
    fuelAmount: 1200,
  }),
  22700,
);

assert.equal(
  employeeEventPay({
    kind: "MOUNT",
    onMount: true,
    onDemount: true,
    pay: 10000,
    bonus: 3000,
    montageAmount: 4000,
    demontageAmount: 2500,
    fuelAmount: 700,
  }),
  14200,
);

// Коэффициент смены: база × коэф, премия сверху без коэфа; null и мусор — 1.
{
  const shift = { payMode: "SHIFT" as const, hourlyRate: 0, shiftRate: 4000, rateOverride: null };
  assert.equal(calcAssignmentBasePay(shift), 4000);
  assert.equal(calcAssignmentBasePay({ ...shift, payCoef: 1.5 }), 6000);
  assert.equal(calcAssignmentBasePay({ ...shift, rateOverride: 7000, payCoef: 1.5 }), 10500);
  assert.equal(calcAssignmentPay({ ...shift, payCoef: 1.5, bonus: 500 }), 6500);
  assert.equal(payCoefValue(null), 1);
  assert.equal(payCoefValue(0), 1);
  assert.equal(payCoefValue(-1), 1);
}

console.log("payroll tests ok");
