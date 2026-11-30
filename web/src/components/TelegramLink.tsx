"use client";

import { useEffect, useEffectEvent, useState } from "react";

type LinkState = {
  linked: boolean;
  username: string;
  waiting: boolean;
  url?: string;
  botUsername?: string;
  mode?: "poll" | "webhook";
};

export function TelegramLink({
  userId,
  self,
  linked,
  username,
}: {
  userId: string;
  self: boolean;
  linked: boolean;
  username: string;
}) {
  const [state, setState] = useState<LinkState>({
    linked,
    username,
    waiting: false,
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmUnlink, setConfirmUnlink] = useState(false);

  const [prevProps, setPrevProps] = useState({ linked, username });
  if (prevProps.linked !== linked || prevProps.username !== username) {
    setPrevProps({ linked, username });
    setState((prev) => ({ ...prev, linked, username }));
  }
  const syncLink = useEffectEvent(() => {
    void post("sync");
  });

  useEffect(() => {
    if (!self || !state.waiting || state.linked) return;
    let left = 30;
    const timer = window.setInterval(() => {
      left -= 1;
      if (left <= 0) {
        window.clearInterval(timer);
        return;
      }
      syncLink();
    }, 4000);
    return () => window.clearInterval(timer);
  }, [self, state.waiting, state.linked, userId]);

  async function post(action: "start" | "sync" | "unlink") {
    if (action !== "sync") setBusy(true);
    if (action !== "sync") setError("");
    try {
      const res = await fetch(`/api/users/${userId}/telegram`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      if (action !== "sync") setBusy(false);
      const data = (await res.json().catch(() => null)) as (LinkState & { error?: string }) | null;
      if (!res.ok) {
        if (action !== "sync") setError(data?.error || "Не удалось связаться с ботом");
        return;
      }
      if (!data) return;
      setState(data);
      if (data.linked) setConfirmUnlink(false);
    } catch {
      if (action !== "sync") {
        setBusy(false);
        setError("Нет связи с CRM");
      }
    }
  }

  const label = state.linked
    ? state.username
      ? `@${state.username.replace(/^@/, "")}`
      : "Telegram привязан"
    : "Telegram не привязан";

  return (
    <div className="text-sm">
      <span className="text-[var(--muted)]">Telegram</span>
      <p className="mt-1 font-medium">{label}</p>
      {self && state.linked ? (
        confirmUnlink ? (
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void post("unlink")}
              className="text-xs text-[var(--danger)] disabled:opacity-40"
            >
              {busy ? "Отвязываем…" : "Да, отвязать"}
            </button>
            <button
              type="button"
              onClick={() => setConfirmUnlink(false)}
              className="text-xs text-[var(--muted)]"
            >
              Отмена
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmUnlink(true)}
            className="mt-1 text-xs text-[var(--muted)]"
          >
            Отвязать
          </button>
        )
      ) : null}
      {self && !state.linked ? (
        <div className="mt-2 grid gap-2">
          {state.url ? (
            <>
              <a
                href={state.url}
                target="_blank"
                rel="noreferrer"
                className="text-xs text-[var(--accent)]"
              >
                Открыть @{state.botUsername || "бота"} и нажать Start
              </a>
              <p className="text-xs text-[var(--muted)]">
                Нажмите Start в боте. Если статус не сменился сам — «Проверить». Ссылка действует 15 минут.
              </p>
            </>
          ) : (
            <p className="text-xs text-[var(--muted)]">
              Откроется бот компании. Start подтверждает, что это ваш Telegram.
            </p>
          )}
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled={busy}
              onClick={() => void post(state.url ? "sync" : "start")}
              className="text-xs text-[var(--accent)] disabled:opacity-40"
            >
              {busy ? "Секунду…" : state.url ? "Проверить" : "Привязать Telegram"}
            </button>
          </div>
        </div>
      ) : null}
      {error ? <p className="mt-1 text-xs text-[var(--danger)]">{error}</p> : null}
    </div>
  );
}
