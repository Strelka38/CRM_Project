import type { HTMLAttributes } from "react";
import { cn } from "./cn";

/** Панель: одна линия по контуру, без тени. Карточку в карточку не вкладывать. */
export function Card({
  className,
  children,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "ui-card overflow-hidden rounded-[var(--radius-lg)] border border-[var(--line)] bg-[var(--panel)]",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}
