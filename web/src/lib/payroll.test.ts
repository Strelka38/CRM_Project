import assert from "node:assert/strict";
import {
  bothMountDuties,
  calcAssignmentBasePay,
  calcAssignmentPay,
  commitDutyPay,
  coversBothDuties,
  dutyPayCells,
  employeeEventPay,
  occupationLabel,
  payCoefValue,
  payrollShiftBucket,
  quoteEventEndDay,
  shiftBaseRate,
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
  17200,
);

assert.equal(
  employeeEventPay({
    kind: "MOUNT",
    onMount: false,
    onDemount: true,
    pay: 1500,
    bonus: 1500,
    montageAmount: 8000,
    demontageAmount: 0,
  }),
  9500,
);

assert.equal(
  employeeEventPay({
    kind: "MOUNT",
    onMount: true,
    onDemount: false,
    pay: 6500,
    bonus: 1500,
    montageAmount: 4000,
    demontageAmount: 9000,
  }),
  10500,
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

// Подтверждённая смена: в начисления только после дня окончания.
// Сегодня 2026-12-07 (Иркутск). Постышева 18.12 — ожидаемые, Лошадь 05.12 — начисления.
{
  const today = "2026-12-07";
  const futureEnd = quoteEventEndDay({
    eventDate: new Date("2026-12-18T00:00:00.000Z"),
    date: "18.12.2026",
    durationDays: 1,
  });
  assert.equal(futureEnd, "2026-12-18");
  assert.equal(payrollShiftBucket("CONFIRMED", futureEnd, today), "expected");

  const pastEnd = quoteEventEndDay({
    eventDate: new Date("2026-12-05T00:00:00.000Z"),
    date: "05.12.2026",
    durationDays: 1,
  });
  assert.equal(pastEnd, "2026-12-05");
  assert.equal(payrollShiftBucket("CONFIRMED", pastEnd, today), "accrued");

  assert.equal(payrollShiftBucket("CONFIRMED", today, today), "expected");
  assert.equal(payrollShiftBucket("COMPLETED", "2026-12-18", today), "accrued");
  assert.equal(payrollShiftBucket("COMPLETED", "2026-12-01", today), "accrued");
  assert.equal(payrollShiftBucket("CALCULATED", "2026-12-08", today), "expected");
  assert.equal(payrollShiftBucket("CALCULATED", "2026-12-01", today), "expected");
  assert.equal(payrollShiftBucket("CANCELLED", "2026-12-01", today), null);
  assert.equal(payrollShiftBucket("CONFIRMED", "", today), "accrued");

  const stillRunning = quoteEventEndDay({
    eventDate: new Date("2026-12-05T00:00:00.000Z"),
    date: "05.12.2026",
    durationDays: 4,
  });
  assert.equal(stillRunning, "2026-12-08");
  assert.equal(payrollShiftBucket("CONFIRMED", stillRunning, today), "expected");

  const endedSpan = quoteEventEndDay({
    eventDate: new Date("2026-12-01T00:00:00.000Z"),
    durationDays: 3,
  });
  assert.equal(endedSpan, "2026-12-03");
  assert.equal(payrollShiftBucket("CONFIRMED", endedSpan, today), "accrued");

  assert.equal(
    quoteEventEndDay({ date: "18.12.2026", durationDays: 1 }),
    "2026-12-18",
  );
}

// Подпись под мероприятием: должность смены и доп. монтаж/демонтаж.
{
  assert.equal(
    occupationLabel([
      { kind: "EVENT", specialtyName: "Видеоинженер", onMount: true, onDemount: true },
    ]),
    "Видеоинженер",
  );
  assert.equal(
    occupationLabel([
      {
        kind: "EVENT",
        specialtyName: "Видеоинженер",
        onMount: true,
        onDemount: true,
        montageAmount: 1000,
      },
    ]),
    "Видеоинженер · Монтаж",
  );
  assert.equal(
    occupationLabel([
      {
        kind: "EVENT",
        specialtyName: "Видеоинженер",
        onMount: true,
        onDemount: true,
        montageAmount: 1000,
        demontageAmount: 1000,
      },
    ]),
    "Видеоинженер · Монтаж · Демонтаж",
  );
  assert.equal(
    occupationLabel([
      { kind: "EVENT", specialtyName: "Видеоинженер" },
      { kind: "MOUNT", specialtyName: "Демонтаж", onMount: true, onDemount: false },
    ]),
    "Видеоинженер · Монтаж",
  );
  assert.equal(
    occupationLabel([
      { kind: "EVENT", specialtyName: "Видеоинженер" },
      { kind: "MOUNT", specialtyName: "Монтажник", onMount: false, onDemount: true, montageAmount: 1000 },
    ]),
    "Видеоинженер · Демонтаж",
  );
  // Только монтаж: специальность «Демонтаж» не подменяет флаг.
  assert.equal(
    occupationLabel([
      {
        kind: "MOUNT",
        specialtyName: "Демонтаж",
        onMount: true,
        onDemount: false,
        montageAmount: 3200,
      },
    ]),
    "Монтаж",
  );
  assert.equal(
    occupationLabel([
      { kind: "MOUNT", specialtyName: "Монтажник", onMount: false, onDemount: true },
    ]),
    "Демонтаж",
  );
  assert.equal(
    occupationLabel([
      { kind: "MOUNT", specialtyName: "Монтажник", onMount: true, onDemount: true },
    ]),
    "Монтаж · Демонтаж",
  );
}

assert.equal(
  shiftBaseRate({ payMode: "SHIFT", hourlyRate: 0, shiftRate: 7000 }),
  7000,
);

{
  const [field] = dutyPayCells({
    kind: "MOUNT",
    onMount: false,
    onDemount: true,
    payMode: "SHIFT",
    hourlyRate: 0,
    shiftRate: 2250,
    rateOverride: 2250,
    montageAmount: 0,
    demontageAmount: 0,
  });
  assert.equal(field?.label, "Демонтаж");
  assert.equal(field?.source, "rate");
  assert.equal(field?.value, 2250);
  assert.equal(field?.base, 2250);
  assert.deepEqual(commitDutyPay(field!, ""), { rateOverride: null });
  assert.deepEqual(commitDutyPay(field!, "3000"), { rateOverride: 3000 });
}

{
  const cells = dutyPayCells({
    kind: "MOUNT",
    onMount: true,
    onDemount: true,
    payMode: "SHIFT",
    hourlyRate: 0,
    shiftRate: 0,
    rateOverride: null,
    montageAmount: 2250,
    demontageAmount: 2250,
  });
  assert.deepEqual(
    cells.map((cell) => [cell.label, cell.value, cell.source]),
    [
      ["Монтаж", 2250, "montage"],
      ["Демонтаж", 2250, "demontage"],
    ],
  );
  assert.deepEqual(commitDutyPay(cells[1]!, "3000"), { demontageAmount: 3000 });
}

{
  const [field] = dutyPayCells({
    kind: "MOUNT",
    onMount: false,
    onDemount: true,
    payMode: "SHIFT",
    hourlyRate: 0,
    shiftRate: 2250,
    rateOverride: null,
    montageAmount: 1800,
    demontageAmount: 0,
  });
  assert.equal(field?.source, "montage");
  assert.equal(field?.value, 1800);
  assert.deepEqual(commitDutyPay(field!, "1900"), {
    demontageAmount: 1900,
    montageAmount: 0,
  });
}

console.log("payroll tests ok");
