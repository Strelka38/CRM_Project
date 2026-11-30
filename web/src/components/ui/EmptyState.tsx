import type { ReactNode } from "react";
import { cn } from "./cn";
import { ICON_SIZE, IconInbox, type AppIcon } from "./icons";

export function EmptyState({
  title,
  description,
  action,
  className,
  icon: Icon = IconInbox,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
  /** Иконка из ui/icons. null — без иконки (внутри плотных таблиц). */
  icon?: AppIcon | null;
}) {
  return (
    <div
      role="status"
      className={cn(
        "mx-auto flex max-w-sm flex-col items-center px-6 py-12 text-center",
        className,
      )}
    >
      {Icon ? (
        <Icon size={ICON_SIZE.lg} className="mb-3 text-[var(--muted)]" />
      ) : null}
      <p className="text-sm font-medium text-[var(--ink)]">{title}</p>
      {description && (
        <p className="mt-1 max-w-sm text-sm text-[var(--muted)]">{description}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
