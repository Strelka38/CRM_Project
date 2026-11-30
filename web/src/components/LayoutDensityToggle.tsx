"use client";

import { useLayoutDensity } from "@/components/LayoutDensityProvider";
import { cn } from "@/lib/cn";
import { ICON_SIZE, IconDeviceMobile } from "@/components/ui/icons";

export function LayoutDensityToggle({
  className,
  compact = false,
}: {
  className?: string;
  compact?: boolean;
}) {
  const { mode, showingDesktop, setMode } = useLayoutDensity();
  const toMobile = showingDesktop;

  return (
    <div className={cn("flex flex-col items-stretch gap-0.5", className)}>
      <button
        type="button"
        onClick={() => setMode(toMobile ? "mobile" : "desktop")}
        aria-label={toMobile ? "Мобильная версия" : "Полная версия"}
        title={toMobile ? "Мобильная версия" : "Полная версия"}
        className={cn(
          "rounded-md text-[var(--header-muted)] transition-colors hover:bg-[var(--header-hover)] hover:text-[var(--header-ink)]",
          toMobile
            ? "flex h-9 w-9 items-center justify-center"
            : cn(
                "px-2 py-1.5 text-left text-xs",
                compact && "px-2 py-1",
              ),
        )}
      >
        {toMobile ? <IconDeviceMobile size={ICON_SIZE.lg} /> : "Полная версия"}
      </button>
      {!compact && mode !== "auto" ? (
        <button
          type="button"
          onClick={() => setMode("auto")}
          className="rounded-md px-2 py-1 text-left text-caption text-[var(--header-muted)]/80 hover:text-[var(--header-ink)]"
        >
          Авто
        </button>
      ) : null}
    </div>
  );
}
