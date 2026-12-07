"use client";

import { useEffect, useId } from "react";
import { createPortal } from "react-dom";
import { PdfFitPages } from "@/components/PdfFitPages";
import { ICON_SIZE, IconX } from "@/components/ui/icons";

/** Страницы PDF коммерческого предложения по ширине области, без отдельной вёрстки. */
export function QuotePdfSheet({
  url,
  filename,
  title,
  loading = false,
  error = "",
  onClose,
  variant = "page",
}: {
  url: string | null;
  filename: string;
  title: string;
  loading?: boolean;
  error?: string;
  onClose?: () => void;
  variant?: "page" | "modal";
}) {
  const titleId = useId();

  useEffect(() => {
    if (variant !== "modal" || !onClose) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose?.();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [variant, onClose]);

  const body = (
    <div className="flex min-h-0 w-full min-w-0 flex-1 flex-col overflow-hidden bg-[var(--panel)]">
      <div className="flex w-full min-w-0 items-center gap-2 border-b border-[var(--line)] px-3 py-1.5 sm:px-4">
        {onClose ? (
          <button
            type="button"
            aria-label="Закрыть"
            className="inline-flex h-11 shrink-0 items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--line)] bg-[var(--bg)] px-2.5 text-sm text-[var(--ink)]"
            onClick={onClose}
          >
            <IconX size={ICON_SIZE.md} />
            Закрыть
          </button>
        ) : null}
        <div className="min-w-0 flex-1">
          <p id={titleId} className="truncate text-sm font-medium text-[var(--ink)]">
            {title}
          </p>
          {variant === "modal" ? (
            <p className="truncate text-xs text-[var(--muted)]">Предпросмотр PDF</p>
          ) : null}
        </div>
        {url ? (
          <a
            href={url}
            download={filename}
            className="inline-flex h-11 shrink-0 items-center px-1 text-sm text-[var(--accent)]"
          >
            Скачать
          </a>
        ) : null}
      </div>
      <div className="min-h-0 min-w-0 flex-1 overflow-hidden">
        {loading ? (
          <p className="p-3 text-sm text-[var(--muted)]">Собираем предложение…</p>
        ) : null}
        {error ? <p className="p-3 text-sm text-[var(--danger)]">{error}</p> : null}
        {url ? <PdfFitPages url={url} /> : null}
      </div>
    </div>
  );

  if (variant === "page") {
    return (
      <div className="flex h-dvh min-h-0 w-full flex-col overflow-hidden bg-[var(--panel)] pt-[env(safe-area-inset-top)]">
        {body}
      </div>
    );
  }

  if (typeof document === "undefined") return null;
  return createPortal(
    <div
      className="fixed inset-0 z-[130] flex items-stretch justify-center bg-black/50 sm:items-center sm:p-4"
      onClick={onClose}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="flex h-[100dvh] max-h-[100dvh] w-full min-w-0 max-w-full flex-col overflow-hidden bg-[var(--panel)] pt-[env(safe-area-inset-top)] sm:h-[min(90dvh,52rem)] sm:max-w-4xl sm:rounded-xl sm:border sm:border-[var(--line)] sm:pt-0"
        onClick={(event) => event.stopPropagation()}
      >
        {body}
      </div>
    </div>,
    document.body,
  );
}
