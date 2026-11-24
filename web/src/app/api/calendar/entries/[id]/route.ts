import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { parseEventDate } from "@/lib/dates";
import {
  CALENDAR_ENTRY_INCLUDE,
  canCompleteTask,
  canMutateEntry,
  entrySpanUtc,
  localFromUtcDate,
  serializeCalendarEntry,
} from "@/lib/calendar-entries";
import { clearOpenTaskNotifications } from "@/lib/notifications";
import { notifyTelegramTaskAssigned } from "@/lib/telegram-notify";
import { keepAssigneeTimesheet } from "@/lib/task-timesheet";
import { requireSession } from "@/lib/session";

type Ctx = { params: Promise<{ id: string }> };

const lineSchema = z.object({
  catalogItemId: z.string().min(1),
  qty: z.number().positive(),
});

const patchSchema = z.object({
  date: z.string().optional(),
  durationDays: z.number().int().positive().optional(),
  title: z.string().optional(),
  note: z.string().optional(),
  startTime: z.string().nullable().optional(),
  endTime: z.string().nullable().optional(),
  responsibleUserId: z.string().nullable().optional(),
  clientId: z.string().nullable().optional(),
  assigneeIds: z.array(z.string().min(1)).optional(),
  lines: z.array(lineSchema).optional(),
  completed: z.boolean().optional(),
});

export async function GET(_req: NextRequest, ctx: Ctx) {
  try {
    await requireSession();
    const { id } = await ctx.params;
    const entry = await prisma.calendarEntry.findUnique({
      where: { id },
      include: CALENDAR_ENTRY_INCLUDE,
    });
    if (!entry) {
      return NextResponse.json({ error: "Не найдено" }, { status: 404 });
    }
    return NextResponse.json(serializeCalendarEntry(entry));
  } catch (e) {
    if (e instanceof Response) return e;
    console.error("GET /api/calendar/entries/[id]", e);
    return NextResponse.json(
      { error: "Не удалось загрузить запись" },
      { status: 500 },
    );
  }
}

export async function PATCH(req: NextRequest, ctx: Ctx) {
  try {
    const session = await requireSession();
    const { id } = await ctx.params;
    const existing = await prisma.calendarEntry.findUnique({
      where: { id },
      select: {
        id: true,
        kind: true,
        date: true,
        durationDays: true,
        createdById: true,
        assignees: { select: { userId: true } },
      },
    });
    if (!existing) {
      return NextResponse.json({ error: "Не найдено" }, { status: 404 });
    }

    const body = patchSchema.parse(await req.json());
    const keys = Object.keys(body);
    const onlyComplete = keys.length === 1 && body.completed !== undefined;

    if (onlyComplete) {
      if (existing.kind !== "TASK") {
        return NextResponse.json({ error: "Это не задача" }, { status: 400 });
      }
      if (
        !canCompleteTask({
          role: session.user.role,
          userId: session.user.id,
          createdById: existing.createdById,
          assigneeIds: existing.assignees.map((a) => a.userId),
        })
      ) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      const completed = body.completed === true;
      await prisma.calendarEntry.update({
        where: { id },
        data: completed
          ? { completedAt: new Date(), completedById: session.user.id }
          : { completedAt: null, completedById: null },
      });
      if (completed) await clearOpenTaskNotifications(id);
      const entry = await prisma.calendarEntry.findUnique({
        where: { id },
        include: CALENDAR_ENTRY_INCLUDE,
      });
      return NextResponse.json(serializeCalendarEntry(entry!));
    }

    if (
      !canMutateEntry(
        session.user.role,
        existing.createdById,
        session.user.id,
        existing.kind,
      )
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    let nextSpan:
      | { date: Date; endDate: Date; durationDays: number }
      | undefined;
    if (body.date !== undefined || body.durationDays !== undefined) {
      const parsed =
        body.date !== undefined
          ? parseEventDate(body.date)
          : localFromUtcDate(existing.date);
      if (!parsed) {
        return NextResponse.json(
          { error: "Некорректная дата" },
          { status: 400 },
        );
      }
      nextSpan = entrySpanUtc(
        parsed,
        existing.kind === "DAY_OFF"
          ? (body.durationDays ?? existing.durationDays)
          : 1,
      );
    }

    if (existing.kind === "RENTAL") {
      if (body.responsibleUserId === null) {
        return NextResponse.json(
          { error: "Укажите ответственного за выдачу" },
          { status: 400 },
        );
      }
      if (body.lines && body.lines.length === 0) {
        return NextResponse.json(
          { error: "Добавьте позиции оборудования" },
          { status: 400 },
        );
      }
      if (body.clientId) {
        const client = await prisma.client.findUnique({
          where: { id: body.clientId },
          select: { id: true },
        });
        if (!client) {
          return NextResponse.json(
            { error: "Клиент не найден" },
            { status: 400 },
          );
        }
      }
    }

    if (existing.kind === "TASK") {
      if (body.title !== undefined && !body.title.trim()) {
        return NextResponse.json(
          { error: "Укажите задачу" },
          { status: 400 },
        );
      }
      if (body.assigneeIds && body.assigneeIds.length === 0) {
        return NextResponse.json(
          { error: "Назначьте хотя бы одного сотрудника" },
          { status: 400 },
        );
      }
    }

    if (existing.kind === "DAY_OFF") {
      if (body.assigneeIds && body.assigneeIds.length === 0) {
        return NextResponse.json(
          { error: "Укажите сотрудника" },
          { status: 400 },
        );
      }
    }

    await prisma.$transaction(async (tx) => {
      if (body.assigneeIds && (existing.kind === "TASK" || existing.kind === "DAY_OFF")) {
        const prev = await tx.calendarEntryAssignee.findMany({ where: { entryId: id } });
        const byUser = new Map(prev.map((row) => [row.userId, row]));
        const unique = [...new Set(body.assigneeIds)];
        await tx.calendarEntryAssignee.deleteMany({ where: { entryId: id } });
        if (unique.length > 0) {
          await tx.calendarEntryAssignee.createMany({
            data: unique.map((userId) => ({
              entryId: id,
              userId,
              ...keepAssigneeTimesheet(byUser.get(userId)),
            })),
          });
        }
      }
      if (body.lines && existing.kind === "RENTAL") {
        await tx.calendarEntryLine.deleteMany({ where: { entryId: id } });
        await tx.calendarEntryLine.createMany({
          data: body.lines.map((l) => ({
            entryId: id,
            catalogItemId: l.catalogItemId,
            qty: l.qty,
          })),
        });
      }

      await tx.calendarEntry.update({
        where: { id },
        data: {
          ...(nextSpan
            ? {
                date: nextSpan.date,
                endDate: nextSpan.endDate,
                durationDays: nextSpan.durationDays,
              }
            : {}),
          ...(body.title !== undefined ? { title: body.title.trim() } : {}),
          ...(body.note !== undefined ? { note: body.note.trim() } : {}),
          ...(existing.kind === "DAY_OFF"
            ? { startTime: null, endTime: null }
            : {}),
          ...(existing.kind === "RENTAL" && body.responsibleUserId !== undefined
            ? { responsibleUserId: body.responsibleUserId }
            : {}),
          ...(existing.kind === "RENTAL" && body.clientId !== undefined
            ? { clientId: body.clientId }
            : {}),
        },
      });
    });

    const entry = await prisma.calendarEntry.findUnique({
      where: { id },
      include: CALENDAR_ENTRY_INCLUDE,
    });
    if (existing.kind === "TASK" && body.assigneeIds && entry) {
      const prev = new Set(existing.assignees.map((row) => row.userId));
      const added = [...new Set(body.assigneeIds)].filter((userId) => !prev.has(userId));
      await notifyTelegramTaskAssigned({
        userIds: added,
        title: entry.title,
        date: entry.date,
        note: entry.note,
        exceptUserId: session.user.id,
      });
    }
    return NextResponse.json(serializeCalendarEntry(entry!));
  } catch (e) {
    if (e instanceof Response) return e;
    if (e instanceof z.ZodError) {
      return NextResponse.json({ error: e.flatten() }, { status: 400 });
    }
    console.error("PATCH /api/calendar/entries/[id]", e);
    return NextResponse.json(
      { error: "Не удалось обновить запись" },
      { status: 500 },
    );
  }
}

export async function DELETE(_req: NextRequest, ctx: Ctx) {
  try {
    const session = await requireSession();
    const { id } = await ctx.params;
    const existing = await prisma.calendarEntry.findUnique({
      where: { id },
      select: { id: true, kind: true, createdById: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "Не найдено" }, { status: 404 });
    }
    if (
      !canMutateEntry(
        session.user.role,
        existing.createdById,
        session.user.id,
        existing.kind,
      )
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    await prisma.calendarEntry.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof Response) return e;
    console.error("DELETE /api/calendar/entries/[id]", e);
    return NextResponse.json(
      { error: "Не удалось удалить запись" },
      { status: 500 },
    );
  }
}
