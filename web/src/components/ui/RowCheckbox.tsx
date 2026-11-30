"use client";

import { useLayoutEffect, useRef } from "react";

type Props = {
  checked: boolean;
  label: string;
  onToggle: (shiftKey: boolean) => void;
  /** id строки. Вместе с onRange включает протяжку от строки до строки. */
  selectId?: string;
  onRange?: (fromId: string, toId: string) => void;
  className?: string;
};

function rowKeyAt(x: number, y: number): string {
  const node = document.elementFromPoint(x, y);
  if (!(node instanceof Element)) return "";
  return node.closest("[data-select-key]")?.getAttribute("data-select-key") ?? "";
}

/** Чекбокс строки. Shift и протяжка пальцем передают диапазон и не выделяют текст. */
export function RowCheckbox({
  checked,
  label,
  onToggle,
  selectId,
  onRange,
  className = "size-4 accent-[var(--accent)]",
}: Props) {
  const drag = useRef<string | null>(null);
  const dragged = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const checkedRef = useRef(checked);

  // preventDefault на клике отменяет родное переключение, и браузер
  // возвращает checked к старому значению уже после рендера. Пока фокус
  // на чекбоксе, :checked не срабатывает и строка не подсвечивается.
  useLayoutEffect(() => {
    checkedRef.current = checked;
    const input = inputRef.current;
    if (input && input.checked !== checked) input.checked = checked;
  }, [checked]);

  function keepChecked(input: HTMLInputElement) {
    const apply = () => {
      input.checked = checkedRef.current;
    };
    queueMicrotask(apply);
    setTimeout(apply, 0);
  }

  return (
    <input
      ref={inputRef}
      type="checkbox"
      className={className}
      checked={checked}
      data-selected={checked ? "1" : undefined}
      aria-label={label}
      onMouseDown={(e) => {
        if (e.shiftKey) e.preventDefault();
      }}
      onPointerDown={(e) => {
        if (e.button !== 0 || !selectId || !onRange) return;
        drag.current = selectId;
        dragged.current = false;
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const from = drag.current;
        if (!from || !onRange) return;
        const key = rowKeyAt(e.clientX, e.clientY);
        if (!key || key === from) return;
        dragged.current = true;
        onRange(from, key);
      }}
      onPointerUp={() => {
        drag.current = null;
      }}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (dragged.current) {
          dragged.current = false;
          keepChecked(e.currentTarget);
          return;
        }
        onToggle(e.shiftKey);
        keepChecked(e.currentTarget);
      }}
      onChange={() => {}}
    />
  );
}
