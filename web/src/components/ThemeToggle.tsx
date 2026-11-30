"use client";

import { useTheme } from "@/components/ThemeProvider";
import { cn } from "@/components/ui/cn";
import { IconMoon, IconSun } from "@/components/ui/icons";
import { useIsClient } from "@/components/ui/useIsClient";

export function ThemeToggle({
  className,
  variant = "header",
}: {
  className?: string;
  variant?: "header" | "page";
}) {
  const { theme, toggleTheme } = useTheme();
  const mounted = useIsClient();
  const isDark = theme === "dark";
  const label = !mounted
    ? "Переключить тему"
    : isDark
      ? "Включить светлую тему"
      : "Включить тёмную тему";

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={label}
      title={label}
      className={cn(
        "tap-target flex size-9 shrink-0 items-center justify-center rounded-[var(--radius-sm)] transition-colors duration-[var(--duration-fast)]",
        variant === "header"
          ? "text-[var(--header-muted)] hover:bg-[var(--header-hover)] hover:text-[var(--header-ink)]"
          : "text-[var(--muted)] hover:bg-[var(--header-hover)] hover:text-[var(--ink)]",
        className,
      )}
    >
      {!mounted || isDark ? <IconSun size={18} /> : <IconMoon size={18} />}
    </button>
  );
}
