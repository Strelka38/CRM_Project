"use client";

import { useEffect, useState, type FormEvent } from "react";
import { LayoutDensityToggle } from "@/components/LayoutDensityToggle";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Button } from "@/components/ui";
import { ClientCabinet } from "@/components/ClientCabinet";
import { useLayoutDensity } from "@/components/LayoutDensityProvider";

async function fetchSignedIn(): Promise<boolean> {
  const res = await fetch("/api/client/session");
  const data = (await res.json()) as { account: { email?: string } | null };
  return Boolean(data.account);
}

export default function ClientHomePage() {
  const { showingDesktop } = useLayoutDensity();
  const [ready, setReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  function applySession(next: boolean) {
    setSignedIn(next);
    setReady(true);
  }

  async function refresh() {
    applySession(await fetchSignedIn());
  }

  useEffect(() => {
    void fetchSignedIn().then(applySession);
  }, []);

  async function auth(event: FormEvent) {
    event.preventDefault();
    setError("");
    const res = await fetch("/api/client/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    const data = (await res.json().catch(() => null)) as { error?: string } | null;
    if (!res.ok) {
      setError(data?.error || "Не получилось");
      return;
    }
    await refresh();
  }

  async function logout() {
    await fetch("/api/client/session", { method: "DELETE" });
    setSignedIn(false);
  }

  if (!ready) {
    return <p className="px-4 py-10 text-sm text-[var(--muted)]">Загрузка…</p>;
  }

  if (signedIn) {
    return <ClientCabinet onLogout={() => void logout()} />;
  }

  return (
    <main
      className={`mx-auto flex min-h-dvh w-full flex-col gap-4 bg-[var(--bg)] px-4 py-6 text-[var(--ink)] ${
        showingDesktop ? "max-w-3xl" : "max-w-lg"
      }`}
    >
      <header className="flex items-start justify-between gap-3">
        <div>
          <h1 className="mt-1 text-[length:var(--fs-h1)] font-medium tracking-tight">Кабинет</h1>
        </div>
        <div className="flex items-center gap-1">
          <LayoutDensityToggle compact />
          <ThemeToggle variant="page" />
        </div>
      </header>
      <form
        onSubmit={(event) => void auth(event)}
        className="flex flex-col gap-3 rounded-[var(--radius)] border border-[var(--line)] bg-[var(--panel)] p-4"
      >
        <label className="flex flex-col gap-1 text-sm">
          Почта
          <input
            className="field"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="username"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Пароль
          <input
            className="field"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="current-password"
          />
        </label>
        <Button type="submit">Войти</Button>
        {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
      </form>
    </main>
  );
}
