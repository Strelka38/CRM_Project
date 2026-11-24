"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";

const LINKS = [
  { href: "/users", label: "Список", exact: true },
  { href: "/users/activity", label: "Активность", exact: false },
] as const;

export function UsersDirectoryNav() {
  const pathname = usePathname();
  return (
    <nav className="mt-4 flex gap-1" aria-label="Раздел пользователей">
      {LINKS.map((link) => {
        const active = link.exact
          ? pathname === link.href
          : pathname.startsWith(link.href);
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "rounded-md px-2.5 py-1.5 text-sm",
              active
                ? "bg-[var(--header-active-bg)] font-medium text-[var(--ink)]"
                : "text-[var(--muted)] hover:bg-[var(--header-hover)] hover:text-[var(--ink)]",
            )}
          >
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}
