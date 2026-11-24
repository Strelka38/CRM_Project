import assert from "node:assert/strict";
import { briefFingerprint } from "./brief-seen";
import { timesheetAttention, timesheetReadLog } from "./user-activity-status";
import { formatActivityTime, isOnline, ONLINE_WITHIN_MS } from "./user-presence";

const now = new Date("2026-11-24T06:00:00.000Z");

assert.equal(isOnline(new Date(now.getTime() - 30_000), now), true);
assert.equal(isOnline(new Date(now.getTime() - ONLINE_WITHIN_MS - 1), now), false);
assert.equal(isOnline(null, now), false);

const hash = briefFingerprint("свет сзади");
const hits = timesheetAttention(
  [
    {
      userId: "a",
      title: "Старое",
      dayKey: "2026-11-01",
      locked: false,
      seen: false,
      brief: "свет сзади",
      briefSeenHash: "",
    },
    {
      userId: "a",
      title: "Завтра",
      dayKey: "2026-11-25",
      locked: false,
      seen: false,
      brief: "свет сзади",
      briefSeenHash: "",
    },
    {
      userId: "a",
      title: "Закрытый месяц",
      dayKey: "2026-11-25",
      locked: true,
      seen: false,
      brief: "свет сзади",
      briefSeenHash: hash,
    },
    {
      userId: "b",
      title: "Смена ТЗ",
      dayKey: "2026-11-24",
      locked: false,
      seen: true,
      brief: "свет спереди",
      briefSeenHash: hash,
    },
    {
      userId: "b",
      title: "Уже прочитал",
      dayKey: "2026-11-24",
      locked: false,
      seen: true,
      brief: "свет сзади",
      briefSeenHash: hash,
    },
    {
      userId: "c",
      title: "Менеджер не открывал",
      dayKey: "2026-11-24",
      locked: false,
      seen: true,
      brief: "выезд в 9",
      briefSeenHash: "",
    },
  ],
  "2026-11-24",
);

assert.deepEqual(
  hits.map((hit) => `${hit.userId}:${hit.reason}:${hit.title}`),
  [
    "a:shift:Завтра",
    "b:brief:Смена ТЗ",
    "c:brief:Менеджер не открывал",
  ],
);

assert.deepEqual(
  timesheetReadLog({
    title: "Завтра",
    wasUnseen: true,
    previousHash: "",
    brief: "свет сзади",
    markedSeen: true,
    markedBrief: true,
  }),
  { kind: "SHIFT_SEEN", summary: "Открыл в табеле: Завтра" },
);

assert.equal(
  timesheetReadLog({
    title: "Смена ТЗ",
    wasUnseen: false,
    previousHash: hash,
    brief: "свет спереди",
    markedSeen: false,
    markedBrief: true,
  })?.kind,
  "BRIEF_READ",
);

assert.equal(
  timesheetReadLog({
    title: "Уже прочитал",
    wasUnseen: false,
    previousHash: hash,
    brief: "свет сзади",
    markedSeen: false,
    markedBrief: true,
  }),
  null,
);

assert.equal(formatActivityTime(now, now), "только что");
assert.equal(
  formatActivityTime(new Date(now.getTime() - 5 * 60_000), now),
  "5 мин назад",
);
assert.match(formatActivityTime(new Date(now.getTime() - 3 * 60 * 60_000), now), /^сегодня /);
assert.equal(formatActivityTime(null, now), "—");
