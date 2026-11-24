import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { ensureQuoteSchemaColumns } from "@/lib/ensure-schema";
import { requireSession } from "@/lib/session";
import { clearPushSubscriptions, getWebPushPublicKey } from "@/lib/web-push";

function clientMessage(error: unknown, fallback: string) {
  if (!(error instanceof Error)) return fallback;
  if (
    error.name === "PrismaClientValidationError" ||
    error.name === "PrismaClientKnownRequestError" ||
    error.message.startsWith("Invalid ")
  ) {
    return fallback;
  }
  return error.message;
}

const patchSchema = z
  .object({
    homeScreenAuto: z.boolean().optional(),
    webPushEnabled: z.boolean().optional(),
  })
  .refine((body) => body.homeScreenAuto !== undefined || body.webPushEnabled !== undefined, {
    message: "Нечего сохранять",
  });

async function readSettings(userId: string) {
  await ensureQuoteSchemaColumns();
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      homeScreenAuto: true,
      webPushEnabled: true,
      _count: { select: { pushSubscriptions: true } },
    },
  });
  if (!user) return null;
  const vapidPublicKey = await getWebPushPublicKey();
  return {
    homeScreenAuto: user.homeScreenAuto,
    webPushEnabled: user.webPushEnabled,
    subscriptionCount: user._count.pushSubscriptions,
    vapidPublicKey,
  };
}

export async function GET() {
  try {
    const session = await requireSession();
    const settings = await readSettings(session.user.id);
    if (!settings) return NextResponse.json({ error: "Сотрудник не найден" }, { status: 404 });
    return NextResponse.json(settings);
  } catch (e) {
    if (e instanceof Response) return e;
    const message = clientMessage(e, "Не удалось прочитать настройки");
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function PATCH(req: Request) {
  try {
    const session = await requireSession();
    const body = patchSchema.parse(await req.json());
    await ensureQuoteSchemaColumns();
    if (body.webPushEnabled === false) {
      await clearPushSubscriptions(session.user.id);
    }
    await prisma.user.update({
      where: { id: session.user.id },
      data: {
        ...(body.homeScreenAuto !== undefined ? { homeScreenAuto: body.homeScreenAuto } : {}),
        ...(body.webPushEnabled !== undefined ? { webPushEnabled: body.webPushEnabled } : {}),
      },
    });
    const settings = await readSettings(session.user.id);
    return NextResponse.json(settings);
  } catch (e) {
    if (e instanceof Response) return e;
    if (e instanceof z.ZodError) {
      return NextResponse.json({ error: "Некорректный запрос" }, { status: 400 });
    }
    const message = clientMessage(e, "Не удалось сохранить настройки");
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
