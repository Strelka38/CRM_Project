import { NextRequest, NextResponse } from "next/server";
import { ensureQuoteSchemaColumns } from "@/lib/ensure-schema";
import { listEventChatsForUser } from "@/lib/event-chat-list";
import { requireSession } from "@/lib/session";

export async function GET(req: NextRequest) {
  try {
    const session = await requireSession();
    await ensureQuoteSchemaColumns();
    const url = new URL(req.url);
    const data = await listEventChatsForUser(
      session.user.id,
      {
        quoteId: url.searchParams.get("quote"),
        entryId: url.searchParams.get("task"),
      },
      url.searchParams.get("archive") === "1" ? "archive" : "inbox",
    );
    return NextResponse.json(data);
  } catch (e) {
    if (e instanceof Response) return e;
    console.error("GET /api/chats", e);
    return NextResponse.json({ error: "Не удалось загрузить чаты" }, { status: 500 });
  }
}
