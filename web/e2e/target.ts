import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Page } from "@playwright/test";

const LOOPBACK = new Set(["localhost", "127.0.0.1", "::1"]);
const READ_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export type SmokeTarget = {
  baseURL: string;
  email: string;
  password: string;
};

function fail(message: string): never {
  throw new Error(`Браузерный smoke остановлен. ${message}`);
}

function portOf(url: URL): string {
  if (url.port) return url.port;
  return url.protocol === "https:" ? "443" : "80";
}

export function isLoopbackHost(hostname: string): boolean {
  return LOOPBACK.has(hostname.replace(/^\[|\]$/g, "").toLowerCase());
}

/** Корень отдельной локальной CRM. Порт 3000 — обычный dev с рабочей базой. */
export function assertLocalSmokeBase(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    fail("SMOKE_BASE_URL должен быть абсолютным http(s) URL.");
  }
  if (url.username || url.password) {
    fail("SMOKE_BASE_URL не должен содержать логин или пароль.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    fail("SMOKE_BASE_URL: только http или https.");
  }
  if (!isLoopbackHost(url.hostname)) {
    fail("SMOKE_BASE_URL не на loopback. Разрешены только localhost, 127.0.0.1 и ::1.");
  }
  if (portOf(url) === "3000") {
    fail(
      "Порт 3000 — обычный локальный dev с рабочей базой. Поднимите отдельную тестовую CRM, например на :3100.",
    );
  }
  if (url.pathname !== "/" || url.search || url.hash) {
    fail("SMOKE_BASE_URL должен быть корнем тестовой CRM, без пути и query.");
  }
  return url.origin;
}

function isLoginPost(pathname: string): boolean {
  return (
    pathname.startsWith("/api/auth/callback/") ||
    pathname.startsWith("/api/auth/signin/")
  );
}

/** Чтение с того же порта плюс POST только на вход. Остальные записи обрываются. */
export function allowSmokeRequest(
  baseURL: string,
  requestUrl: string,
  method: string,
): boolean {
  const origin = new URL(assertLocalSmokeBase(baseURL));
  if (requestUrl.startsWith("data:") || requestUrl.startsWith("blob:")) return true;
  let url: URL;
  try {
    url = new URL(requestUrl);
  } catch {
    return false;
  }
  if (!isLoopbackHost(url.hostname) || portOf(url) !== portOf(origin)) return false;
  const verb = method.toUpperCase();
  if (READ_METHODS.has(verb)) return true;
  return verb === "POST" && isLoginPost(url.pathname);
}

export async function fencePage(page: Page, baseURL: string): Promise<void> {
  const base = assertLocalSmokeBase(baseURL);
  await page.route("**/*", async (route) => {
    const request = route.request();
    if (allowSmokeRequest(base, request.url(), request.method())) await route.continue();
    else await route.abort();
  });
}

function smokeEnvFile(): string | null {
  const candidates = [
    resolve(process.cwd(), "e2e/smoke.env"),
    resolve(process.cwd(), "web/e2e/smoke.env"),
  ];
  return candidates.find((file) => existsSync(file)) ?? null;
}

function loadSmokeEnv(): void {
  const file = smokeEnvFile();
  if (!file) return;
  const text = readFileSync(file, "utf8").replace(/^\uFEFF/, "");
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    if (!/^SMOKE_[A-Z0-9_]+$/.test(key) || process.env[key]) continue;
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
}

function required(name: string): string {
  const value = process.env[name]?.trim() ?? "";
  if (!value) {
    fail(
      `Задайте ${name} в окружении или в web/e2e/smoke.env. Образец и шаги: web/e2e/README.md. Пароль в репозиторий не кладётся.`,
    );
  }
  return value;
}

export function readSmokeTarget(): SmokeTarget {
  loadSmokeEnv();
  const email = required("SMOKE_EMAIL");
  if (!email.includes("@") || email.length > 200) {
    fail("SMOKE_EMAIL должен быть email синтетического пользователя тестовой CRM.");
  }
  const password = required("SMOKE_PASSWORD");
  if (password.length > 200) fail("SMOKE_PASSWORD слишком длинный.");
  return {
    baseURL: assertLocalSmokeBase(required("SMOKE_BASE_URL")),
    email,
    password,
  };
}
