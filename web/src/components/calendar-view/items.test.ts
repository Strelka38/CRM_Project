import assert from "node:assert/strict";
import { formatDateKey } from "@/lib/dates";
import { defaultFilters } from "./filters";
import {
  buildCalendarItems,
  calendarQuoteStatus,
  entryLabel,
  quoteLabel,
} from "./items";
import type { CalendarEntryRow, Quote } from "./types";

assert.equal(calendarQuoteStatus({ lifecycle: "CONFIRMED", paid: true }), "COMPLETED");
assert.equal(calendarQuoteStatus({ lifecycle: "CANCELLED", paid: true }), "CANCELLED");
assert.equal(calendarQuoteStatus({ lifecycle: "CALCULATED", paid: false }), "CALCULATED");

function quote(over: Partial<Quote> = {}): Quote {
  return {
    id: "q1",
    proposalNumber: "1",
    eventName: "Форум",
    client: "Клиент",
    date: "2026-12-10",
    eventDate: null,
    mountDate: "2026-12-08",
    mountDurationDays: 2,
    demountDate: "2026-12-12",
    demountDurationDays: 1,
    durationDays: 2,
    lifecycle: "CONFIRMED",
    invoiceRequired: false,
    paid: false,
    ...over,
  };
}

assert.equal(quoteLabel(quote()), "Форум");
assert.equal(quoteLabel(quote({ eventName: " ", lifecycle: "CANCELLED" })), "ОТМЕНА Клиент");

const dayOff: CalendarEntryRow = {
  id: "e1",
  kind: "DAY_OFF",
  date: "2026-12-11",
  title: "",
  note: "",
  startTime: null,
  endTime: null,
  responsibleUser: null,
  client: null,
  assignees: [
    { userId: "u", user: { id: "u", name: "ivan", firstName: "Иван", lastName: "Петров" } },
  ],
};
assert.equal(entryLabel(dayOff), "Петров Иван");
assert.equal(
  entryLabel({ ...dayOff, kind: "RENTAL", title: "Звук", client: { id: "c", companyName: "ООО" } }),
  "Аренда · Звук · ООО",
);

// Bar spans mount → event → demount.
const [bar] = buildCalendarItems([quote()], [], defaultFilters());
assert.ok(bar && bar.type === "quote");
assert.equal(formatDateKey(bar.start), "2026-12-08");
assert.equal(formatDateKey(bar.end), "2026-12-12");

const hidden = defaultFilters();
hidden.kinds.DAY_OFF = false;
assert.equal(buildCalendarItems([], [dayOff], hidden).length, 0);
// Посчитанные и отменённые больше не фильтруются: видны всегда.
assert.equal(
  buildCalendarItems(
    [quote({ lifecycle: "CALCULATED" }), quote({ lifecycle: "CANCELLED" })],
    [],
    hidden,
  ).length,
  2,
);

// «Свои»: мероприятия, где я менеджер или назначен, и записи, где я ответственный или исполнитель.
const mine = defaultFilters();
mine.mine = true;
assert.equal(
  buildCalendarItems([quote({ mine: true }), quote({ mine: false }), quote()], [], mine, "me").length,
  1,
);
const myTask = { ...dayOff, kind: "TASK" as const, responsibleUser: { id: "me", name: "Я" } };
assert.equal(buildCalendarItems([], [myTask, dayOff], mine, "me").length, 1);
assert.equal(buildCalendarItems([], [myTask], mine, null).length, 0);

const noShm = defaultFilters();
noShm.companies.SHOW_MASTER = false;
assert.equal(
  buildCalendarItems([quote({ calendarOwners: ["SHOW_MASTER"] })], [], noShm).length,
  0,
);
assert.equal(
  buildCalendarItems([quote({ calendarOwners: ["SHOW_MASTER", "DIAKOM"] })], [], noShm).length,
  1,
);

// Индивидуальный цвет мероприятия перекрывает цвет менеджера.
const colored = buildCalendarItems(
  [
    quote({
      eventColor: "rose",
      owner: { owners: ["SHOW_MASTER"], eventColor: "blue" },
    }),
  ],
  [],
  defaultFilters(),
);
assert.ok(colored[0] && colored[0].type === "quote");
assert.equal(colored[0].color, "var(--cal-rose)");

const fromManager = buildCalendarItems(
  [
    quote({
      eventColor: "",
      owner: { owners: ["SHOW_MASTER"], eventColor: "teal" },
    }),
  ],
  [],
  defaultFilters(),
);
assert.ok(fromManager[0] && fromManager[0].type === "quote");
assert.equal(fromManager[0].color, "var(--cal-teal)");

console.log("calendar-view/items.test.ts ok");
