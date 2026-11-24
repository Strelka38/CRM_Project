import { generateVAPIDKeys, sendNotification } from "web-push";
import { prisma } from "@/lib/db";
import { ensureQuoteSchemaColumns } from "@/lib/ensure-schema";
import { notificationPath, type NotificationType } from "@/lib/notification-ui";

const PUBLIC_KEY = "webPush.vapidPublic";
const PRIVATE_KEY = "webPush.vapidPrivate";
const SUBJECT = "mailto:push@baikalstagegroup.ru";

export type WebPushNote = {
  type: NotificationType;
  title: string;
  body: string;
  quoteId?: string | null;
  calendarEntryId?: string | null;
};

async function vapidKeys(): Promise<{ publicKey: string; privateKey: string }> {
  await ensureQuoteSchemaColumns();
  const rows = await prisma.appSetting.findMany({
    where: { key: { in: [PUBLIC_KEY, PRIVATE_KEY] } },
  });
  const map = new Map(rows.map((row) => [row.key, row.value]));
  const storedPublic = (map.get(PUBLIC_KEY) || "").trim();
  const storedPrivate = (map.get(PRIVATE_KEY) || "").trim();
  if (storedPublic && storedPrivate) {
    return { publicKey: storedPublic, privateKey: storedPrivate };
  }

  const generated = generateVAPIDKeys();
  try {
    await prisma.$transaction(async (tx) => {
      const again = await tx.appSetting.findUnique({ where: { key: PUBLIC_KEY } });
      if (again?.value) return;
      await tx.appSetting.createMany({
        data: [
          { key: PUBLIC_KEY, value: generated.publicKey },
          { key: PRIVATE_KEY, value: generated.privateKey },
        ],
      });
    });
  } catch {
    // Another request stored the keys first.
  }

  const fresh = await prisma.appSetting.findMany({
    where: { key: { in: [PUBLIC_KEY, PRIVATE_KEY] } },
  });
  const next = new Map(fresh.map((row) => [row.key, row.value]));
  const publicKey = (next.get(PUBLIC_KEY) || "").trim();
  const privateKey = (next.get(PRIVATE_KEY) || "").trim();
  if (!publicKey || !privateKey) {
    throw new Error("Не удалось подготовить ключи пуш-уведомлений");
  }
  return { publicKey, privateKey };
}

export async function getWebPushPublicKey(): Promise<string> {
  const keys = await vapidKeys();
  return keys.publicKey;
}

function vapidDetails(keys: { publicKey: string; privateKey: string }) {
  return {
    subject: SUBJECT,
    publicKey: keys.publicKey,
    privateKey: keys.privateKey,
  };
}

export async function savePushSubscription(
  userId: string,
  subscription: { endpoint?: string; keys?: { p256dh?: string; auth?: string } },
) {
  await ensureQuoteSchemaColumns();
  const endpoint = subscription.endpoint?.trim() || "";
  const p256dh = subscription.keys?.p256dh?.trim() || "";
  const auth = subscription.keys?.auth?.trim() || "";
  if (!endpoint || !p256dh || !auth) {
    throw new Error("Браузер прислал неполную подписку");
  }
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { webPushEnabled: true },
  });
  if (!user?.webPushEnabled) {
    throw new Error("Сначала включите пуш-уведомления");
  }
  await prisma.pushSubscription.upsert({
    where: { endpoint },
    create: { userId, endpoint, p256dh, auth },
    update: { userId, p256dh, auth },
  });
}

export async function removePushSubscription(userId: string, endpoint: string) {
  await ensureQuoteSchemaColumns();
  await prisma.pushSubscription.deleteMany({
    where: { userId, endpoint },
  });
}

export async function clearPushSubscriptions(userId: string) {
  await ensureQuoteSchemaColumns();
  await prisma.pushSubscription.deleteMany({ where: { userId } });
}

/** Sends after the in-app row is saved. A push failure does not undo the row. */
export async function deliverWebPush(userIds: string[], note: WebPushNote) {
  const ids = [...new Set(userIds.filter(Boolean))];
  if (ids.length === 0) return;
  try {
    const keys = await vapidKeys();
    const details = vapidDetails(keys);
    const subs = await prisma.pushSubscription.findMany({
      where: { userId: { in: ids }, user: { webPushEnabled: true, active: true } },
      select: { id: true, endpoint: true, p256dh: true, auth: true },
    });
    if (subs.length === 0) return;
    const payload = JSON.stringify({
      title: note.title,
      body: note.body,
      url: notificationPath(note),
      tag: `${note.type}:${note.quoteId || note.calendarEntryId || "general"}`,
    });
    await Promise.all(
      subs.map(async (sub) => {
        try {
          await sendNotification(
            {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth },
            },
            payload,
            { TTL: 60 * 60 * 12, vapidDetails: details },
          );
        } catch (error) {
          const status = (error as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) {
            await prisma.pushSubscription.delete({ where: { id: sub.id } }).catch(() => {});
            return;
          }
          console.error("web push", sub.endpoint, error);
        }
      }),
    );
  } catch (error) {
    console.error("web push", error);
  }
}
