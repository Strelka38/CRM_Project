import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requestOrigin } from "@/lib/email-confirm";
import { isAdmin } from "@/lib/roles";
import { requireSession } from "@/lib/session";
import {
  startTelegramLink,
  syncTelegramLink,
  unlinkTelegram,
} from "@/lib/telegram-link";

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("start") }),
  z.object({ action: z.literal("sync") }),
  z.object({ action: z.literal("unlink") }),
]);

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await requireSession();
    const { id } = await params;
    const body = schema.parse(await req.json());
    const self = session.user.id === id;
    if (body.action !== "unlink" && !self) {
      return NextResponse.json({ error: "Привязать Telegram можно только в своём профиле" }, { status: 403 });
    }
    if (body.action === "unlink" && !self && !isAdmin(session.user.role)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const user = await prisma.user.findUnique({ where: { id }, select: { id: true } });
    if (!user) return NextResponse.json({ error: "Сотрудник не найден" }, { status: 404 });

    const state =
      body.action === "start"
        ? await startTelegramLink(id, requestOrigin(req))
        : body.action === "sync"
          ? await syncTelegramLink(id)
          : await unlinkTelegram(id);
    return NextResponse.json(state);
  } catch (e) {
    if (e instanceof Response) return e;
    if (e instanceof z.ZodError) {
      return NextResponse.json({ error: "Некорректный запрос" }, { status: 400 });
    }
    const message = e instanceof Error ? e.message : "Не удалось привязать Telegram";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
