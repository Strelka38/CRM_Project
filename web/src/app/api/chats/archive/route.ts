import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { archiveCancelledChat, restoreArchivedChat } from "@/lib/event-chat-list";
import { ensureQuoteSchemaColumns } from "@/lib/ensure-schema";
import { requireSession } from "@/lib/session";

const bodySchema = z.object({
  quoteId: z.string().trim().min(1),
  action: z.enum(["archive", "restore"]),
});

export async function POST(req: NextRequest) {
  try {
    const session = await requireSession();
    await ensureQuoteSchemaColumns();
    const body = bodySchema.parse(await req.json());
    const result =
      body.action === "restore"
        ? await restoreArchivedChat(session.user.id, body.quoteId)
        : await archiveCancelledChat(session.user.id, body.quoteId);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof Response) return e;
    if (e instanceof z.ZodError) {
      return NextResponse.json({ error: "Нет чата" }, { status: 400 });
    }
    console.error("POST /api/chats/archive", e);
    return NextResponse.json({ error: "Не удалось убрать чат" }, { status: 500 });
  }
}
