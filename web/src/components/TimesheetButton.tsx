"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

export const TIMESHEET_HREF = "/timesheet";
export const TIMESHEET_REFRESH_EVENT = "timesheet-refresh";

function IconClipboard() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden>
      <rect x="6" y="4" width="12" height="16" rx="2" />
      <path d="M9 4.5h6a1 1 0 0 0 1-1V3H8v.5a1 1 0 0 0 1 1z" />
      <path d="M9 10h6M9 14h4" />
    </svg>
  );
}

export function TimesheetButton({
  placement = "header",
}: {
  placement?: "header" | "sidebar" | "bottom";
}) {
  const pathname = usePathname();
  const [unseen, setUnseen] = useState(0);
  const active = pathname === TIMESHEET_HREF || pathname.startsWith(`${TIMESHEET_HREF}/`);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const res = await fetch("/api/me/timesheet");
      if (!res.ok || cancelled) return;
      const data = await res.json();
      if (!cancelled) setUnseen(Number(data.unseen) || 0);
    }
    void load();
    const t = setInterval(() => void load(), 30_000);
    function onRefresh() {
      void load();
    }
    window.addEventListener(TIMESHEET_REFRESH_EVENT, onRefresh);
    return () => {
      cancelled = true;
      clearInterval(t);
      window.removeEventListener(TIMESHEET_REFRESH_EVENT, onRefresh);
    };
  }, []);

  const className =
    placement === "bottom"
      ? `app-bottombar-btn relative${active ? " is-active" : ""}`
      : `relative inline-flex h-9 w-9 items-center justify-center rounded-md ${
          active
            ? "bg-[var(--header-active-bg)] text-[var(--ink)]"
            : "text-[var(--header-muted)] hover:bg-[var(--header-hover)] hover:text-[var(--header-ink)]"
        }`;

  return (
    <Link
      href={TIMESHEET_HREF}
      className={className}
      title="Табель"
      aria-label="Табель"
      aria-current={active ? "page" : undefined}
    >
      <IconClipboard />
      {unseen > 0 ? (
        <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-caption font-semibold leading-none text-[var(--accent-ink)]">
          {unseen > 99 ? "99" : unseen}
        </span>
      ) : null}
    </Link>
  );
}
