import assert from "node:assert/strict";
import { CHAT_ARCHIVE_AFTER_MS, chatWriteError, eventChatPhase } from "./event-chat";

const now = Date.parse("2026-11-26T12:00:00Z");

assert.equal(eventChatPhase({ lifecycle: "CONFIRMED", completedAt: null }, now), "open");
assert.equal(
  eventChatPhase({ lifecycle: "COMPLETED", completedAt: new Date(now - 1000) }, now),
  "closed",
);
assert.equal(
  eventChatPhase(
    { lifecycle: "COMPLETED", completedAt: new Date(now - CHAT_ARCHIVE_AFTER_MS) },
    now,
  ),
  "archived",
);
assert.equal(eventChatPhase({ lifecycle: "COMPLETED", completedAt: null }, now), "closed");
assert.equal(chatWriteError("open"), null);
assert.equal(chatWriteError("closed"), "Мероприятие завершено — писать уже нельзя");
