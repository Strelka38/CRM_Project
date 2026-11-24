import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  getChannelSecrets,
  saveChannelSettings,
  toPublic,
} from "@/lib/channel-settings";
import { isAppPassword, sendGmailSmtp } from "@/lib/gmail-smtp";
import { requireAdmin } from "@/lib/session";
import { TELEGRAM_WORKER_SCRIPT } from "@/lib/telegram-worker-script";
import { isTelegramBotToken, parseWorkerOrigin, telegramGetMe } from "@/lib/telegram-api";

export async function GET() {
  try {
    await requireAdmin();
    const secrets = await getChannelSecrets();
    return NextResponse.json({
      ...toPublic(secrets),
      workerScript: TELEGRAM_WORKER_SCRIPT,
    });
  } catch (e) {
    if (e instanceof Response) return e;
    return NextResponse.json({ error: "Не удалось загрузить настройки" }, { status: 500 });
  }
}

const patchSchema = z.object({
  telegramBotToken: z.string().optional(),
  clearTelegramBotToken: z.boolean().optional(),
  workerOrigin: z.string().optional(),
  gmailUser: z.string().optional(),
  gmailAppPassword: z.string().optional(),
  clearGmailAppPassword: z.boolean().optional(),
});

export async function PATCH(req: NextRequest) {
  try {
    await requireAdmin();
    const body = patchSchema.parse(await req.json());
    const saved = await saveChannelSettings(body);
    return NextResponse.json({ ...saved, workerScript: TELEGRAM_WORKER_SCRIPT });
  } catch (e) {
    if (e instanceof Response) return e;
    if (e instanceof z.ZodError) {
      return NextResponse.json({ error: "Проверьте поля" }, { status: 400 });
    }
    const message = e instanceof Error ? e.message : "Не удалось сохранить";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

const testSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("test-telegram"),
    token: z.string().optional(),
    workerOrigin: z.string().optional(),
  }),
  z.object({
    action: z.literal("test-gmail"),
    user: z.string().optional(),
    appPassword: z.string().optional(),
  }),
]);

export async function POST(req: NextRequest) {
  try {
    await requireAdmin();
    const body = testSchema.parse(await req.json());
    const secrets = await getChannelSecrets();

    if (body.action === "test-telegram") {
      const token = body.token?.trim() || secrets.telegramBotToken;
      if (!token || !isTelegramBotToken(token)) {
        return NextResponse.json(
          { error: "Сначала укажите токен бота" },
          { status: 400 },
        );
      }
      const parsedOrigin = parseWorkerOrigin(body.workerOrigin ?? secrets.workerOrigin);
      if (parsedOrigin === null) {
        return NextResponse.json(
          { error: "Домен воркера — адрес вида https://имя.workers.dev без пути" },
          { status: 400 },
        );
      }
      const result = await telegramGetMe(token, parsedOrigin);
      if (!result.ok) {
        return NextResponse.json({ error: result.error }, { status: 400 });
      }
      const who = result.username ? `@${result.username}` : result.name || "бот";
      return NextResponse.json({ ok: true, message: `Бот отвечает: ${who}` });
    }

    const user = (body.user?.trim() || secrets.gmailUser).toLowerCase();
    const password = body.appPassword?.trim() || secrets.gmailAppPassword;
    if (!user || !password || !isAppPassword(password)) {
      return NextResponse.json(
        { error: "Укажите почту Google и пароль приложения из 16 символов" },
        { status: 400 },
      );
    }
    await sendGmailSmtp({
      user,
      appPassword: password,
      to: user,
      subject: "Проверка почты CRM",
      text: "Письмо ушло из настроек CRM. Подтверждения сотрудников можно отправлять с этого ящика.",
    });
    return NextResponse.json({
      ok: true,
      message: `Проверочное письмо отправлено на ${user}`,
    });
  } catch (e) {
    if (e instanceof Response) return e;
    if (e instanceof z.ZodError) {
      return NextResponse.json({ error: "Проверьте поля" }, { status: 400 });
    }
    const message = e instanceof Error ? e.message : "Проверка не удалась";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
