import assert from "node:assert/strict";
import type { RosterItem } from "@/lib/roster";
import {
  buildDayRange,
  formatRosterRange,
  resizedSpanDays,
  segmentsForDays,
  slotRef,
  startOfWeekMonday,
  weekLaneCount,
} from "./layout";
import {
  ROSTER_LANE_ZOOM_MAX,
  ROSTER_ZOOM_MIN,
  clampRosterLaneZoom,
  clampRosterZoom,
  densityForLaneZoom,
  rosterVisibleDaysForZoom,
} from "./zoom";

function item(over: Partial<RosterItem> = {}): RosterItem {
  return {
    id: "a1",
    source: "quote",
    kind: "EVENT",
    assignmentKind: "EVENT",
    quoteId: "q1",
    entryId: null,
    assignmentIds: ["as1"],
    userId: "u1",
    vacant: false,
    freelancer: false,
    name: "Иванов",
    role: "Звук",
    title: "№1 Форум",
    subtitle: "",
    start: "2026-12-02",
    end: "2026-12-03",
    dayIndexStart: 1,
    dayIndexEnd: 2,
    eventStart: "2026-12-02",
    eventDays: 3,
    resizable: true,
    color: "red",
    specialtyId: null,
    mountDuty: null,
    zoneMark: false,
    zoneId: null,
    zoneName: null,
    zoneSortOrder: 0,
    slotOrdinal: 0,
    firmOwners: [],
    lifecycle: "CONFIRMED",
    mountStart: null,
    mountEnd: null,
    demountStart: null,
    demountEnd: null,
    ...over,
  };
}

// --- zoom ---
assert.equal(clampRosterZoom(Number.NaN), 1);
assert.equal(clampRosterZoom(0.1), ROSTER_ZOOM_MIN);
assert.equal(clampRosterZoom(1.234), 1.23);
assert.equal(clampRosterLaneZoom(9), ROSTER_LANE_ZOOM_MAX);
assert.equal(rosterVisibleDaysForZoom(1), 10);
assert.equal(rosterVisibleDaysForZoom(0.55), 18);
assert.equal(rosterVisibleDaysForZoom(1.7), 6);
assert.deepEqual(densityForLaneZoom({ laneHeight: 20, laneGap: 3, dayNumHeight: 38 }, 0.7), {
  laneHeight: 14,
  laneGap: 2,
  dayNumHeight: 38,
});

// --- day range ---
const monday = startOfWeekMonday(new Date(2026, 11, 3, 15));
assert.equal(monday.getDay(), 1);
assert.equal(monday.getDate(), 30);
const days = buildDayRange(monday, 7);
assert.equal(days.length, 7);
assert.equal(days[6]!.getDate(), 6);
// Month names come from ICU and vary by runtime — check only the shape.
const sameMonth = formatRosterRange(new Date(2026, 11, 7), new Date(2026, 11, 16));
assert.ok(sameMonth.startsWith("7–16 ") && sameMonth.includes("2026"), sameMonth);
const crossMonth = formatRosterRange(monday, days[6]!);
assert.ok(crossMonth.startsWith("30 ") && crossMonth.includes(" – 6 "), crossMonth);

// --- lanes: one header row per event, slots stacked under it ---
const segs = segmentsForDays(days, [
  item({ id: "a1", name: "Иванов" }),
  item({ id: "a2", name: "Петров", start: "2026-12-02", end: "2026-12-02" }),
  item({ id: "r1", kind: "RENTAL", quoteId: null, entryId: "e1", title: "Аренда", start: "2026-12-05", end: "2026-12-09" }),
]);
const headers = segs.filter((s) => s.header);
assert.equal(headers.length, 2);
const eventHeader = headers.find((s) => s.item.kind === "EVENT")!;
assert.equal(eventHeader.item.id, "hdr:q1");
assert.equal(eventHeader.startCol, 2);
assert.equal(eventHeader.span, 2);
const eventSlots = segs.filter((s) => !s.header && s.item.kind === "EVENT");
assert.equal(eventSlots.length, 2);
for (const s of eventSlots) assert.ok(s.lane > eventHeader.lane);
const rental = segs.find((s) => s.item.id === "r1")!;
assert.equal(rental.startCol, 5);
assert.equal(rental.span, 2);
assert.equal(rental.continuesRight, true);
assert.ok(weekLaneCount(segs) >= 3);
assert.equal(weekLaneCount([]), 2);

// --- slotRef ---
assert.equal(slotRef(item()).entryRole, "assignee");
assert.equal(slotRef(item({ vacant: true })).entryRole, "vacant");
assert.equal(slotRef(item({ id: "e1:resp:u1" })).entryRole, "responsible");

// --- resize → event days ---
const slot = item();
assert.deepEqual(resizedSpanDays(slot, "2026-12-02", "2026-12-04"), { fromDay: 1, toDay: 3 });
// Clipped to the event: dragging past either edge saves the full event.
assert.deepEqual(resizedSpanDays(slot, "2026-11-28", "2026-12-20"), { fromDay: 1, toDay: 3 });
// Unchanged span → nothing to save.
assert.equal(resizedSpanDays(slot, "2026-12-02", "2026-12-03"), null);
assert.equal(resizedSpanDays(item({ vacant: true }), "2026-12-02", "2026-12-04"), null);
assert.equal(resizedSpanDays(item({ quoteId: null }), "2026-12-02", "2026-12-04"), null);

console.log("roster/layout.test.ts ok");
