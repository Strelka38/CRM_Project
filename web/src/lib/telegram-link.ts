import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { prisma } from "./db";
import { getChannelSecrets } from "./channel-settings";
import { ensureQuoteSchemaColumns } from "./ensure-schema";
import {
  isPublicTelegramOrigin,
  parseStartCode,
  telegramCall,
  telegramGetMe,
  type TelegramUpdate,
} from "./telegram-api";

const TTL_MS = 15 * 60 * 1000;
const KEY = {
  offset: "integrations.telegramUpdateOffset",
  username: "integrations.telegramBotUsername",
  secret: "integrations.telegramWebhookSecret",
} as const;

export type TelegramLinkView = {
  linked: boolean;
  username: string;
  waiting: boolean;
  url?: string;
  botUsername?: string;
  mode?: "poll" | "webhook";
};

function hashCode(code: string): string {
  return createHash("sha256").update(code).digest("hex");
}

function linkCode(): string {
  return randomBytes(9).toString("base64url");
}

async function setting(key: string): Promise<string> {
  const row = await prisma.appSetting.findUnique({ where: { key } });
  return row?.value || "";
}

async function putSetting(key: string, value: string) {
  await prisma.appSetting.upsert({
    where: { key },
    create: { key, value },
    update: { value },
  });
}

async function botContext() {
  const secrets = await getChannelSecrets();
  if (!secrets.telegramBotToken) {
    throw new Error("Сначала сохраните токен бота в настройках");
  }
  return secrets;
}

function viewOf(user: {
  telegramId: string | null;
  telegramUsername: string;
  telegramLinkHash: string;
  telegramLinkExpires: Date | null;
}): Pick<TelegramLinkView, "linked" | "username" | "waiting"> {
  const waiting = Boolean(
    user.telegramLinkHash &&
      user.telegramLinkExpires &&
      user.telegramLinkExpires.getTime() > Date.now(),
  );
  return {
    linked: Boolean(user.telegramId),
    username: user.telegramUsername || "",
    waiting,
  };
}

async function reply(token: string, workerOrigin: string, chatId: number, text: string) {
  await telegramCall(token, "sendMessage", workerOrigin, {
    chat_id: chatId,
    text,
  }).catch(() => undefined);
}

export async function applyTelegramUpdate(update: TelegramUpdate): Promise<void> {
  const text = update.message?.text || "";
  const code = parseStartCode(text);
  const from = update.message?.from;
  const chatId = update.message?.chat?.id;
  if (!code || !from || chatId == null) return;

  await ensureQuoteSchemaColumns();
  const secrets = await getChannelSecrets();
  if (!secrets.telegramBotToken) return;

  const user = await prisma.user.findFirst({
    where: { telegramLinkHash: hashCode(code) },
    select: {
      id: true,
      name: true,
      telegramLinkExpires: true,
    },
  });
  if (!user?.telegramLinkExpires || user.telegramLinkExpires.getTime() < Date.now()) {
    await reply(
      secrets.telegramBotToken,
      secrets.workerOrigin,
      chatId,
      "Ссылка устарела. Откройте профиль в CRM и запросите новую.",
    );
    return;
  }

  const telegramId = String(from.id);
  const taken = await prisma.user.findFirst({
    where: { telegramId, NOT: { id: user.id } },
    select: { id: true },
  });
  if (taken) {
    await reply(
      secrets.telegramBotToken,
      secrets.workerOrigin,
      chatId,
      "Этот Telegram уже привязан к другому сотруднику.",
    );
    return;
  }

  await prisma.user.update({
    where: { id: user.id },
    data: {
      telegramId,
      telegramUsername: (from.username || "").replace(/^@/, ""),
      telegramLinkHash: "",
      telegramLinkExpires: null,
    },
  });
  const who = user.name || "профиль";
  await reply(
    secrets.telegramBotToken,
    secrets.workerOrigin,
    chatId,
    `Готово. Telegram привязан к ${who}.`,
  );
}

async function pullUpdates(): Promise<"ok" | "webhook"> {
  const secrets = await botContext();
  const offsetRaw = await setting(KEY.offset);
  const offset = Number(offsetRaw);
  const result = await telegramCall<TelegramUpdate[]>(
    secrets.telegramBotToken,
    "getUpdates",
    secrets.workerOrigin,
    {
      ...(Number.isFinite(offset) && offset > 0 ? { offset } : {}),
      timeout: 0,
      allowed_updates: ["message"],
    },
  );
  if (!result.ok) {
    const lower = result.error.toLowerCase();
    if (lower.includes("webhook") || lower.includes("conflict")) return "webhook";
    throw new Error(result.error);
  }
  let maxId = 0;
  for (const update of result.result || []) {
    if (update.update_id > maxId) maxId = update.update_id;
    await applyTelegramUpdate(update);
  }
  if (maxId > 0) await putSetting(KEY.offset, String(maxId + 1));
  return "ok";
}

async function ensureWebhook(origin: string, token: string, workerOrigin: string) {
  if (!isPublicTelegramOrigin(origin)) return "poll" as const;
  let secret = await setting(KEY.secret);
  if (!secret) {
    secret = randomBytes(24).toString("hex");
    await putSetting(KEY.secret, secret);
  }
  const set = await telegramCall<boolean>(token, "setWebhook", workerOrigin, {
    url: `${origin.replace(/\/$/, "")}/api/telegram/webhook`,
    secret_token: secret,
    allowed_updates: ["message"],
    drop_pending_updates: false,
  });
  return set.ok ? ("webhook" as const) : ("poll" as const);
}

export async function startTelegramLink(
  userId: string,
  origin: string,
): Promise<TelegramLinkView> {
  await ensureQuoteSchemaColumns();
  const secrets = await botContext();
  const me = await telegramGetMe(secrets.telegramBotToken, secrets.workerOrigin);
  if (!me.ok) throw new Error(me.error);
  if (!me.username) throw new Error("У бота нет имени. Задайте его в @BotFather");
  await putSetting(KEY.username, me.username);

  const code = linkCode();
  await prisma.user.update({
    where: { id: userId },
    data: {
      telegramLinkHash: hashCode(code),
      telegramLinkExpires: new Date(Date.now() + TTL_MS),
    },
  });
  const mode = await ensureWebhook(origin, secrets.telegramBotToken, secrets.workerOrigin);
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: {
      telegramId: true,
      telegramUsername: true,
      telegramLinkHash: true,
      telegramLinkExpires: true,
    },
  });
  return {
    ...viewOf(user),
    url: `https://t.me/${me.username}?start=${code}`,
    botUsername: me.username,
    mode,
  };
}

export async function syncTelegramLink(userId: string): Promise<TelegramLinkView> {
  await ensureQuoteSchemaColumns();
  let mode: TelegramLinkView["mode"] = "poll";
  try {
    const pulled = await pullUpdates();
    mode = pulled === "webhook" ? "webhook" : "poll";
  } catch (err) {
    const message = err instanceof Error ? err.message : "Не удалось спросить бота";
    throw new Error(message);
  }
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      telegramId: true,
      telegramUsername: true,
      telegramLinkHash: true,
      telegramLinkExpires: true,
    },
  });
  if (!user) throw new Error("Сотрудник не найден");
  const botUsername = (await setting(KEY.username)) || undefined;
  return { ...viewOf(user), botUsername, mode };
}

export async function unlinkTelegram(userId: string): Promise<TelegramLinkView> {
  await ensureQuoteSchemaColumns();
  const user = await prisma.user.update({
    where: { id: userId },
    data: {
      telegramId: null,
      telegramUsername: "",
      telegramLinkHash: "",
      telegramLinkExpires: null,
    },
    select: {
      telegramId: true,
      telegramUsername: true,
      telegramLinkHash: true,
      telegramLinkExpires: true,
    },
  });
  return viewOf(user);
}

export async function telegramWebhookSecretOk(header: string | null): Promise<boolean> {
  const secret = await setting(KEY.secret);
  if (!secret || !header) return false;
  const a = Buffer.from(header);
  const b = Buffer.from(secret);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
