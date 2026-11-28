import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { clientOwnsQuote } from "@/lib/client-quote";
import { ensureQuoteSchemaColumns } from "@/lib/ensure-schema";
import {
  chatCommentSelect,
  listEventChat,
  readIncomingChat,
  serializeChatMessage,
} from "@/lib/event-chat-io";
import { notifyTeamOfClientChat } from "@/lib/notifications";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  await ensureQuoteSchemaColumns();
  const { id } = await params;
  const access = await clientOwnsQuote(id);
  if (!access?.eventChat) {
    return NextResponse.json({ error: "Нет доступа" }, { status: 404 });
  }
  const chat = await listEventChat(id, (row) => row.clientAccount?.id === access.account.id);
  if (!chat) return NextResponse.json({ error: "Нет доступа" }, { status: 404 });
  return NextResponse.json(chat);
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    await ensureQuoteSchemaColumns();
    const { id } = await params;
    const access = await clientOwnsQuote(id);
    if (!access?.eventChat) {
      return NextResponse.json({ error: "Нет доступа" }, { status: 404 });
    }

    const incoming = await readIncomingChat(req, id);
    if (!incoming.ok) {
      return NextResponse.json({ error: incoming.error }, { status: incoming.status });
    }

    const comment = await prisma.quoteComment.create({
      data: {
        quoteId: id,
        clientAccountId: access.account.id,
        body: incoming.body,
        imagePath: incoming.imagePath,
        imageMime: incoming.imageMime,
        imageName: incoming.imageName,
      },
      select: chatCommentSelect,
    });

    const authorName = access.account.name.trim() || access.account.email || "Клиент";
    await notifyTeamOfClientChat({
      quoteId: id,
      authorName,
      message: incoming.body || (incoming.imageName ? `Файл ${incoming.imageName}` : "Файл"),
    });

    return NextResponse.json(serializeChatMessage(comment, true), { status: 201 });
  } catch (e) {
    if (e instanceof z.ZodError) {
      return NextResponse.json({ error: "Пустое сообщение" }, { status: 400 });
    }
    console.error("POST /api/client/quotes/[id]/comments", e);
    return NextResponse.json({ error: "Не удалось отправить" }, { status: 500 });
  }
}
