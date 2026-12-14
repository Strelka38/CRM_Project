import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { createQuoteFromStructure } from "@/lib/quote-clone";
import { withContentRevisionBump } from "@/lib/quote-content-revision";
import { parseEventDate } from "@/lib/dates";
import { ensureQuoteSchemaColumns } from "@/lib/ensure-schema";
import { requireManager } from "@/lib/session";

function ruDate(date: Date): string {
  const day = String(date.getUTCDate()).padStart(2, "0");
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${day}.${month}.${date.getUTCFullYear()}`;
}

function spanDays(start: Date, end: Date | null): number {
  if (!end) return 1;
  const from = Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate());
  const to = Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate());
  return Math.max(1, Math.round((to - from) / 86_400_000) + 1);
}

export async function PATCH(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  const session = await requireManager();
  await ensureQuoteSchemaColumns();
  const { id } = await ctx.params;
  const body = (await req.json()) as {
    seen?: boolean;
    clearContact?: boolean;
    linkEntryId?: string;
    kind?: "task" | "project";
    assigneeId?: string;
  };
  const request = await prisma.quoteRequest.findUnique({
    where: { id },
    include: {
      clientAccount: {
        select: {
          clientId: true,
          phone: true,
          client: { select: { id: true, companyName: true, phone: true } },
        },
      },
    },
  });
  if (!request) return NextResponse.json({ error: "Заявка не найдена" }, { status: 404 });
  const linked = request.clientAccount?.client ?? null;

  if (body.seen) {
    await prisma.quoteRequest.update({
      where: { id },
      data: { seenAt: request.seenAt ?? new Date() },
    });
    return NextResponse.json({ ok: true });
  }

  if (body.clearContact) {
    await prisma.quoteRequest.update({
      where: { id },
      data: { contact: "" },
    });
    return NextResponse.json({ ok: true });
  }

  if (body.linkEntryId?.trim()) {
    const entry = await prisma.calendarEntry.findUnique({
      where: { id: body.linkEntryId.trim() },
      select: { id: true },
    });
    if (!entry) {
      return NextResponse.json({ error: "Задача не найдена" }, { status: 404 });
    }
    if (linked?.id) {
      await prisma.calendarEntry.update({
        where: { id: entry.id },
        data: { clientId: linked.id },
      });
    }
    await prisma.quoteRequest.update({
      where: { id },
      data: { calendarEntryId: entry.id, seenAt: request.seenAt ?? new Date() },
    });
    return NextResponse.json({ calendarEntryId: entry.id });
  }

  if (!request.eventDate) {
    return NextResponse.json({ error: "У заявки нет даты" }, { status: 400 });
  }
  const assigneeId = body.assigneeId?.trim() || null;

  const title =
    request.eventWhen.trim() ||
    request.body.split("\n")[0]?.slice(0, 120) ||
    "Заявка";
  const end =
    request.eventEndDate && request.eventEndDate >= request.eventDate
      ? request.eventEndDate
      : request.eventDate;
  const days = spanDays(request.eventDate, end);

  if (body.kind === "task") {
    const entry = await prisma.calendarEntry.create({
      data: {
        kind: "TASK",
        date: request.eventDate,
        endDate: end,
        durationDays: days,
        title: title.slice(0, 120),
        note: request.body,
        createdById: session.user.id,
        responsibleUserId: assigneeId,
        clientId: linked?.id ?? null,
      },
    });
    await prisma.quoteRequest.update({
      where: { id },
      data: { calendarEntryId: entry.id, seenAt: new Date() },
    });
    return NextResponse.json({ calendarEntryId: entry.id });
  }

  if (body.kind === "project") {
    const date = ruDate(request.eventDate);
    const quote = await createQuoteFromStructure({
      ownerId: assigneeId || session.user.id,
      managerName: session.user.name || "",
      date,
      durationDays: days,
      eventName: title.slice(0, 120),
      client: linked?.companyName || "",
      clientId: linked?.id ?? null,
      requestContact: request.contact || linked?.phone || request.clientAccount?.phone || "",
      structure: { zones: [{ name: "Зона 1", sortOrder: 0 }], blocks: [] },
    });
    await prisma.quote.update({
      where: { id: quote.id },
      data: withContentRevisionBump({
        clientBrief: request.body.slice(0, 8000),
        eventDate: parseEventDate(date) ?? request.eventDate,
      }),
    });
    await prisma.quoteRequest.update({
      where: { id },
      data: { quoteId: quote.id, seenAt: new Date() },
    });
    return NextResponse.json({ quoteId: quote.id });
  }

  return NextResponse.json({ error: "Неизвестное действие" }, { status: 400 });
}
