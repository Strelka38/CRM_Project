"use client";

type Props = {
  checked: boolean;
  label: string;
  onToggle: (shiftKey: boolean) => void;
  className?: string;
};

/** Чекбокс строки: Shift+клик передаётся наружу и не выделяет текст. */
export function RowCheckbox({
  checked,
  label,
  onToggle,
  className = "size-4 accent-[var(--accent)]",
}: Props) {
  return (
    <input
      type="checkbox"
      className={className}
      checked={checked}
      aria-label={label}
      onMouseDown={(e) => {
        if (e.shiftKey) e.preventDefault();
      }}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onToggle(e.shiftKey);
      }}
      onChange={() => {}}
    />
  );
}
