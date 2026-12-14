import assert from "node:assert/strict";
import {
  CALENDAR_OVERVIEW_HIDDEN_KEYS,
  CALENDAR_OVERVIEW_QUOTE_KEYS,
  quoteDetailReadable,
  quoteListShowsAll,
  toCalendarOverviewQuote,
} from "./quote-access-policy";
import { shareClearedByLifecycle } from "./quote-share";

const seeAllOff = { "fn.quotes.seeAll": { BRIGADIER: false, MANAGER: false } } as const;
const seeAllOn = { "fn.quotes.seeAll": { EMPLOYEE: true } } as const;

assert.equal(
  quoteDetailReadable("EMPLOYEE", { exists: true, assigned: false }),
  false,
);
assert.equal(
  quoteDetailReadable("EMPLOYEE", { exists: true, assigned: true }),
  true,
);
assert.equal(
  quoteDetailReadable("EMPLOYEE", { exists: false, assigned: true }),
  false,
);
assert.equal(
  quoteDetailReadable("EMPLOYEE", { exists: true, assigned: false }, seeAllOn),
  true,
);

assert.equal(
  quoteDetailReadable("BRIGADIER", { exists: true, assigned: false }),
  true,
);
assert.equal(
  quoteDetailReadable("MANAGER", { exists: true, assigned: false }),
  true,
);
assert.equal(
  quoteDetailReadable("ADMIN", { exists: true, assigned: false }),
  true,
);
assert.equal(
  quoteDetailReadable("BRIGADIER", { exists: true, assigned: false }, seeAllOff),
  false,
);
assert.equal(
  quoteDetailReadable("MANAGER", { exists: true, assigned: false }, seeAllOff),
  false,
);
assert.equal(
  quoteDetailReadable("BRIGADIER", { exists: true, assigned: true }, seeAllOff),
  true,
);
assert.equal(
  quoteDetailReadable("ADMIN", { exists: false, assigned: false }),
  false,
);

assert.equal(quoteListShowsAll("EMPLOYEE", true), true);
assert.equal(quoteListShowsAll("EMPLOYEE", false), false);
assert.equal(quoteListShowsAll("BRIGADIER", false), true);
assert.equal(quoteListShowsAll("MANAGER", false), true);
assert.equal(quoteListShowsAll("BRIGADIER", false, seeAllOff), false);
assert.equal(quoteListShowsAll("EMPLOYEE", true, seeAllOff), true);
assert.equal(quoteListShowsAll("BRIGADIER", true, seeAllOff), true);

assert.equal(shareClearedByLifecycle("COMPLETED"), true);
assert.equal(shareClearedByLifecycle("CONFIRMED"), false);
assert.equal(shareClearedByLifecycle("CANCELLED"), false);
assert.equal(
  quoteDetailReadable("EMPLOYEE", { exists: true, assigned: false }),
  false,
);

const overviewSource = {
  id: "q1",
  proposalNumber: "90",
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
  calendarOwners: ["SHOW_MASTER"],
  eventColor: "",
  brief: "Свет и звук",
  ownerId: "owner",
  owner: { owners: ["SHOW_MASTER"], eventColor: "green", email: "a@b.c" },
  notes: ["скрыто"],
  clientBrief: "ТЗ заказчика",
  paymentComment: "оплата",
  place: "Иркутск",
  time: "18:00",
  discountPercent: 10,
};
const overview = toCalendarOverviewQuote(
  overviewSource,
  "staff",
  {
    staffVacantCount: 1,
    staffVacant: "звукооператор",
    assignedUserIds: ["staff"],
  },
);

assert.equal(overview.eventName, "Форум");
assert.equal(overview.brief, "Свет и звук");
assert.equal(overview.client, "Клиент");
assert.equal(overview.staffVacant, "звукооператор");
assert.equal(overview.mine, true);
assert.deepEqual(overview.owner, { owners: ["SHOW_MASTER"], eventColor: "green" });
assert.deepEqual(
  CALENDAR_OVERVIEW_QUOTE_KEYS.filter((key) => !(key in overview)),
  [],
);
for (const key of CALENDAR_OVERVIEW_HIDDEN_KEYS) {
  assert.equal(key in overview, false, key);
}
assert.equal("email" in (overview.owner ?? {}), false);

const foreign = toCalendarOverviewQuote(
  {
    id: "q2",
    proposalNumber: "91",
    eventName: "Чужое",
    client: "",
    date: "",
    eventDate: null,
    mountDate: "",
    mountDurationDays: 1,
    demountDate: "",
    demountDurationDays: 1,
    durationDays: 1,
    lifecycle: "CALCULATED",
    invoiceRequired: false,
    paid: false,
    calendarOwners: [],
    eventColor: "",
    brief: "",
    ownerId: "other",
    owner: null,
  },
  "staff",
  { staffVacantCount: 0, staffVacant: "", assignedUserIds: [] },
);
assert.equal(foreign.mine, false);
