import assert from "node:assert/strict";
import {
  chatVisibleTo,
  defaultCalendarChatFilters,
  eventChatPassesFilters,
  uniqueVisibleThreadIds,
  type EventChatRow,
} from "./event-chat-inbox";

const lead = "manager";
const worker = "worker";

assert.equal(
  chatVisibleTo(worker, {
    leadId: lead,
    assigneeIds: [worker],
    authorIds: [],
    hasMessages: false,
  }),
  true,
);
assert.equal(
  chatVisibleTo(lead, {
    leadId: lead,
    assigneeIds: [worker],
    authorIds: [],
    hasMessages: false,
  }),
  true,
);
assert.equal(
  chatVisibleTo("stranger", {
    leadId: lead,
    assigneeIds: [worker],
    authorIds: [],
    hasMessages: false,
  }),
  false,
);

assert.equal(
  chatVisibleTo(lead, {
    leadId: lead,
    assigneeIds: [],
    authorIds: [],
    hasMessages: false,
  }),
  false,
);
assert.equal(
  chatVisibleTo(worker, {
    leadId: lead,
    assigneeIds: [],
    authorIds: [worker],
    hasMessages: true,
  }),
  true,
);
assert.equal(
  chatVisibleTo(lead, {
    leadId: lead,
    assigneeIds: [],
    authorIds: [worker],
    hasMessages: true,
  }),
  true,
);

assert.deepEqual(
  uniqueVisibleThreadIds(lead, [
    {
      id: "event-1",
      leadId: lead,
      assigneeIds: [lead, worker],
      authorIds: [lead],
      hasMessages: true,
    },
    {
      id: "event-1",
      leadId: lead,
      assigneeIds: [lead],
      authorIds: [],
      hasMessages: false,
    },
    {
      id: "event-2",
      leadId: lead,
      assigneeIds: [],
      authorIds: [],
      hasMessages: false,
    },
  ]),
  ["event-1"],
);

const filters = defaultCalendarChatFilters();
const quote = (patch: Partial<EventChatRow>): EventChatRow => ({
  id: "q",
  kind: "quote",
  title: "Панель",
  preview: "",
  at: null,
  unread: 0,
  companies: ["SHOW_MASTER"],
  lifecycle: "CONFIRMED",
  paid: false,
  ...patch,
});

assert.equal(eventChatPassesFilters(quote({}), filters), true);
assert.equal(
  eventChatPassesFilters(quote({ companies: ["DIAKOM"] }), {
    ...filters,
    companies: { SHOW_MASTER: true, DIAKOM: false, NE_EVENT: true },
  }),
  false,
);
assert.equal(
  eventChatPassesFilters(quote({ lifecycle: "CALCULATED" }), {
    ...filters,
    lifecycles: { ...filters.lifecycles, CALCULATED: false },
  }),
  true,
);
assert.equal(
  eventChatPassesFilters(quote({ lifecycle: "CANCELLED" }), {
    ...filters,
    lifecycles: { ...filters.lifecycles, CANCELLED: false },
  }),
  true,
);
assert.equal(
  eventChatPassesFilters(quote({ kind: "task", companies: [] }), {
    ...filters,
    kinds: { ...filters.kinds, TASK: false },
  }),
  false,
);
assert.equal(
  eventChatPassesFilters(quote({ kind: "task", companies: ["NE_EVENT"] }), {
    ...filters,
    companies: { SHOW_MASTER: false, DIAKOM: false, NE_EVENT: false },
  }),
  true,
);
