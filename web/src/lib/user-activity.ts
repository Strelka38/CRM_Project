import { prisma } from "@/lib/db";
import { ensureQuoteSchemaColumns } from "@/lib/ensure-schema";
import { ROSTER_LIFECYCLES } from "@/lib/lifecycle";
import { isQuoteOwnerRole } from "@/lib/roles";
import { calendarDayYm } from "@/lib/task-timesheet";
import { irkutskDayKey } from "@/lib/timesheet-list";
import {
  quoteDayKey,
  quotePeriodYm,
  timesheetAttention,
  timesheetItemTitle,
  timesheetReadLog,
  type AttentionHit,
} from "@/lib/user-activity-status";
import {
  ONLINE_WITHIN_MS,
  PRESENCE_GAP_MS,
  TIMESHEET_OPEN_GAP_MS,
} from "@/lib/user-presence";

export type { AttentionHit };

let schemaReady: Promise<void> | null = null;

function ensureActivitySchema() {
  if (!schemaReady) {
    schemaReady = ensureQuoteSchemaColumns().catch((error) => {
      schemaReady = null;
      throw error;
    });
  }
  return schemaReady;
}

async function writeActivity(userId: string, kind: string, summary: string) {
  await prisma.userActivity.create({
    data: {
      userId,
      kind,
      summary: summary.slice(0, 240),
    },
  });
}

export async function recordLogin(userId: string) {
  await ensureActivitySchema();
  const now = new Date();
  await prisma.user.update({
    where: { id: userId },
    data: { lastLoginAt: now, lastSeenAt: now },
  });
  await writeActivity(userId, "LOGIN", "Вошёл в CRM");
}

export async function recordLogout(userId: string) {
  try {
    await ensureActivitySchema();
    const now = new Date();
    await prisma.user.update({
      where: { id: userId },
      data: { lastSeenAt: new Date(now.getTime() - ONLINE_WITHIN_MS - 1_000) },
    });
    await writeActivity(userId, "LOGOUT", "Вышел из CRM");
  } catch (error) {
    console.error("user logout activity", error);
  }
}

/** Пульс открытой вкладки. В журнал — только первый заход и возвращение после паузы. */
export async function touchPresence(userId: string) {
  await ensureActivitySchema();
  const now = new Date();
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { lastSeenAt: true },
  });
  const previous = user?.lastSeenAt ?? null;
  const crossed =
    !previous || now.getTime() - previous.getTime() > PRESENCE_GAP_MS;
  if (!crossed) {
    await prisma.user.update({
      where: { id: userId },
      data: { lastSeenAt: now },
    });
    return;
  }

  const won = await prisma.user.updateMany({
    where: {
      id: userId,
      lastSeenAt: previous,
    },
    data: { lastSeenAt: now },
  });
  if (won.count === 0) {
    await prisma.user.update({
      where: { id: userId },
      data: { lastSeenAt: now },
    });
    return;
  }

  const recentLogin = await prisma.userActivity.findFirst({
    where: {
      userId,
      kind: "LOGIN",
      createdAt: { gte: new Date(now.getTime() - 2 * 60_000) },
    },
    select: { id: true },
  });
  if (recentLogin) return;
  const prior = await prisma.userActivity.findFirst({
    where: { userId, kind: { in: ["ONLINE", "LOGIN"] } },
    select: { id: true },
  });
  await writeActivity(userId, "ONLINE", prior ? "Снова в сети" : "В сети");
}

export async function recordTimesheetOpen(userId: string) {
  await ensureActivitySchema();
  const since = new Date(Date.now() - TIMESHEET_OPEN_GAP_MS);
  const recent = await prisma.userActivity.findFirst({
    where: { userId, kind: "TIMESHEET_OPEN", createdAt: { gte: since } },
    select: { id: true },
  });
  if (recent) return;
  await writeActivity(userId, "TIMESHEET_OPEN", "Открыл табель");
}

export async function recordTimesheetRead(opts: {
  userId: string;
  title: string;
  wasUnseen: boolean;
  previousHash: string;
  brief: string;
  markedSeen: boolean;
  markedBrief: boolean;
}) {
  const row = timesheetReadLog(opts);
  if (!row) return;
  try {
    await ensureActivitySchema();
    await writeActivity(opts.userId, row.kind, row.summary);
  } catch (error) {
    console.error("timesheet read activity", error);
  }
}

type ActivityUser = { id: string; name: string; role: string };

function ownsQuote(
  quote: { ownerId: string; managerName: string; ownerName: string },
  user: ActivityUser,
) {
  if (quote.ownerId === user.id) return true;
  const name = user.name.trim();
  if (!name || !isQuoteOwnerRole(user.role)) return false;
  return quote.managerName.trim() === name || quote.ownerName.trim() === name;
}

export async function loadTimesheetAttention(users: ActivityUser[], now = new Date()) {
  const userIds = users.map((user) => user.id);
  const byUser = new Map<string, AttentionHit[]>();
  if (!userIds.length) return byUser;

  const names = users
    .filter((user) => isQuoteOwnerRole(user.role))
    .map((user) => user.name.trim())
    .filter(Boolean);

  const [assignments, tasks, closes, ownerNotes, managed] = await Promise.all([
    prisma.quoteAssignment.findMany({
      where: { userId: { in: userIds } },
      select: {
        userId: true,
        quoteId: true,
        timesheetSeenAt: true,
        briefSeenHash: true,
        quote: {
          select: {
            eventName: true,
            proposalNumber: true,
            brief: true,
            eventDate: true,
            date: true,
          },
        },
      },
    }),
    prisma.calendarEntryAssignee.findMany({
      where: { userId: { in: userIds }, entry: { kind: "TASK" } },
      select: {
        userId: true,
        timesheetSeenAt: true,
        briefSeenHash: true,
        entry: { select: { title: true, note: true, date: true } },
      },
    }),
    prisma.timesheetMonthClose.findMany({
      where: { userId: { in: userIds }, closedAt: { not: null } },
      select: { userId: true, periodYm: true },
    }),
    prisma.quoteOwnerTimesheet.findMany({
      where: { userId: { in: userIds } },
      select: { userId: true, quoteId: true, briefSeenHash: true },
    }),
    prisma.quote.findMany({
      where: {
        lifecycle: { in: [...ROSTER_LIFECYCLES] },
        OR: [
          { ownerId: { in: userIds } },
          ...(names.length
            ? [{ managerName: { in: names } }, { owner: { name: { in: names } } }]
            : []),
        ],
      },
      select: {
        id: true,
        ownerId: true,
        managerName: true,
        eventName: true,
        proposalNumber: true,
        brief: true,
        eventDate: true,
        date: true,
        owner: { select: { name: true } },
      },
    }),
  ]);

  const closed = new Set(closes.map((row) => `${row.userId}:${row.periodYm}`));
  const assigned = new Set<string>();
  const items: Parameters<typeof timesheetAttention>[0] = [];

  for (const row of assignments) {
    if (!row.userId) continue;
    assigned.add(`${row.userId}:${row.quoteId}`);
    const periodYm = quotePeriodYm(row.quote.eventDate, row.quote.date);
    items.push({
      userId: row.userId,
      title: timesheetItemTitle(row.quote.eventName, row.quote.proposalNumber),
      dayKey: quoteDayKey(row.quote.eventDate, row.quote.date),
      locked: Boolean(periodYm && closed.has(`${row.userId}:${periodYm}`)),
      seen: Boolean(row.timesheetSeenAt),
      brief: row.quote.brief ?? "",
      briefSeenHash: row.briefSeenHash ?? "",
    });
  }

  for (const row of tasks) {
    const periodYm = calendarDayYm(row.entry.date);
    items.push({
      userId: row.userId,
      title: row.entry.title.trim() || "Задача",
      dayKey: irkutskDayKey(row.entry.date),
      locked: Boolean(periodYm && closed.has(`${row.userId}:${periodYm}`)),
      seen: Boolean(row.timesheetSeenAt),
      brief: row.entry.note ?? "",
      briefSeenHash: row.briefSeenHash ?? "",
    });
  }

  const briefByOwner = new Map(
    ownerNotes.map((row) => [`${row.userId}:${row.quoteId}`, row.briefSeenHash]),
  );
  for (const quote of managed) {
    const card = {
      ownerId: quote.ownerId,
      managerName: quote.managerName,
      ownerName: quote.owner.name,
    };
    for (const user of users) {
      if (!ownsQuote(card, user)) continue;
      if (assigned.has(`${user.id}:${quote.id}`)) continue;
      const periodYm = quotePeriodYm(quote.eventDate, quote.date);
      items.push({
        userId: user.id,
        title: timesheetItemTitle(quote.eventName, quote.proposalNumber),
        dayKey: quoteDayKey(quote.eventDate, quote.date),
        locked: Boolean(periodYm && closed.has(`${user.id}:${periodYm}`)),
        seen: true,
        brief: quote.brief ?? "",
        briefSeenHash: briefByOwner.get(`${user.id}:${quote.id}`) ?? "",
      });
    }
  }

  for (const hit of timesheetAttention(items, irkutskDayKey(now))) {
    const list = byUser.get(hit.userId) ?? [];
    list.push(hit);
    byUser.set(hit.userId, list);
  }
  return byUser;
}

export async function loadUserActivityBoard() {
  await ensureActivitySchema();
  const now = new Date();
  const users = await prisma.user.findMany({
    where: { active: true },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      lastSeenAt: true,
      lastLoginAt: true,
    },
    orderBy: { name: "asc" },
  });
  const ids = users.map((user) => user.id);
  const [attention, timesheetTouches, events] = await Promise.all([
    loadTimesheetAttention(users, now),
    ids.length
      ? prisma.userActivity.groupBy({
          by: ["userId"],
          where: {
            userId: { in: ids },
            kind: { in: ["TIMESHEET_OPEN", "BRIEF_READ", "SHIFT_SEEN"] },
          },
          _max: { createdAt: true },
        })
      : Promise.resolve([]),
    prisma.userActivity.findMany({
      orderBy: { createdAt: "desc" },
      take: 150,
      select: {
        id: true,
        userId: true,
        kind: true,
        summary: true,
        createdAt: true,
        user: { select: { name: true } },
      },
    }),
  ]);
  const timesheetAt = new Map(
    timesheetTouches.map((row) => [row.userId, row._max.createdAt]),
  );
  return {
    now: now.toISOString(),
    users: users.map((user) => {
      const hits = attention.get(user.id) ?? [];
      const briefs = hits.filter((hit) => hit.reason === "brief").map((hit) => hit.title);
      const shifts = hits.filter((hit) => hit.reason === "shift").map((hit) => hit.title);
      const touch = timesheetAt.get(user.id) ?? null;
      return {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        lastSeenAt: user.lastSeenAt?.toISOString() ?? null,
        lastLoginAt: user.lastLoginAt?.toISOString() ?? null,
        lastTimesheetAt: touch ? touch.toISOString() : null,
        unreadBriefs: briefs,
        unreadShifts: shifts,
      };
    }),
    events: events.map((event) => ({
      id: event.id,
      userId: event.userId,
      userName: event.user.name,
      kind: event.kind,
      summary: event.summary,
      createdAt: event.createdAt.toISOString(),
    })),
  };
}
