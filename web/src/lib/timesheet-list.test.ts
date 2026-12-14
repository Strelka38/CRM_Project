import assert from "node:assert/strict";
import {
  addMonths,
  reportWindowOpen,
  shiftDayKey,
  sortTimesheet,
  timesheetByLens,
  visibleTimesheet,
  visibleFreeExpenses,
} from "./timesheet-list";
import { briefChanged, briefFingerprint } from "./brief-seen";

const today = "2026-11-17";

const items = [
  { id: "past", dayKey: "2026-11-10", createdAt: "2026-11-01T00:00:00.000Z" },
  { id: "yesterday", dayKey: "2026-11-16", createdAt: "2026-11-15T00:00:00.000Z" },
  { id: "soon", dayKey: "2026-11-18", createdAt: "2026-11-02T00:00:00.000Z" },
  { id: "later", dayKey: "2026-12-01", createdAt: "2026-11-17T00:00:00.000Z" },
  { id: "nodate", dayKey: "", createdAt: "2026-11-03T00:00:00.000Z" },
  { id: "lastMonth", dayKey: "2026-10-31", createdAt: "2026-10-01T00:00:00.000Z" },
];

assert.equal(shiftDayKey(today, -1), "2026-11-16");
assert.equal(shiftDayKey("2026-03-01", -1), "2026-02-28");

const visibleSoon = visibleTimesheet(items, today).map((item) => item.id);
assert.deepEqual(visibleSoon, ["yesterday", "soon", "later"]);

assert.deepEqual(
  sortTimesheet(visibleTimesheet(items, today, "soon"), "soon").map((item) => item.id),
  ["yesterday", "soon", "later"],
);
assert.deepEqual(
  sortTimesheet(visibleTimesheet(items, today, "past"), "past").map((item) => item.id),
  ["yesterday", "past", "lastMonth"],
);

assert.equal(addMonths("2026-11-26", 1), "2026-12-26");
assert.equal(addMonths("2026-01-31", 1), "2026-02-28");
assert.equal(reportWindowOpen("2026-11-26", "2026-12-26"), true);
assert.equal(reportWindowOpen("2026-11-26", "2026-12-27"), false);
assert.equal(reportWindowOpen("2026-11-28", "2026-11-27"), false);

const monthTurn = [
  { id: "last", dayKey: "2026-11-30", createdAt: "2026-11-01T00:00:00.000Z" },
  { id: "dec", dayKey: "2026-12-02", createdAt: "2026-11-01T00:00:00.000Z" },
];
assert.deepEqual(
  visibleTimesheet(monthTurn, "2026-12-01", "past").map((item) => item.id),
  ["last"],
);
assert.deepEqual(
  visibleTimesheet(monthTurn, "2026-12-01", "soon").map((item) => item.id),
  ["last", "dec"],
);

const mixed = [
  { id: "shift", kind: "SHIFT" },
  { id: "owned", kind: "OWNED" },
  { id: "task", kind: "TASK" },
];
assert.deepEqual(
  timesheetByLens(mixed, "lead", true).map((item) => item.id),
  ["owned"],
);
assert.deepEqual(
  timesheetByLens(mixed, "staff", true).map((item) => item.id),
  ["shift", "task"],
);
assert.deepEqual(
  timesheetByLens(mixed, "lead", false).map((item) => item.id),
  ["shift", "owned", "task"],
);

assert.deepEqual(
  visibleFreeExpenses(
    [
      { id: "closed", periodYm: "2026-11" },
      { id: "open", periodYm: "2026-12" },
    ],
    new Set(["2026-11"]),
  ).map((item) => item.id),
  ["open"],
);

const hash = briefFingerprint("  выезд в 9  ");
assert.equal(hash, briefFingerprint("выезд в 9"));
assert.equal(briefChanged("", "выезд в 9"), false);
assert.equal(briefChanged(hash, "выезд в 9"), false);
assert.equal(briefChanged(hash, "выезд в 10"), true);
