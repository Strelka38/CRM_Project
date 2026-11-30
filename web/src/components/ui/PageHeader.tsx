import type { ReactNode } from "react";
import { cn } from "./cn";

/**
 * Заголовок страницы. Подзаголовок — одна строка пояснения, не абзац.
 * eyebrow оставлен для совместимости: по умолчанию его нет.
 */
export function PageHeader({
  title,
  subtitle,
  eyebrow,
  actions,
  className,
}: {
  title: string;
  subtitle?: string;
  eyebrow?: string;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <header
      className={cn(
        "mb-5 flex flex-wrap items-end justify-between gap-x-4 gap-y-3",
        className,
      )}
    >
      <div className="min-w-0">
        {eyebrow ? <p className="ui-label mb-1">{eyebrow}</p> : null}
        <h1 className="text-h1 font-medium tracking-tight text-[var(--ink)]">
          {title}
        </h1>
        {subtitle ? (
          <p className="mt-1 max-w-prose text-sm text-[var(--muted)]">{subtitle}</p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      ) : null}
    </header>
  );
}
