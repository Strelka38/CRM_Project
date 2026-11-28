import assert from "node:assert/strict";
import {
  bothMountDuties,
  calcAssignmentPay,
  coversBothDuties,
  employeeEventPay,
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

console.log("payroll tests ok");
