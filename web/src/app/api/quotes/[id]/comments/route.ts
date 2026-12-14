import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import {
  chatAuthor,
  chatCommentSelect,
  listEventChat,
  readIncomingChat,
  serializeChatMessage,
} from "@/lib/event-chat-io";
import { notifyWorkersOfChatMessage } from "@/lib/notifications";
import { canAccessQuote } from "@/lib/quote-access";
import { requireSession } from "@/lib/session";
import { ensureQuoteSchemaColumns } from "@/lib/ensure-schema";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await requireSession();
    await ensureQuoteSchemaColumns();
    const { id } = await params;
    const ok = await canAccessQuote(id, session.user.id, session.user.role, session.permissions);
    if (!ok) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    const chat = await listEventChat(id, (row) => row.author?.id === session.user.id);
    if (!chat) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const quote = await prisma.quote.findUnique({
      where: { id },
      select: { eventName: true, client: true },
    });
    return NextResponse.json({
      ...chat,
      title: quote?.eventName.trim() || quote?.client.trim() || "Мероприятие",
    });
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
    const ok = await canAccessQuote(id, session.user.id, session.user.role, session.permissions);
    if (!ok) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const incoming = await readIncomingChat(req, id);
    if (!incoming.ok) {
      return NextResponse.json({ error: incoming.error }, { status: incoming.status });
    }

    const comment = await prisma.quoteComment.create({
      data: {
        quoteId: id,
        authorId: session.user.id,
        body: incoming.body,
        imagePath: incoming.imagePath,
        imageMime: incoming.imageMime,
        imageName: incoming.imageName,
      },
      select: chatCommentSelect,
    });

    await notifyWorkersOfChatMessage({
      quoteId: id,
      authorId: session.user.id,
      authorName: chatAuthor(comment).name,
      message: incoming.body || (incoming.imageName ? `Файл ${incoming.imageName}` : "Файл"),
    });

    return NextResponse.json(
      serializeChatMessage(comment, true),
      { status: 201 },
    );
  } catch (e) {
    if (e instanceof Response) return e;
    if (e instanceof z.ZodError) {
      return NextResponse.json({ error: "Пустое сообщение" }, { status: 400 });
    }
    console.error("POST /api/quotes/[id]/comments", e);
    return NextResponse.json(
      { error: "Не удалось отправить сообщение" },
      { status: 500 },
    );
  }
}
