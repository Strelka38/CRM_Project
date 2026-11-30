import type { ReactNode } from "react";
import { cn } from "./cn";
import {
  LIFECYCLE_LABELS,
  type LifecycleStatus,
} from "@/lib/lifecycle";

export {
  LIFECYCLE_LABELS,
  LIFECYCLE_STATUSES,
  lifecycleLabel,
  type LifecycleStatus,
} from "@/lib/lifecycle";

const BADGE_BASE =
  "inline-flex h-5 shrink-0 items-center gap-1 whitespace-nowrap rounded-[var(--radius-xs)] px-1.5 text-caption font-medium";

const lifecycleStyles: Record<LifecycleStatus, string> = {
  CALCULATED:
    "bg-[var(--lifecycle-calculated)]/15 text-[var(--lifecycle-calculated)]",
  CONFIRMED:
    "bg-[var(--lifecycle-confirmed)]/15 text-[var(--lifecycle-confirmed)]",
  CANCELLED:
    "bg-[var(--lifecycle-cancelled)]/15 text-[var(--lifecycle-cancelled)]",
  COMPLETED:
    "bg-[var(--lifecycle-completed)]/15 text-[var(--lifecycle-completed)]",
};

const lifecycleColors: Record<LifecycleStatus, string> = {
  CALCULATED: "var(--lifecycle-calculated)",
  CONFIRMED: "var(--lifecycle-confirmed)",
  CANCELLED: "var(--lifecycle-cancelled)",
  COMPLETED: "var(--lifecycle-completed)",
};

export function StatusBadge({
  status,
  label,
  className,
}: {
  status: LifecycleStatus;
  label?: string;
  className?: string;
}) {
  return (
    <span className={cn(BADGE_BASE, lifecycleStyles[status], className)}>
      {label ?? LIFECYCLE_LABELS[status]}
    </span>
  );
}

export function lifecycleColor(status: LifecycleStatus) {
  return lifecycleColors[status];
}

export type BadgeTone = "neutral" | "accent" | "success" | "warning" | "danger";

const toneStyles: Record<BadgeTone, string> = {
  neutral: "bg-[var(--panel-muted)] text-[var(--muted)]",
  accent: "bg-[var(--selected)] text-[var(--accent-text)]",
  success: "bg-[var(--success)]/15 text-[var(--success)]",
  warning: "bg-[var(--warning)]/15 text-[var(--warning)]",
  danger: "bg-[var(--danger)]/15 text-[var(--danger)]",
};

/** Метка-состояние: короткий текст на тонком тоне, без рамки и без таблетки. */
export function Badge({
  tone = "neutral",
  className,
  children,
}: {
  tone?: BadgeTone;
  className?: string;
  children: ReactNode;
}) {
  return <span className={cn(BADGE_BASE, toneStyles[tone], className)}>{children}</span>;
}
