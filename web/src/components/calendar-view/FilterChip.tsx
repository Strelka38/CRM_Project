import { cn } from "@/components/ui/cn";

export function FilterChip({
  label,
  color,
  active,
  onToggle,
  showLabel,
  outlined,
  title,
  compact = false,
}: {
  label: string;
  color: string;
  active: boolean;
  onToggle: () => void;
  showLabel: boolean;
  outlined?: boolean;
  title?: string;
  /** Узкий ряд: подпись остаётся целым словом и не раздувает чип до квадрата. */
  compact?: boolean;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      aria-label={showLabel ? undefined : title ?? label}
      title={title ?? label}
      onClick={onToggle}
      className={cn(
        "inline-flex items-center justify-center rounded-full transition-opacity hover:text-[var(--ink)]",
        showLabel
          ? compact
            ? "min-w-min max-w-full shrink-0 gap-1 whitespace-nowrap px-0.5 py-1.5 text-caption"
            : "gap-1.5 whitespace-nowrap px-1 py-0.5 text-caption"
          : "size-7",
        active ? "text-[var(--muted)]" : "text-[var(--muted)]/40 opacity-50",
      )}
    >
      <span
        className={cn(
          "inline-block shrink-0 rounded-full",
          showLabel ? "size-2.5" : "size-3",
        )}
        // Без подписи заливка/обводка — единственный признак включённого фильтра.
        style={
          outlined
            ? showLabel || active
              ? {
                  background: "var(--panel)",
                  boxShadow: "inset 0 0 0 1px var(--bg), 0 0 0 1px var(--ink)",
                }
              : { boxShadow: "inset 0 0 0 1.5px var(--ink)" }
            : showLabel || active
              ? { background: color }
              : { boxShadow: `inset 0 0 0 1.5px ${color}` }
        }
      />
      {showLabel ? label : null}
    </button>
  );
}
