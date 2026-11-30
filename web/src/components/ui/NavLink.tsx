"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { cn } from "./cn";

export function NavLink({
  href,
  children,
  className,
}: {
  href: string;
  children: ReactNode;
  className?: string;
}) {
  const pathname = usePathname();
  const active = pathname === href || pathname.startsWith(`${href}/`);

  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex items-center rounded-[var(--radius-sm)] px-2.5 py-1.5 text-sm transition-colors duration-[var(--duration-fast)]",
        active
          ? "bg-[var(--header-active-bg)] font-medium text-[var(--header-ink)]"
          : "text-[var(--header-muted)] hover:bg-[var(--header-hover)] hover:text-[var(--header-ink)]",
        className,
      )}
    >
      {children}
    </Link>
  );
}
