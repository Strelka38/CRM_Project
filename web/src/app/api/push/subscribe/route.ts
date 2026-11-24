import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/session";
import { removePushSubscription, savePushSubscription } from "@/lib/web-push";

const subscribeSchema = z.object({
  endpoint: z.string().min(1),
  keys: z.object({
    p256dh: z.string().min(1),
    auth: z.string().min(1),
  }),
});

const unsubscribeSchema = z.object({
  endpoint: z.string().min(1),
});

export async function POST(req: Request) {
  try {
    const session = await requireSession();
    const body = subscribeSchema.parse(await req.json());
    await savePushSubscription(session.user.id, body);
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof Response) return e;
    if (e instanceof z.ZodError) {
      return NextResponse.json({ error: "Некорректная подписка" }, { status: 400 });
    }
    const message = e instanceof Error ? e.message : "Не удалось сохранить подписку";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(req: Request) {
  try {
    const session = await requireSession();
    const body = unsubscribeSchema.parse(await req.json());
    await removePushSubscription(session.user.id, body.endpoint);
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof Response) return e;
    if (e instanceof z.ZodError) {
      return NextResponse.json({ error: "Некорректный запрос" }, { status: 400 });
    }
    const message = e instanceof Error ? e.message : "Не удалось отключить устройство";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
