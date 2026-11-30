"use client";

import { useState, type ReactNode } from "react";
import { cn } from "./cn";
import { IconChevronDown } from "./icons";
import { useIsClient } from "./useIsClient";

function readOpen(key: string, fallback: boolean) {
  try {
    const raw = localStorage.getItem(key);
    if (raw === "1") return true;
    if (raw === "0") return false;
  } catch {
    /* ignore */
  }
  return fallback;
}

/**
 * Длинные предупреждения (склад, незакрытые слоты) сворачиваются в одну строку.
 * Состояние помнит localStorage — и на телефоне, и на десктопе.
 */
export function CollapsibleNotice({
  storageKey,
  title,
  summary,
  defaultOpen = false,
  className,
  headerClassName,
  children,
}: {
  storageKey: string;
  title: string;
  summary?: string;
  defaultOpen?: boolean;
  className?: string;
  headerClassName?: string;
  children: ReactNode;
}) {
  const isClient = useIsClient();
  const [override, setOverride] = useState<{ key: string; open: boolean } | null>(
    null,
  );
  const open =
    override?.key === storageKey
      ? override.open
      : isClient
        ? readOpen(storageKey, defaultOpen)
        : defaultOpen;

  function toggle() {
    const next = !open;
    setOverride({ key: storageKey, open: next });
    try {
      localStorage.setItem(storageKey, next ? "1" : "0");
    } catch {
      /* ignore */
    }
  }

  return (
    <div className={className}>
      <button
        type="button"
        aria-expanded={open}
        onClick={toggle}
        className={cn(
          "flex w-full items-center gap-2 px-3 py-2 text-left text-sm font-medium md:px-4",
          headerClassName,
        )}
      >
        <span className="min-w-0 flex-1">
          {title}
          {summary ? (
            <span className="ml-2 font-normal opacity-80">{summary}</span>
          ) : null}
        </span>
        <IconChevronDown
          className={cn(
            "shrink-0 transition-transform duration-150",
            open && "rotate-180",
          )}
        />
      </button>
      {open ? children : null}
    </div>
  );
}
