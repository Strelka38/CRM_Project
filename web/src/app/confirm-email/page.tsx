"use client";

import { useEffect, useState } from "react";

type Phase = "loading" | "ready" | "done" | "bad";

export default function ConfirmEmailPage() {
  const [phase, setPhase] = useState<Phase>("loading");
  const [email, setEmail] = useState("");

  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get("token") || "";
    const request =
      token.length < 20
        ? Promise.resolve(null)
        : fetch("/api/email-confirm", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ token }),
          });
    void request
      .then(async (res) => {
        if (!res) {
          setPhase("bad");
          return;
        }
        const data = (await res.json().catch(() => null)) as { email?: string } | null;
        if (!res.ok) {
          setPhase("bad");
          return;
        }
        setEmail(typeof data?.email === "string" ? data.email : "");
        setPhase("done");
      })
      .catch(() => setPhase("bad"));
  }, []);

  const title =
    phase === "done"
      ? "Почта подтверждена"
      : phase === "bad"
        ? "Ссылка не сработала"
        : "Проверяем ссылку";
  const text =
    phase === "done"
      ? `${email || "Адрес"} теперь подтверждён. Можно закрыть страницу и войти в CRM.`
      : phase === "bad"
        ? "Ссылка устарела или уже использована. Попросите администратора отправить письмо ещё раз."
        : "Секунду.";

  return (
    <main className="flex min-h-dvh items-center justify-center bg-[var(--bg)] px-4 py-10">
      <section className="w-full max-w-md rounded-[var(--radius-lg)] border border-[var(--line)] bg-[var(--panel)] p-6">
        <p className="ui-label">
          Почта сотрудника
        </p>
        <h1 className="mt-2 text-xl font-medium text-[var(--ink)]">{title}</h1>
        <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">{text}</p>
      </section>
    </main>
  );
}
