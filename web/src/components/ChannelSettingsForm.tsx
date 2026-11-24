"use client";

import { useEffect, useState } from "react";
import { SettingsPageShell } from "@/components/SettingsPageShell";

type Payload = {
  telegramConfigured: boolean;
  telegramHint: string;
  telegramTokenSource: "settings" | "env" | "none";
  workerOrigin: string;
  gmailUser: string;
  gmailConfigured: boolean;
  gmailHint: string;
  workerScript: string;
};

export function ChannelSettingsForm() {
  const [data, setData] = useState<Payload | null>(null);
  const [token, setToken] = useState("");
  const [workerOrigin, setWorkerOrigin] = useState("");
  const [gmailUser, setGmailUser] = useState("");
  const [appPassword, setAppPassword] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  function apply(next: Payload) {
    setData(next);
    setWorkerOrigin(next.workerOrigin || "");
    setGmailUser(next.gmailUser || "");
    setToken("");
    setAppPassword("");
  }

  useEffect(() => {
    void fetch("/api/settings/channels")
      .then(async (res) => {
        if (!res.ok) {
          setError("Не удалось загрузить настройки");
          return;
        }
        apply((await res.json()) as Payload);
      })
      .catch(() => setError("Не удалось загрузить настройки"));
  }, []);

  async function save() {
    setBusy(true);
    setError("");
    setSaved("");
    const body: Record<string, unknown> = {
      workerOrigin,
      gmailUser,
    };
    if (token.trim()) body.telegramBotToken = token.trim();
    if (appPassword.trim()) body.gmailAppPassword = appPassword.trim();
    const res = await fetch("/api/settings/channels", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    setBusy(false);
    const payload = (await res.json().catch(() => null)) as (Payload & { error?: string }) | null;
    if (!res.ok) {
      setError(payload?.error || "Не удалось сохранить");
      return;
    }
    if (payload) apply(payload);
    setSaved("Сохранено");
  }

  async function clearSecret(kind: "telegram" | "gmail") {
    setBusy(true);
    setError("");
    setSaved("");
    const res = await fetch("/api/settings/channels", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        kind === "telegram"
          ? { clearTelegramBotToken: true }
          : { clearGmailAppPassword: true },
      ),
    });
    setBusy(false);
    const payload = (await res.json().catch(() => null)) as (Payload & { error?: string }) | null;
    if (!res.ok) {
      setError(payload?.error || "Не удалось удалить");
      return;
    }
    if (payload) apply(payload);
    setSaved(kind === "telegram" ? "Токен бота удалён" : "Пароль приложения удалён");
  }

  async function test(action: "test-telegram" | "test-gmail") {
    setBusy(true);
    setError("");
    setSaved("");
    const body =
      action === "test-telegram"
        ? {
            action,
            token: token.trim() || undefined,
            workerOrigin,
          }
        : {
            action,
            user: gmailUser.trim() || undefined,
            appPassword: appPassword.trim() || undefined,
          };
    const res = await fetch("/api/settings/channels", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    setBusy(false);
    const payload = (await res.json().catch(() => null)) as {
      error?: string;
      message?: string;
    } | null;
    if (!res.ok) {
      setError(payload?.error || "Проверка не удалась");
      return;
    }
    setSaved(payload?.message || "Проверка прошла");
  }

  async function copyScript() {
    if (!data?.workerScript) return;
    try {
      await navigator.clipboard.writeText(data.workerScript);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Не удалось скопировать скрипт");
    }
  }

  return (
    <SettingsPageShell
      title="Почта и Telegram"
      lede="Токен бота, воркер для работы из РФ и почта Google, с которой сотрудникам уходит подтверждение адреса."
    >
      {error ? <p className="mb-3 text-sm text-[var(--danger)]">{error}</p> : null}
      {saved ? <p className="mb-3 text-sm text-[var(--accent)]">{saved}</p> : null}
      {!data ? (
        <p className="text-sm text-[var(--muted)]">Загрузка…</p>
      ) : (
        <div className="grid gap-4">
          <section className="rounded-xl border border-[var(--line)] bg-[var(--panel)]">
            <h2 className="border-b border-[var(--line)] bg-[var(--table-head)] px-4 py-2 text-sm font-medium">
              Telegram-бот
            </h2>
            <div className="grid gap-4 p-4">
              <p className="text-sm text-[var(--muted)]">
                Токен из @BotFather хранится в этих настройках. Сотрудник привязывает свой Telegram в профиле: бот присылает Start-ссылку.
                {data.telegramTokenSource === "env"
                  ? " Сейчас ещё действует переменная TELEGRAM_BOT_TOKEN. Сохраните токен в поле — дальше CRM берёт его только отсюда."
                  : null}
              </p>
              <label className="grid gap-1 text-sm">
                <span className="text-[var(--muted)]">
                  Токен бота
                  {data.telegramConfigured ? ` · сохранён ${data.telegramHint}` : ""}
                </span>
                <input
                  className="field font-mono"
                  type="password"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder={data.telegramConfigured ? "Оставьте пустым, чтобы не менять" : "123456789:AA…"}
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                />
              </label>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void test("test-telegram")}
                  className="rounded-md border border-[var(--line)] bg-[var(--panel)] px-3 py-1.5 text-sm disabled:opacity-40"
                >
                  Проверить бота
                </button>
                {data.telegramTokenSource === "settings" ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void clearSecret("telegram")}
                    className="rounded-md px-3 py-1.5 text-sm text-[var(--danger)] disabled:opacity-40"
                  >
                    Удалить токен
                  </button>
                ) : null}
              </div>
            </div>
          </section>

          <section className="rounded-xl border border-[var(--line)] bg-[var(--panel)]">
            <h2 className="border-b border-[var(--line)] bg-[var(--table-head)] px-4 py-2 text-sm font-medium">
              Почта Google
            </h2>
            <div className="grid gap-4 p-4">
              <p className="text-sm text-[var(--muted)]">
                Письма подтверждения уходят через smtp.gmail.com. Нужен пароль приложения
                Google: 16 символов, не обычный пароль ящика. В аккаунте Google это
                «Безопасность» → «Пароли приложений».
              </p>
              <label className="grid gap-1 text-sm sm:grid-cols-[14rem_minmax(0,1fr)] sm:items-center">
                <span className="text-[var(--muted)]">Ящик отправителя</span>
                <input
                  className="field"
                  type="email"
                  autoComplete="off"
                  placeholder="crm@gmail.com"
                  value={gmailUser}
                  onChange={(e) => setGmailUser(e.target.value)}
                />
              </label>
              <label className="grid gap-1 text-sm sm:grid-cols-[14rem_minmax(0,1fr)] sm:items-center">
                <span className="text-[var(--muted)]">
                  Пароль приложения
                  {data.gmailConfigured ? ` · сохранён ${data.gmailHint}` : ""}
                </span>
                <input
                  className="field font-mono"
                  type="password"
                  autoComplete="new-password"
                  spellCheck={false}
                  placeholder={data.gmailConfigured ? "Оставьте пустым, чтобы не менять" : "abcd efgh ijkl mnop"}
                  value={appPassword}
                  onChange={(e) => setAppPassword(e.target.value)}
                />
              </label>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void test("test-gmail")}
                  className="rounded-md border border-[var(--line)] bg-[var(--panel)] px-3 py-1.5 text-sm disabled:opacity-40"
                >
                  Отправить проверочное письмо
                </button>
                {data.gmailConfigured ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void clearSecret("gmail")}
                    className="rounded-md px-3 py-1.5 text-sm text-[var(--danger)] disabled:opacity-40"
                  >
                    Удалить пароль
                  </button>
                ) : null}
              </div>
            </div>
          </section>

          <section className="rounded-xl border border-[var(--line)] bg-[var(--panel)]">
            <h2 className="border-b border-[var(--line)] bg-[var(--table-head)] px-4 py-2 text-sm font-medium">
              Воркер Cloudflare
            </h2>
            <div className="grid gap-4 p-4">
              <p className="text-sm text-[var(--muted)]">
                Из России api.telegram.org часто недоступен. Воркер на Cloudflare принимает
                вызовы бота и пересылает их в Telegram. Без домена проверка бота идёт напрямую
                и с сервера в РФ может не пройти.
              </p>
              <ol className="grid list-decimal gap-1 pl-5 text-sm text-[var(--ink)]">
                <li>Cloudflare → Workers & Pages → Create → Hello World → Deploy.</li>
                <li>Edit code, вставьте скрипт ниже целиком, Deploy.</li>
                <li>Скопируйте адрес вида https://имя.workers.dev в поле домена.</li>
              </ol>
              <div className="grid gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm text-[var(--muted)]">Скрипт воркера</span>
                  <button
                    type="button"
                    onClick={() => void copyScript()}
                    className="rounded-md border border-[var(--line)] bg-[var(--panel)] px-3 py-1.5 text-sm"
                  >
                    {copied ? "Скопировано" : "Скопировать"}
                  </button>
                </div>
                <textarea
                  readOnly
                  className="field min-h-52 resize-y font-mono text-xs"
                  value={data.workerScript}
                  spellCheck={false}
                />
              </div>
              <label className="grid gap-1 text-sm sm:grid-cols-[14rem_minmax(0,1fr)] sm:items-center">
                <span className="text-[var(--muted)]">Домен воркера</span>
                <input
                  className="field font-mono"
                  inputMode="url"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="https://tg.account.workers.dev"
                  value={workerOrigin}
                  onChange={(e) => setWorkerOrigin(e.target.value)}
                />
              </label>
            </div>
          </section>

          <div className="flex justify-end">
            <button
              type="button"
              disabled={busy}
              onClick={() => void save()}
              className="rounded-md bg-[var(--accent)] px-3 py-1.5 text-sm font-medium text-white disabled:opacity-40"
            >
              {busy ? "Сохраняем…" : "Сохранить"}
            </button>
          </div>
        </div>
      )}
    </SettingsPageShell>
  );
}
