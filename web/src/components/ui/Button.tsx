import { cva, type VariantProps } from "class-variance-authority";
import type { ButtonHTMLAttributes } from "react";
import { cn } from "./cn";

/*
 * Кнопки: радиус 6px, без «таблеток», без теней. Главная — одна на экран.
 * Состояния одинаковые для всех вариантов: hover — тон фона, focus-visible —
 * кольцо акцента, active — лёгкое нажатие, disabled — 50% и без указателя.
 */
const buttonVariants = cva(
  "inline-flex select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--radius-sm)] font-medium transition-[background-color,border-color,color,opacity] duration-[var(--duration-fast)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] active:translate-y-px disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50",
  {
    variants: {
      variant: {
        primary:
          "bg-[var(--accent)] text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]",
        secondary:
          "border border-[var(--hairline-strong)] bg-transparent text-[var(--ink)] hover:bg-[var(--header-hover)]",
        ghost:
          "text-[var(--muted)] hover:bg-[var(--header-hover)] hover:text-[var(--ink)]",
        outline:
          "border border-[var(--line)] bg-[var(--panel)] text-[var(--ink)] hover:bg-[var(--panel-muted)]",
        icon: "shrink-0 text-[var(--muted)] hover:bg-[var(--header-hover)] hover:text-[var(--ink)]",
        danger:
          "bg-[var(--danger)] text-[var(--danger-ink)] hover:bg-[var(--danger-hover)]",
        "danger-ghost":
          "text-[var(--danger)] hover:bg-[var(--danger-soft)]",
      },
      size: {
        sm: "h-8 min-h-[max(2rem,var(--tap-min))] px-3 text-xs",
        md: "h-10 min-h-[max(2.5rem,var(--tap-min))] px-4 text-sm",
        lg: "h-12 min-h-[max(3rem,var(--tap-min))] px-5 text-sm",
        /** Квадратная иконочная кнопка 32px, на телефоне — до тапзоны. */
        square:
          "size-8 min-h-[max(2rem,var(--tap-min))] min-w-[max(2rem,var(--tap-min))] p-0",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  },
);

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> &
  VariantProps<typeof buttonVariants>;

export function Button({
  className,
  variant,
  size,
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}

export { buttonVariants };
