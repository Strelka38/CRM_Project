"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { AccountingMenu } from "@/components/AccountingMenu";
import { BrandLogo } from "@/components/BrandLogo";
import { useBrand } from "@/lib/use-brand";
import { DatabaseMenu } from "@/components/DatabaseMenu";
import { SettingsMenu } from "@/components/SettingsMenu";
import { WarehouseMenu } from "@/components/WarehouseMenu";
import { HomeScreenPrompt } from "@/components/HomeScreenPrompt";
import { PresencePing } from "@/components/PresencePing";
import { LayoutDensityToggle } from "@/components/LayoutDensityToggle";
import { TimesheetButton } from "@/components/TimesheetButton";
import { ThemeToggle } from "@/components/ThemeToggle";
import { NavLink } from "@/components/ui/NavLink";
import { Button } from "@/components/ui/Button";
import {
  ICON_SIZE,
  IconCalendar,
  IconInbox,
  IconMenu,
  IconWallet,
  IconX,
} from "@/components/ui/icons";

export type AppChromeProps = {
  children: React.ReactNode;
  userName: string | null;
  roleLabel: string;
  manager: boolean;
  showBackup: boolean;
  payoutsAccess: boolean;
  allowedHrefs: string[];
  logoutAction: () => Promise<void>;
};

function SidebarBrand() {
  const brand = useBrand();
  return (
    <Link
      href="/calendar"
      className="flex min-w-0 shrink-0 items-center gap-2.5 rounded-[var(--radius-sm)] px-1 py-1"
    >
      <span className="brand-logo-slot flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-[var(--radius-md)]">
        <BrandLogo size={32} src={brand.crmLogoUrl} alt={brand.crmName} />
      </span>
      <span className="truncate text-sm font-medium text-[var(--header-ink)]">
        {brand.crmName}
      </span>
    </Link>
  );
}

function AppNav({
  manager,
  showBackup,
  payoutsAccess,
  allowedHrefs,
  variant = "sidebar",
}: {
  manager: boolean;
  showBackup: boolean;
  payoutsAccess: boolean;
  allowedHrefs: string[];
  variant?: "sidebar" | "top";
}) {
  const horizontal = variant === "top";
  const has = (href: string) => allowedHrefs.includes(href);
  return (
    <nav
      aria-label="Разделы"
      className={
        horizontal
          ? "flex min-w-0 flex-1 items-center gap-0.5 overflow-visible text-sm"
          : "flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto text-sm"
      }
    >
      {has("/calendar") ? (
        <NavLink href="/calendar" className={horizontal ? "whitespace-nowrap" : undefined}>
          Календарь
        </NavLink>
      ) : null}
      {has("/chats") ? (
        <NavLink href="/chats" className={horizontal ? "whitespace-nowrap" : undefined}>
          Чаты
        </NavLink>
      ) : null}
      {manager ? (
        <AccountingMenu
          variant={variant}
          showPayouts={payoutsAccess}
          allowedHrefs={allowedHrefs}
        />
      ) : (
        <>
          {has("/quotes") ? (
            <NavLink href="/quotes" className={horizontal ? "whitespace-nowrap" : undefined}>
              Мероприятия
            </NavLink>
          ) : null}
          {has("/timesheet") ? (
            <NavLink href="/timesheet" className={horizontal ? "whitespace-nowrap" : undefined}>
              Табель
            </NavLink>
          ) : null}
          {has("/payroll") ? (
            <NavLink href="/payroll" className={horizontal ? "whitespace-nowrap" : undefined}>
              Моя ЗП
            </NavLink>
          ) : null}
          {has("/payouts") ? (
            <NavLink href="/payouts" className={horizontal ? "whitespace-nowrap" : undefined}>
              Оплаты
            </NavLink>
          ) : null}
          {has("/roster") && variant === "top" ? (
            <NavLink href="/roster" className={horizontal ? "whitespace-nowrap" : undefined}>
              Срост
            </NavLink>
          ) : null}
          {has("/statistics") ? (
            <NavLink
              href="/statistics"
              className={horizontal ? "whitespace-nowrap" : undefined}
            >
              Статистика
            </NavLink>
          ) : null}
          {has("/calculations") ? (
            <NavLink
              href="/calculations"
              className={horizontal ? "whitespace-nowrap" : undefined}
            >
              Калькуляции
            </NavLink>
          ) : null}
        </>
      )}
      <WarehouseMenu variant={variant} allowedHrefs={allowedHrefs} />
      <DatabaseMenu
        showBackup={showBackup}
        variant={variant}
        allowedHrefs={allowedHrefs}
      />
      <SettingsMenu variant={variant} allowedHrefs={allowedHrefs} />
    </nav>
  );
}

function SignOutForm({ logoutAction }: { logoutAction: () => Promise<void> }) {
  return (
    <form action={logoutAction}>
      <Button
        type="submit"
        variant="ghost"
        size="sm"
        className="justify-start px-2 text-[var(--header-muted)] hover:bg-[var(--header-hover)] hover:text-[var(--header-ink)]"
      >
        Выйти
      </Button>
    </form>
  );
}

const PROFILE_LINK =
  "min-w-0 rounded-[var(--radius-sm)] px-2 py-1.5 text-sm text-[var(--header-muted)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--header-hover)] hover:text-[var(--header-ink)]";

/** Desktop topnav tools — theme stays here for desktop. */
function DesktopChromeTools({
  userName,
  logoutAction,
}: {
  userName: string | null;
  logoutAction: () => Promise<void>;
}) {
  return (
    <div className="flex shrink-0 items-center gap-1">
      <ThemeToggle />
      <TimesheetButton />
      <LayoutDensityToggle compact className="hidden min-[380px]:flex" />
      <span aria-hidden className="mx-1.5 h-5 w-px bg-[var(--header-line)]" />
      {userName ? (
        <Link href="/profile" className={PROFILE_LINK} title="Мой профиль">
          <span className="block max-w-[12rem] truncate">{userName}</span>
        </Link>
      ) : null}
      <SignOutForm logoutAction={logoutAction} />
    </div>
  );
}

/** Drawer footer: theme + density only here on mobile (not on bottom bar). */
function DrawerChromeTools({
  userName,
  roleLabel,
  logoutAction,
}: {
  userName: string | null;
  roleLabel: string;
  logoutAction: () => Promise<void>;
}) {
  return (
    <div className="mt-auto flex flex-col gap-1 border-t border-[var(--header-line)] pt-3">
      <div className="flex items-center gap-1">
        <ThemeToggle />
        <TimesheetButton placement="sidebar" />
      </div>
      {userName ? (
        <Link href="/profile" className={PROFILE_LINK} title="Мой профиль">
          <span className="block truncate text-[var(--header-ink)]">{userName}</span>
          <span className="block text-xs">{roleLabel}</span>
        </Link>
      ) : null}
      <LayoutDensityToggle />
      <SignOutForm logoutAction={logoutAction} />
    </div>
  );
}

export function AppChrome({
  children,
  userName,
  roleLabel,
  manager,
  showBackup,
  payoutsAccess,
  allowedHrefs,
  logoutAction,
}: AppChromeProps) {
  const brand = useBrand();
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerPath, setDrawerPath] = useState(pathname);
  const [requestCount, setRequestCount] = useState(0);

  if (drawerPath !== pathname) {
    setDrawerPath(pathname);
    setDrawerOpen(false);
  }

  useEffect(() => {
    if (!manager) return;
    let stop = false;
    async function load() {
      const res = await fetch("/api/requests/count");
      if (!res.ok || stop) return;
      const data = (await res.json()) as { count?: number };
      setRequestCount(Number(data.count) || 0);
    }
    void load();
    const timer = window.setInterval(() => void load(), 30_000);
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
  }, [manager, pathname]);

  useEffect(() => {
    if (!drawerOpen) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setDrawerOpen(false);
    }
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [drawerOpen]);

  const navProps = {
    manager,
    showBackup,
    payoutsAccess,
    allowedHrefs,
  };
  const isPrintSheet = pathname.startsWith("/catalog/print-qr");

  if (isPrintSheet) {
    return <div className="qr-print-frame min-h-dvh bg-white text-black">{children}</div>;
  }

  return (
    <div className="app-frame">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-[100] focus:rounded-[var(--radius-sm)] focus:bg-[var(--accent)] focus:px-3 focus:py-2 focus:text-[var(--accent-ink)]"
      >
        К содержимому
      </a>
      <header className="app-topnav">
        <SidebarBrand />
        <AppNav {...navProps} variant="top" />
        <DesktopChromeTools userName={userName} logoutAction={logoutAction} />
      </header>

      <header className="app-topbar">
        <Link href="/calendar" className="flex min-w-0 items-center gap-2">
          <span className="brand-logo-slot flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-[var(--radius-md)]">
            <BrandLogo size={32} src={brand.crmLogoUrl} alt={brand.crmName} />
          </span>
          <span className="truncate text-sm font-medium text-[var(--header-ink)]">
            {brand.crmName}
          </span>
        </Link>
      </header>

      <div
        className={`app-drawer${drawerOpen ? " is-open" : ""}`}
        role="dialog"
        aria-modal={drawerOpen}
        aria-hidden={!drawerOpen}
        aria-label="Меню"
        {...(!drawerOpen ? { inert: true } : {})}
      >
        <button
          type="button"
          className="app-drawer-overlay"
          tabIndex={drawerOpen ? 0 : -1}
          aria-label="Закрыть меню"
          onClick={() => setDrawerOpen(false)}
        />
        <aside className="app-drawer-panel">
          <div className="mb-1 flex items-center justify-between gap-2">
            <SidebarBrand />
            <button
              type="button"
              className="tap-target flex size-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--header-muted)] hover:bg-[var(--header-hover)] hover:text-[var(--header-ink)]"
              aria-label="Закрыть"
              tabIndex={drawerOpen ? 0 : -1}
              onClick={() => setDrawerOpen(false)}
            >
              <IconX size={ICON_SIZE.lg} />
            </button>
          </div>
          <AppNav {...navProps} />
          <DrawerChromeTools
            userName={userName}
            roleLabel={roleLabel}
            logoutAction={logoutAction}
          />
        </aside>
      </div>

      <main id="main-content" className="app-main">
        {children}
      </main>
      <PresencePing />
      <HomeScreenPrompt />

      <nav className="app-bottombar" aria-label="Нижнее меню">
        <Link
          href="/calendar"
          className={`app-bottombar-btn${pathname.startsWith("/calendar") ? " is-active" : ""}`}
          aria-label="Календарь"
          title="Календарь"
        >
          <IconCalendar size={ICON_SIZE.bar} />
        </Link>

        <TimesheetButton placement="bottom" />

        {manager ? (
          <Link
            href="/requests"
            className={`app-bottombar-btn relative${pathname.startsWith("/requests") ? " is-active" : ""}`}
            aria-label={requestCount > 0 ? `Заявки, новых ${requestCount}` : "Заявки"}
            title="Заявки"
          >
            <IconInbox size={ICON_SIZE.bar} />
            {requestCount > 0 ? (
              <span className="app-bottombar-count">
                {requestCount > 9 ? "9+" : requestCount}
              </span>
            ) : null}
          </Link>
        ) : (
          <Link
            href="/payroll"
            className={`app-bottombar-btn${pathname.startsWith("/payroll") ? " is-active" : ""}`}
            aria-label="Моя ЗП"
            title="Моя ЗП"
          >
            <IconWallet size={ICON_SIZE.bar} />
          </Link>
        )}

        <button
          type="button"
          className={`app-bottombar-btn${drawerOpen ? " is-active" : ""}`}
          aria-label={drawerOpen ? "Закрыть меню" : "Все разделы"}
          aria-expanded={drawerOpen}
          onClick={(e) => {
            e.stopPropagation();
            setDrawerOpen((open) => !open);
          }}
        >
          <IconMenu size={ICON_SIZE.bar} />
        </button>
      </nav>
    </div>
  );
}
