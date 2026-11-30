"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "./cn";
import { IconX } from "./icons";
import { useIsClient } from "./useIsClient";

type ModalProps = {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  className?: string;
  overlayClassName?: string;
  /** Кнопки внизу окна, справа. Главное действие — последним. */
  footer?: ReactNode;
  /** alertdialog — подтверждения: читалка объявляет окно сразу. */
  role?: "dialog" | "alertdialog";
  /** id элемента с описанием, для aria-describedby. */
  describedBy?: string;
};

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function Modal({
  open,
  onClose,
  title,
  children,
  className,
  overlayClassName,
  footer,
  role = "dialog",
  describedBy,
}: ModalProps) {
  const isClient = useIsClient();
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const restore = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    if (panel && !panel.contains(document.activeElement)) {
      const auto = panel.querySelector<HTMLElement>("[autofocus], [data-autofocus]");
      (auto ?? panel).focus();
    }

    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key !== "Tab" || !panelRef.current) return;
      const items = [...panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
      if (items.length === 0) return;
      const first = items[0]!;
      const last = items[items.length - 1]!;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
      if (restore && document.contains(restore)) restore.focus();
    };
  }, [open]);

  if (!open || !isClient) return null;

  return createPortal(
    <div
      className={cn(
        "fixed inset-0 z-[60] flex items-center justify-center bg-[var(--overlay)] p-4",
        overlayClassName,
      )}
      onClick={onClose}
    >
      <div
        ref={panelRef}
        role={role}
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-describedby={describedBy}
        tabIndex={-1}
        className={cn(
          "animate-fade-up max-h-[min(90dvh,100%)] w-full max-w-lg overflow-y-auto rounded-[var(--radius-lg)] border border-[var(--line)] bg-[var(--panel)] p-5 shadow-[var(--shadow-overlay)] outline-none sm:p-6",
          className,
        )}
        onClick={(e) => e.stopPropagation()}
      >
        {title && (
          <header className="mb-4 flex items-start justify-between gap-3">
            <h2 id={titleId} className="text-title font-medium text-[var(--ink)]">
              {title}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Закрыть"
              className="tap-target -mr-1.5 -mt-1 flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-[var(--muted)] transition-colors hover:bg-[var(--header-hover)] hover:text-[var(--ink)]"
            >
              <IconX />
            </button>
          </header>
        )}
        {children}
        {footer ? (
          <footer className="mt-6 flex flex-wrap items-center justify-end gap-2">
            {footer}
          </footer>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}
