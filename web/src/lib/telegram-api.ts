export function isTelegramBotToken(raw: string): boolean {
  return /^\d{5,16}:[A-Za-z0-9_-]{20,}$/.test(raw.trim());
}

/** https origin без пути и без завершающего слэша. Пустая строка — воркер не задан. */
export function parseWorkerOrigin(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if (url.protocol === "http:") {
    const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    if (!local) return null;
  } else if (url.protocol !== "https:") {
    return null;
  }
  if (url.username || url.password) return null;
  if (url.pathname !== "/" && url.pathname !== "") return null;
  if (url.search || url.hash) return null;
  return url.origin;
}

export function telegramApiUrl(
  token: string,
  method: string,
  workerOrigin: string,
): string {
  const base = workerOrigin.replace(/\/$/, "") || "https://api.telegram.org";
  const name = method.replace(/^\//, "");
  return `${base}/bot${token}/${name}`;
}

export type TelegramFrom = {
  id: number;
  username?: string;
  first_name?: string;
};

export type TelegramUpdate = {
  update_id: number;
  message?: {
    text?: string;
    from?: TelegramFrom;
    chat?: { id: number };
  };
};

/** Код из `/start CODE` или `/start@Bot CODE`. */
export function parseStartCode(text: string): string | null {
  const match = text.trim().match(/^\/start(?:@[A-Za-z0-9_]+)?(?:\s+([A-Za-z0-9_-]{8,64}))?$/);
  return match?.[1] || null;
}

/** Telegram принимает вебхук только на публичный https, не на локальный адрес. */
export function isPublicTelegramOrigin(origin: string): boolean {
  try {
    const url = new URL(origin);
    if (url.protocol !== "https:") return false;
    const host = url.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "::1" ||
      host.endsWith(".local")
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function telegramCall<T>(
  token: string,
  method: string,
  workerOrigin: string,
  body?: Record<string, unknown>,
): Promise<{ ok: true; result: T } | { ok: false; error: string }> {
  const url = telegramApiUrl(token, method, workerOrigin);
  try {
    const res = await fetch(url, {
      method: body ? "POST" : "GET",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(12_000),
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      description?: string;
      result?: T;
    } | null;
    if (!res.ok || !data?.ok) {
      const description =
        typeof data?.description === "string" && data.description
          ? data.description
          : `Telegram ответил ${res.status}`;
      return { ok: false, error: description };
    }
    return { ok: true, result: data.result as T };
  } catch {
    const via = workerOrigin ? "через воркер" : "напрямую на api.telegram.org";
    return {
      ok: false,
      error: `Нет ответа Telegram ${via}. Из РФ нужен домен воркера Cloudflare.`,
    };
  }
}

export async function telegramGetMe(
  token: string,
  workerOrigin: string,
): Promise<{ ok: true; username: string; name: string } | { ok: false; error: string }> {
  const result = await telegramCall<{ username?: string; first_name?: string }>(
    token,
    "getMe",
    workerOrigin,
  );
  if (!result.ok) return result;
  return {
    ok: true,
    username: result.result?.username || "",
    name: result.result?.first_name || "",
  };
}
