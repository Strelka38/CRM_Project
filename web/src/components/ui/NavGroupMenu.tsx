"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { cn } from "./cn";
import { IconChevronDown } from "./icons";

export type NavGroupItem = {
  href: string;
  label: string;
  exactActive?: boolean;
};

const ITEM_BASE =
  "flex items-center rounded-[var(--radius-sm)] px-2.5 py-1.5 text-sm transition-colors duration-[var(--duration-fast)]";
const ITEM_IDLE =
  "text-[var(--header-muted)] hover:bg-[var(--header-hover)] hover:text-[var(--header-ink)]";
const ITEM_ACTIVE = "bg-[var(--header-active-bg)] font-medium text-[var(--header-ink)]";

/**
 * Раздел верхнего меню с подпунктами. top — выпадает по наведению/клику,
 * sidebar (ящик на телефоне) — раскрывается списком и сам открыт,
 * если внутри текущая страница.
 */
export function NavGroupMenu({
  label,
  items,
  active,
  isItemActive,
  variant = "sidebar",
  align = "left",
}: {
  label: string;
  items: readonly NavGroupItem[];
  /** Текущая страница внутри раздела. */
  active: boolean;
  isItemActive: (item: NavGroupItem) => boolean;
  variant?: "sidebar" | "top";
  align?: "left" | "right";
}) {
  const pathname = usePathname();
  const top = variant === "top";
  const [open, setOpen] = useState(!top && active);
  const [seenPath, setSeenPath] = useState(pathname);
  const rootRef = useRef<HTMLDivElement>(null);

  if (seenPath !== pathname) {
    setSeenPath(pathname);
    if (top) setOpen(false);
    else if (active) setOpen(true);
  }

  useEffect(() => {
    if (!top || !open) return;
    function onDoc(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, top]);

  if (items.length === 0) return null;

  const links = items.map((item) => (
    <Link
      key={item.href}
      href={item.href}
      aria-current={isItemActive(item) ? "page" : undefined}
      className={cn(
        ITEM_BASE,
        !top && "w-full",
        isItemActive(item) ? ITEM_ACTIVE : ITEM_IDLE,
      )}
    >
      {item.label}
    </Link>
  ));

  return (
    <div
      ref={rootRef}
      className={top ? "relative" : undefined}
      onMouseEnter={top ? () => setOpen(true) : undefined}
      onMouseLeave={top ? () => setOpen(false) : undefined}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup={top ? "true" : undefined}
        onClick={() => (top ? setOpen(true) : setOpen((v) => !v))}
        className={cn(
          ITEM_BASE,
          "gap-1 text-left",
          top ? "whitespace-nowrap" : "w-full justify-between",
          top && active
            ? ITEM_ACTIVE
            : top && open
              ? "bg-[var(--header-hover)] text-[var(--header-ink)]"
              : !top && active
                ? "font-medium text-[var(--header-ink)] hover:bg-[var(--header-hover)]"
                : ITEM_IDLE,
        )}
      >
        {label}
        <IconChevronDown
          size={14}
          className={cn(
            "shrink-0 opacity-60 transition-transform duration-[var(--duration-fast)]",
            open && "rotate-180",
          )}
        />
      </button>
      {open && !top ? (
        <div className="ml-3 mt-0.5 flex flex-col border-l border-[var(--header-line)] pl-2">
          {links}
        </div>
      ) : null}
      {open && top ? (
        <div className={cn("absolute top-full z-50 pt-1", align === "right" ? "right-0" : "left-0")}>
          <div className="flex min-w-48 flex-col rounded-[var(--radius-md)] border border-[var(--header-line)] bg-[var(--bg-elevated)] p-1 shadow-[var(--shadow-overlay)]">
            {links}
          </div>
        </div>
      ) : null}
    </div>
  );
}
