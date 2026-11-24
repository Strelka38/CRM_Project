import assert from "node:assert/strict";
import {
  shiftDayKey,
  sortTimesheet,
  visibleTimesheet,
} from "./timesheet-list";
import { briefChanged, briefFingerprint } from "./brief-seen";

const today = "2026-11-17";

const items = [
  { id: "past", dayKey: "2026-11-10", createdAt: "2026-11-01T00:00:00.000Z" },
  { id: "yesterday", dayKey: "2026-11-16", createdAt: "2026-11-15T00:00:00.000Z" },
  { id: "soon", dayKey: "2026-11-18", createdAt: "2026-11-02T00:00:00.000Z" },
  { id: "later", dayKey: "2026-12-01", createdAt: "2026-11-17T00:00:00.000Z" },
  { id: "nodate", dayKey: "", createdAt: "2026-11-03T00:00:00.000Z" },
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
  sortTimesheet(visibleTimesheet(items, today, "new"), "new").map((item) => item.id),
  ["later", "yesterday", "nodate", "soon"],
);

const hash = briefFingerprint("  выезд в 9  ");
assert.equal(hash, briefFingerprint("выезд в 9"));
assert.equal(briefChanged("", "выезд в 9"), false);
assert.equal(briefChanged(hash, "выезд в 9"), false);
assert.equal(briefChanged(hash, "выезд в 10"), true);
