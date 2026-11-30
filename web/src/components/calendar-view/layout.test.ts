import assert from "node:assert/strict";
import { addDays } from "@/lib/dates";
import {
  DENSITY_TIMETREE_DESKTOP,
  assignLanes,
  itemTimeLabel,
  itemsOnDay,
  segmentsForWeek,
  weekLaneStats,
} from "./layout";
import type { CalItem, CalendarEntryRow } from "./types";

function entry(id: string, start: Date, days: number, label = id): CalItem {
  const row: CalendarEntryRow = {
    id,
    kind: "TASK",
    date: "",
    title: label,
    note: "",
    startTime: null,
    endTime: null,
    responsibleUser: null,
    client: null,
    assignees: [],
  };
  return {
    type: "entry",
    id,
    entry: row,
    start,
    end: addDays(start, days - 1),
    label,
    color: "red",
    subtitle: "",
  };
}

const monday = new Date(2026, 10, 30);
const week = Array.from({ length: 7 }, (_, i) => addDays(monday, i));

// Longer bars win the lower lane at the same start; free lanes are reused.
const lanes = assignLanes([
  { item: entry("a", monday, 1), startCol: 0, span: 2, continuesLeft: false, continuesRight: false },
  { item: entry("b", monday, 1), startCol: 0, span: 5, continuesLeft: false, continuesRight: false },
  { item: entry("c", monday, 1), startCol: 2, span: 1, continuesLeft: false, continuesRight: false },
]);
assert.deepEqual(
  lanes.map((s) => [s.item.id, s.lane]),
  [
    ["b", 0],
    ["a", 1],
    ["c", 1],
  ],
);

// Bars clip to the week and flag continuation on both sides.
const segs = segmentsForWeek(week, [
  entry("before", addDays(monday, -2), 4),
  entry("inside", addDays(monday, 3), 2),
  entry("after", addDays(monday, 6), 3),
  entry("outside", addDays(monday, 8), 1),
]);
const byId = Object.fromEntries(segs.map((s) => [s.item.id, s]));
assert.equal(segs.length, 3);
assert.equal(byId.before!.startCol, 0);
assert.equal(byId.before!.span, 2);
assert.equal(byId.before!.continuesLeft, true);
assert.equal(byId.before!.continuesRight, false);
assert.equal(byId.inside!.startCol, 3);
assert.equal(byId.inside!.span, 2);
assert.equal(byId.after!.startCol, 6);
assert.equal(byId.after!.continuesRight, true);

const stats = weekLaneStats(DENSITY_TIMETREE_DESKTOP, segs);
assert.equal(stats.shown, 1);
assert.equal(stats.overflow, false);
assert.equal(
  stats.height,
  DENSITY_TIMETREE_DESKTOP.dayNumHeight +
    DENSITY_TIMETREE_DESKTOP.laneHeight +
    DENSITY_TIMETREE_DESKTOP.laneGap +
    6,
);

const crowded = weekLaneStats(
  DENSITY_TIMETREE_DESKTOP,
  Array.from({ length: 8 }, (_, lane) => ({ ...segs[0]!, lane })),
);
assert.equal(crowded.shown, DENSITY_TIMETREE_DESKTOP.maxLanes);
assert.equal(crowded.overflow, true);

const day = addDays(monday, 3);
const onDay = itemsOnDay(
  [entry("late", day, 1, "Б"), entry("early", monday, 5, "Я"), entry("same", day, 1, "А")],
  day,
);
assert.deepEqual(
  onDay.map((i) => i.id),
  ["early", "same", "late"],
);

assert.equal(itemTimeLabel(entry("x", day, 1)), "Весь день");
const timed = entry("t", day, 1);
if (timed.type === "entry") timed.entry.startTime = "10:00";
assert.equal(itemTimeLabel(timed), "10:00");
if (timed.type === "entry") timed.entry.endTime = "12:30";
assert.equal(itemTimeLabel(timed), "10:00–12:30");

console.log("calendar-view/layout.test.ts ok");
