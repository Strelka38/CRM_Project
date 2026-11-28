import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import {
  isCatalogOwnerValue,
  quoteCalendarCompanies,
  type CatalogOwnerValue,
} from "@/lib/catalog-owner";
import type { LifecycleStatus } from "@/lib/lifecycle";
import {
  isLifecycleStatus,
  type EventChatRow,
} from "@/lib/event-chat-inbox";

type LastMessage = {
  key: string;
  body: string;
  imageName: string | null;
  createdAt: Date;
};

function previewOf(body: string, imageName: string | null, hasMessage: boolean) {
  const text = body.trim().replace(/\s+/g, " ");
  if (text) return text.length > 140 ? `${text.slice(0, 139)}…` : text;
  if (!hasMessage) return "Нет сообщений";
  return imageName?.trim() || "Файл";
}

async function lastByQuote(ids: string[]): Promise<Map<string, LastMessage>> {
  const map = new Map<string, LastMessage>();
  if (ids.length === 0) return map;
  const rows = await prisma.$queryRaw<
    Array<{ quoteId: string; body: string; imageName: string | null; createdAt: Date }>
  >`
    SELECT DISTINCT ON ("quoteId") "quoteId", "body", "imageName", "createdAt"
    FROM "QuoteComment"
    WHERE "quoteId" IN (${Prisma.join(ids)})
    ORDER BY "quoteId", "createdAt" DESC
  `;
  for (const row of rows) {
    map.set(row.quoteId, {
      key: row.quoteId,
      body: row.body,
      imageName: row.imageName,
      createdAt: row.createdAt,
    });
  }
  return map;
}

async function lastByEntry(ids: string[]): Promise<Map<string, LastMessage>> {
  const map = new Map<string, LastMessage>();
  if (ids.length === 0) return map;
  const rows = await prisma.$queryRaw<
    Array<{
      calendarEntryId: string;
      body: string;
      imageName: string | null;
      createdAt: Date;
    }>
  >`
    SELECT DISTINCT ON ("calendarEntryId") "calendarEntryId", "body", "imageName", "createdAt"
    FROM "QuoteComment"
    WHERE "calendarEntryId" IN (${Prisma.join(ids)})
    ORDER BY "calendarEntryId", "createdAt" DESC
  `;
  for (const row of rows) {
    map.set(row.calendarEntryId, {
      key: row.calendarEntryId,
      body: row.body,
      imageName: row.imageName,
      createdAt: row.createdAt,
    });
  }
  return map;
}

function ownersOf(values: readonly string[] | null | undefined): CatalogOwnerValue[] {
  return (values ?? []).filter(isCatalogOwnerValue);
}

export async function listEventChatsForUser(
  userId: string,
  focus?: { quoteId?: string | null; entryId?: string | null },
  scope: "inbox" | "archive" = "inbox",
): Promise<{
  chats: EventChatRow[];
  focus: { id: string; kind: "quote" | "task"; title: string } | null;
}> {
  const [assignments, authored, owned, taskAssignments, taskAuthored, taskLed] =
    await Promise.all([
      prisma.quoteAssignment.findMany({
        where: { userId },
        select: { quoteId: true },
        distinct: ["quoteId"],
      }),
      prisma.quoteComment.findMany({
        where: { authorId: userId, quoteId: { not: null } },
        select: { quoteId: true },
        distinct: ["quoteId"],
      }),
      prisma.quote.findMany({
        where: {
          ownerId: userId,
          OR: [{ assignments: { some: {} } }, { comments: { some: {} } }],
        },
        select: { id: true },
      }),
      prisma.calendarEntryAssignee.findMany({
        where: { userId, entry: { kind: "TASK" } },
        select: { entryId: true },
      }),
      prisma.quoteComment.findMany({
        where: { authorId: userId, calendarEntryId: { not: null } },
        select: { calendarEntryId: true },
        distinct: ["calendarEntryId"],
      }),
      prisma.calendarEntry.findMany({
        where: {
          kind: "TASK",
          createdById: userId,
          OR: [{ assignees: { some: {} } }, { comments: { some: {} } }],
        },
        select: { id: true },
      }),
    ]);

  const quoteIdsAll = [
    ...new Set(
      [
        ...assignments.map((row) => row.quoteId),
        ...authored.map((row) => row.quoteId),
        ...owned.map((row) => row.id),
      ].filter((id): id is string => Boolean(id)),
    ),
  ];
  const archivedRows = await prisma.eventChatArchive.findMany({
    where: { userId },
    select: { quoteId: true },
  });
  const hidden = new Set(archivedRows.map((row) => row.quoteId));
  const quoteIds =
    scope === "archive"
      ? [...hidden]
      : quoteIdsAll.filter((id) => !hidden.has(id));
  const entryIds = scope === "archive" ? [] : [
    ...new Set(
      [
        ...taskAssignments.map((row) => row.entryId),
        ...taskAuthored.map((row) => row.calendarEntryId),
        ...taskLed.map((row) => row.id),
      ].filter((id): id is string => Boolean(id)),
    ),
  ];

  const [quotes, entries, quoteLast, entryLast, quoteUnread, entryUnread] =
    await Promise.all([
      quoteIds.length
        ? prisma.quote.findMany({
            where: { id: { in: quoteIds } },
            select: {
              id: true,
              eventName: true,
              client: true,
              lifecycle: true,
              paid: true,
              calendarOwners: true,
              updatedAt: true,
              owner: { select: { owners: true } },
            },
          })
        : Promise.resolve([]),
      entryIds.length
        ? prisma.calendarEntry.findMany({
            where: { id: { in: entryIds }, kind: "TASK" },
            select: { id: true, title: true, updatedAt: true },
          })
        : Promise.resolve([]),
      lastByQuote(quoteIds),
      lastByEntry(entryIds),
      quoteIds.length
        ? prisma.notification.groupBy({
            by: ["quoteId"],
            where: {
              userId,
              read: false,
              type: "CHAT_MESSAGE",
              quoteId: { in: quoteIds },
            },
            _count: { _all: true },
          })
        : Promise.resolve([]),
      entryIds.length
        ? prisma.notification.groupBy({
            by: ["calendarEntryId"],
            where: {
              userId,
              read: false,
              type: "CHAT_MESSAGE",
              calendarEntryId: { in: entryIds },
            },
            _count: { _all: true },
          })
        : Promise.resolve([]),
    ]);

  const quoteUnreadMap = new Map<string, number>();
  for (const row of quoteUnread) {
    if (row.quoteId) quoteUnreadMap.set(row.quoteId, row._count._all);
  }
  const entryUnreadMap = new Map<string, number>();
  for (const row of entryUnread) {
    if (row.calendarEntryId) entryUnreadMap.set(row.calendarEntryId, row._count._all);
  }

  const chats: EventChatRow[] = [];
  for (const quote of quotes) {
    const last = quoteLast.get(quote.id);
    if (!last) continue;
    const lifecycle: LifecycleStatus = isLifecycleStatus(quote.lifecycle)
      ? quote.lifecycle
      : "CALCULATED";
    const at = last.createdAt;
    chats.push({
      id: quote.id,
      kind: "quote",
      title: quote.eventName.trim() || quote.client.trim() || "Мероприятие",
      preview: previewOf(last.body, last.imageName, true),
      at: at.toISOString(),
      unread: quoteUnreadMap.get(quote.id) ?? 0,
      companies: quoteCalendarCompanies(
        ownersOf(quote.calendarOwners),
        ownersOf(quote.owner.owners),
      ),
      lifecycle,
      paid: quote.paid,
    });
  }
  for (const entry of entries) {
    const last = entryLast.get(entry.id);
    if (!last) continue;
    const at = last.createdAt;
    chats.push({
      id: entry.id,
      kind: "task",
      title: entry.title.trim() || "Задача",
      preview: previewOf(last.body, last.imageName, true),
      at: at.toISOString(),
      unread: entryUnreadMap.get(entry.id) ?? 0,
      companies: [],
      lifecycle: "CONFIRMED",
      paid: false,
    });
  }

  chats.sort((a, b) => {
    const ta = a.at ? Date.parse(a.at) : 0;
    const tb = b.at ? Date.parse(b.at) : 0;
    if (tb !== ta) return tb - ta;
    return a.title.localeCompare(b.title, "ru");
  });

  const opened = await resolveFocus(focus);
  return { chats, focus: opened };
}

async function resolveFocus(focus?: {
  quoteId?: string | null;
  entryId?: string | null;
}): Promise<{ id: string; kind: "quote" | "task"; title: string } | null> {
  const quoteId = focus?.quoteId?.trim() || "";
  const entryId = focus?.entryId?.trim() || "";
  if (quoteId) {
    const quote = await prisma.quote.findUnique({
      where: { id: quoteId },
      select: { id: true, eventName: true, client: true },
    });
    if (!quote) return null;
    return {
      id: quote.id,
      kind: "quote",
      title: quote.eventName.trim() || quote.client.trim() || "Мероприятие",
    };
  }
  if (!entryId) return null;
  const entry = await prisma.calendarEntry.findUnique({
    where: { id: entryId },
    select: { id: true, kind: true, title: true },
  });
  if (!entry || entry.kind !== "TASK") return null;
  return {
    id: entry.id,
    kind: "task",
    title: entry.title.trim() || "Задача",
  };
}

export async function archiveCancelledChat(userId: string, quoteId: string) {
  const quote = await prisma.quote.findUnique({
    where: { id: quoteId },
    select: { id: true, lifecycle: true, ownerId: true },
  });
  if (!quote || quote.lifecycle !== "CANCELLED") {
    return { ok: false as const, status: 400, error: "В архив уходят только отменённые мероприятия" };
  }
  const [message, assigned, authored] = await Promise.all([
    prisma.quoteComment.findFirst({ where: { quoteId }, select: { id: true } }),
    prisma.quoteAssignment.findFirst({ where: { quoteId, userId }, select: { id: true } }),
    prisma.quoteComment.findFirst({ where: { quoteId, authorId: userId }, select: { id: true } }),
  ]);
  if (!message) {
    return { ok: false as const, status: 404, error: "В чате нет сообщений" };
  }
  const visible = quote.ownerId === userId || Boolean(assigned) || Boolean(authored);
  if (!visible) {
    return { ok: false as const, status: 404, error: "Чат не ваш" };
  }
  await prisma.eventChatArchive.upsert({
    where: { userId_quoteId: { userId, quoteId } },
    create: { userId, quoteId },
    update: {},
  });
  return { ok: true as const };
}

export async function restoreArchivedChat(userId: string, quoteId: string) {
  await prisma.eventChatArchive.deleteMany({ where: { userId, quoteId } });
  return { ok: true as const };
}
