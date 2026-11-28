import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { ensureQuoteSchemaColumns } from "@/lib/ensure-schema";
import {
  chatAuthor,
  chatCommentSelect,
  listEntryChat,
  readIncomingEntryChat,
  serializeChatMessage,
} from "@/lib/event-chat-io";
import { notifyTaskChatMessage } from "@/lib/notifications";
import { requireSession } from "@/lib/session";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await requireSession();
    await ensureQuoteSchemaColumns();
    const { id } = await params;
    const chat = await listEntryChat(id, (row) => row.author?.id === session.user.id);
    if (!chat) return NextResponse.json({ error: "Задача не найдена" }, { status: 404 });
    return NextResponse.json(chat);
  } catch (e) {
    if (e instanceof Response) return e;
    throw e;
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await requireSession();
    await ensureQuoteSchemaColumns();
    const { id } = await params;
    const incoming = await readIncomingEntryChat(req, id);
    if (!incoming.ok) {
      return NextResponse.json({ error: incoming.error }, { status: incoming.status });
    }

    const comment = await prisma.quoteComment.create({
      data: {
        calendarEntryId: id,
        authorId: session.user.id,
        body: incoming.body,
        imagePath: incoming.imagePath,
        imageMime: incoming.imageMime,
        imageName: incoming.imageName,
      },
      select: chatCommentSelect,
    });

    await notifyTaskChatMessage({
      entryId: id,
      authorId: session.user.id,
      authorName: chatAuthor(comment).name,
      message: incoming.body || (incoming.imageName ? `Файл ${incoming.imageName}` : "Файл"),
    });

    return NextResponse.json(serializeChatMessage(comment, true), { status: 201 });
  } catch (e) {
    if (e instanceof Response) return e;
    if (e instanceof z.ZodError) {
      return NextResponse.json({ error: "Пустое сообщение" }, { status: 400 });
    }
    console.error("POST /api/calendar/entries/[id]/comments", e);
    return NextResponse.json({ error: "Не удалось отправить сообщение" }, { status: 500 });
  }
}
