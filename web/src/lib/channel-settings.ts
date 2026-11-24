import { prisma } from "./db";
import { isAppPassword, normalizeAppPassword } from "./gmail-smtp";
import { isTelegramBotToken, parseWorkerOrigin } from "./telegram-api";

const KEY = {
  telegramBotToken: "integrations.telegramBotToken",
  workerOrigin: "integrations.telegramWorkerOrigin",
  gmailUser: "integrations.gmailUser",
  gmailAppPassword: "integrations.gmailAppPassword",
} as const;

export type ChannelSecrets = {
  telegramBotToken: string;
  /** Откуда взят токен, если в настройках пусто и задан TELEGRAM_BOT_TOKEN. */
  telegramTokenSource: "settings" | "env" | "none";
  workerOrigin: string;
  gmailUser: string;
  gmailAppPassword: string;
};

export type ChannelPublic = {
  telegramConfigured: boolean;
  telegramHint: string;
  telegramTokenSource: ChannelSecrets["telegramTokenSource"];
  workerOrigin: string;
  gmailUser: string;
  gmailConfigured: boolean;
  gmailHint: string;
};

function hint(secret: string): string {
  const value = secret.trim();
  if (value.length < 4) return "";
  return `••••${value.slice(-4)}`;
}

function envToken(): string {
  return (process.env.TELEGRAM_BOT_TOKEN || "").trim();
}

export function toPublic(secrets: ChannelSecrets): ChannelPublic {
  return {
    telegramConfigured: Boolean(secrets.telegramBotToken),
    telegramHint: hint(secrets.telegramBotToken),
    telegramTokenSource: secrets.telegramTokenSource,
    workerOrigin: secrets.workerOrigin,
    gmailUser: secrets.gmailUser,
    gmailConfigured: Boolean(secrets.gmailUser && secrets.gmailAppPassword),
    gmailHint: hint(secrets.gmailAppPassword),
  };
}

export async function getChannelSecrets(): Promise<ChannelSecrets> {
  const empty: ChannelSecrets = {
    telegramBotToken: "",
    telegramTokenSource: "none",
    workerOrigin: "",
    gmailUser: "",
    gmailAppPassword: "",
  };
  try {
    const rows = await prisma.appSetting.findMany({
      where: { key: { in: Object.values(KEY) } },
    });
    const map = new Map(rows.map((row) => [row.key, row.value]));
    const hasStoredToken = map.has(KEY.telegramBotToken);
    const stored = (map.get(KEY.telegramBotToken) || "").trim();
    const fromEnv = hasStoredToken ? "" : envToken();
    const telegramBotToken = stored || fromEnv;
    return {
      telegramBotToken,
      telegramTokenSource: stored ? "settings" : fromEnv ? "env" : "none",
      workerOrigin: (map.get(KEY.workerOrigin) || "").trim(),
      gmailUser: (map.get(KEY.gmailUser) || "").trim(),
      gmailAppPassword: map.get(KEY.gmailAppPassword) || "",
    };
  } catch {
    const fromEnv = envToken();
    return {
      ...empty,
      telegramBotToken: fromEnv,
      telegramTokenSource: fromEnv ? "env" : "none",
    };
  }
}

async function put(key: string, value: string) {
  await prisma.appSetting.upsert({
    where: { key },
    create: { key, value },
    update: { value },
  });
}

export type ChannelPatch = {
  telegramBotToken?: string;
  clearTelegramBotToken?: boolean;
  workerOrigin?: string;
  gmailUser?: string;
  gmailAppPassword?: string;
  clearGmailAppPassword?: boolean;
};

export async function saveChannelSettings(patch: ChannelPatch): Promise<ChannelPublic> {
  const current = await getChannelSecrets();
  if (patch.clearTelegramBotToken) {
    await put(KEY.telegramBotToken, "");
  } else if (patch.telegramBotToken !== undefined && patch.telegramBotToken.trim()) {
    const token = patch.telegramBotToken.trim();
    if (!isTelegramBotToken(token)) {
      throw new Error("Токен бота не похож на токен BotFather");
    }
    await put(KEY.telegramBotToken, token);
  }

  if (patch.workerOrigin !== undefined) {
    const origin = parseWorkerOrigin(patch.workerOrigin);
    if (origin === null) {
      throw new Error("Домен воркера — адрес вида https://имя.workers.dev без пути");
    }
    await put(KEY.workerOrigin, origin);
  }

  if (patch.gmailUser !== undefined) {
    const user = patch.gmailUser.trim().toLowerCase();
    if (user && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(user)) {
      throw new Error("Укажите почту Google, с которой отправлять письма");
    }
    await put(KEY.gmailUser, user);
    if (!user) await put(KEY.gmailAppPassword, "");
  }

  if (patch.clearGmailAppPassword) {
    await put(KEY.gmailAppPassword, "");
  } else if (patch.gmailAppPassword !== undefined && patch.gmailAppPassword.trim()) {
    const nextUser =
      patch.gmailUser !== undefined ? patch.gmailUser.trim().toLowerCase() : current.gmailUser;
    if (!nextUser) {
      throw new Error("Сначала укажите почту Google");
    }
    if (!isAppPassword(patch.gmailAppPassword)) {
      throw new Error("Пароль приложения Google — 16 символов");
    }
    await put(KEY.gmailAppPassword, normalizeAppPassword(patch.gmailAppPassword));
  }

  return toPublic(await getChannelSecrets());
}
