import { cn } from "@/lib/cn";

export function FilterChip({
  label,
  color,
  active,
  onToggle,
  title,
}: {
  label: string;
  color: string;
  active: boolean;
  onToggle: () => void;
  title?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      title={title}
      onClick={onToggle}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-1 py-0.5 text-caption transition-opacity hover:text-[var(--ink)]",
        active ? "text-[var(--muted)]" : "text-[var(--muted)]/40 opacity-50",
      )}
    >
      <span
        className="inline-block size-2.5 shrink-0 rounded-full"
        style={{ background: color }}
      />
      {label}
    </button>
  );
}
