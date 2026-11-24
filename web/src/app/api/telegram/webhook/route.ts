import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { applyTelegramUpdate, telegramWebhookSecretOk } from "@/lib/telegram-link";
import type { TelegramUpdate } from "@/lib/telegram-api";

const updateSchema = z.object({
  update_id: z.number(),
  message: z
    .object({
      text: z.string().optional(),
      from: z
        .object({
          id: z.number(),
          username: z.string().optional(),
          first_name: z.string().optional(),
        })
        .optional(),
      chat: z.object({ id: z.number() }).optional(),
    })
    .optional(),
});

export async function POST(req: NextRequest) {
  const ok = await telegramWebhookSecretOk(req.headers.get("x-telegram-bot-api-secret-token"));
  if (!ok) return NextResponse.json({ ok: false }, { status: 401 });
  try {
    const body = updateSchema.parse(await req.json());
    await applyTelegramUpdate(body as TelegramUpdate);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: true });
  }
}
