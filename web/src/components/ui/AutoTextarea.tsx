"use client";

import {
  useLayoutEffect,
  useRef,
  type TextareaHTMLAttributes,
} from "react";
import { cn } from "@/lib/cn";

type Props = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "rows"> & {
  /** Потолок в пикселях. Дальше поле прокручивается, а не растягивает страницу. */
  maxHeight?: number;
};

function scrollParent(el: HTMLElement): HTMLElement | null {
  let node = el.parentElement;
  while (node && node !== document.body && node !== document.documentElement) {
    const oy = getComputedStyle(node).overflowY;
    if (
      (oy === "auto" || oy === "scroll" || oy === "overlay") &&
      node.scrollHeight > node.clientHeight + 1
    ) {
      return node;
    }
    node = node.parentElement;
  }
  return null;
}

/** Высота следует за текстом: пустое поле — одна строка, длинное — по содержимому. */
export function AutoTextarea({
  className,
  value,
  maxHeight = 640,
  onChange,
  ...props
}: Props) {
  const ref = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const el: HTMLTextAreaElement = node;
    let width = -1;

    function fit() {
      if (el.clientWidth === 0) return;
      const scroller = scrollParent(el);
      const scrollTop = scroller?.scrollTop ?? 0;
      el.style.height = "auto";
      const full = el.scrollHeight;
      el.style.height = `${Math.min(full, maxHeight)}px`;
      el.style.overflowY = full > maxHeight ? "auto" : "hidden";
      if (scroller && scroller.scrollTop !== scrollTop) {
        scroller.scrollTop = scrollTop;
      }
    }

    fit();
    width = el.clientWidth;
    const observer = new ResizeObserver(() => {
      if (el.clientWidth === 0 || el.clientWidth === width) return;
      width = el.clientWidth;
      fit();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [value, maxHeight]);

  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      onChange={onChange}
      className={cn("resize-none overflow-hidden", className)}
      {...props}
    />
  );
}
