import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { ensureQuoteSchemaColumns } from "@/lib/ensure-schema";
import { requireSession } from "@/lib/session";

const bodySchema = z
  .object({
    quoteId: z.string().trim().min(1).optional(),
    entryId: z.string().trim().min(1).optional(),
  })
  .refine((row) => Boolean(row.quoteId || row.entryId), {
    message: "Нет чата",
  });

export async function POST(req: NextRequest) {
  try {
    const session = await requireSession();
    await ensureQuoteSchemaColumns();
    const body = bodySchema.parse(await req.json());
    await prisma.notification.updateMany({
      where: {
        userId: session.user.id,
        read: false,
        type: "CHAT_MESSAGE",
        ...(body.quoteId
          ? { quoteId: body.quoteId }
          : { calendarEntryId: body.entryId }),
      },
      data: { read: true },
    });
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof Response) return e;
    if (e instanceof z.ZodError) {
      return NextResponse.json({ error: "Нет чата" }, { status: 400 });
    }
    console.error("POST /api/chats/seen", e);
    return NextResponse.json({ error: "Не удалось отметить" }, { status: 500 });
  }
}
