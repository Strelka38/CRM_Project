"use client";

import { signIn } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, Suspense, useId, useState } from "react";
import { BrandLogo } from "@/components/BrandLogo";
import { useBrand } from "@/lib/use-brand";
import { Button } from "@/components/ui/Button";
import { cn } from "@/components/ui/cn";
import { IconChevronDown, IconEye, IconEyeOff } from "@/components/ui/icons";
import { ThemeToggle } from "@/components/ThemeToggle";

function BrandMark() {
  const brand = useBrand();
  return (
    <div className="flex items-center gap-2.5">
      <span className="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-[var(--radius-md)]">
        <BrandLogo size={32} invertOnLight src={brand.crmLogoUrl} alt={brand.crmName} />
      </span>
      <span className="text-sm font-medium text-[var(--ink)]">{brand.crmName}</span>
    </div>
  );
}

function safeCallbackUrl(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return "/calendar";
  const path = raw.split("?")[0] ?? "";
  if (
    path.startsWith("/login") ||
    path.startsWith("/brand/") ||
    path.startsWith("/api/")
  ) {
    return "/calendar";
  }
  if (/\.[a-z0-9]+$/i.test(path)) return "/calendar";
  return raw;
}

const DEMO_ACCOUNTS = [
  { role: "manager", label: "Менеджер", email: "manager@local.test" },
  { role: "employee", label: "Сотрудник", email: "employee@local.test" },
] as const;

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showDemo, setShowDemo] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const demoId = useId();

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    const res = await signIn("credentials", {
      email,
      password,
      redirect: false,
    });
    setLoading(false);
    if (res?.error) {
      setError(
        res.error === "CredentialsSignin"
          ? "Неверный email или пароль. Проверьте данные и попробуйте снова."
          : "Не удалось войти. Обновите страницу и попробуйте ещё раз.",
      );
      return;
    }
    router.push(safeCallbackUrl(params.get("callbackUrl")));
    router.refresh();
  }

  function fillDemo(role: "manager" | "employee") {
    if (role === "manager") {
      setEmail("manager@local.test");
      setPassword("manager123");
    } else {
      setEmail("employee@local.test");
      setPassword("employee123");
    }
    setShowDemo(false);
  }

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--bg)]">
      <header className="flex items-center justify-between gap-3 px-4 pb-2 pt-[max(1rem,env(safe-area-inset-top))] sm:px-6 sm:pt-5">
        <BrandMark />
        <ThemeToggle variant="page" />
      </header>

      <main className="flex flex-1 justify-center px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-10 sm:items-center sm:px-6 sm:pb-24 sm:pt-6">
        <form
          onSubmit={onSubmit}
          className="w-full max-w-sm sm:rounded-[var(--radius-lg)] sm:border sm:border-[var(--line)] sm:bg-[var(--panel)] sm:p-7"
        >
          <h1 className="text-title font-medium text-[var(--ink)]">Вход</h1>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Email и пароль рабочего аккаунта.
          </p>

          <label className="mt-6 block">
            <span className="ui-label">Email</span>
            <input
              type="email"
              required
              autoComplete="email"
              inputMode="email"
              placeholder="name@company.ru"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="field mt-1.5 min-h-11 text-base sm:text-sm"
            />
          </label>

          <label className="mt-4 block">
            <span className="ui-label">Пароль</span>
            <span className="relative mt-1.5 block">
              <input
                type={showPassword ? "text" : "password"}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="field min-h-11 pr-11 text-base sm:text-sm"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? "Скрыть пароль" : "Показать пароль"}
                aria-pressed={showPassword}
                title={showPassword ? "Скрыть пароль" : "Показать пароль"}
                className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-[var(--radius-sm)] text-[var(--muted)] transition-colors hover:text-[var(--ink)]"
              >
                {showPassword ? <IconEyeOff /> : <IconEye />}
              </button>
            </span>
          </label>

          {error && (
            <p
              role="alert"
              className="mt-4 rounded-[var(--radius-sm)] bg-[var(--danger-soft)] px-3 py-2 text-sm text-[var(--danger)]"
            >
              {error}
            </p>
          )}

          <Button type="submit" disabled={loading} className="mt-6 w-full" size="lg">
            {loading ? "Входим…" : "Войти"}
          </Button>

          <div className="mt-5 border-t border-[var(--line)] pt-4">
            <button
              type="button"
              aria-expanded={showDemo}
              aria-controls={demoId}
              onClick={() => setShowDemo((v) => !v)}
              className="inline-flex items-center gap-1 rounded-[var(--radius-xs)] text-xs text-[var(--muted)] transition-colors hover:text-[var(--ink)]"
            >
              Демо-доступы для теста
              <IconChevronDown
                size={14}
                className={cn("transition-transform duration-[var(--duration-fast)]", showDemo && "rotate-180")}
              />
            </button>
            {showDemo && (
              <div id={demoId} className="mt-3 grid gap-2 sm:grid-cols-2">
                {DEMO_ACCOUNTS.map((account) => (
                  <button
                    key={account.role}
                    type="button"
                    onClick={() => fillDemo(account.role)}
                    className="rounded-[var(--radius-sm)] border border-[var(--line)] px-3 py-2 text-left transition-colors hover:bg-[var(--header-hover)]"
                  >
                    <span className="block text-xs font-medium text-[var(--ink)]">
                      {account.label}
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-[var(--muted)]">
                      {account.email}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </form>
      </main>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
