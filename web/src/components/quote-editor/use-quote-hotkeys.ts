"use client";

import { useEffect, useEffectEvent } from "react";
import { isUndoHotkey } from "@/lib/editor-undo";

/**
 * ⌘Z на «Основном» и «Смете»; ⌘K и «/» — к поиску каталога.
 * Пока открыт модал, горячие клавиши не перехватываем.
 */
export function useQuoteHotkeys({
  quotePane,
  canEditQuote,
  exportOpen,
  templateOpen,
  fromTemplateOpen,
  duplicateOpen,
  deleteOpen,
  onUndo,
}: {
  quotePane: boolean;
  canEditQuote: boolean;
  exportOpen: boolean;
  templateOpen: boolean;
  fromTemplateOpen: boolean;
  duplicateOpen: boolean;
  deleteOpen: boolean;
  onUndo: () => boolean;
}) {
  const undo = useEffectEvent(onUndo);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (
        quotePane &&
        !exportOpen &&
        !templateOpen &&
        !fromTemplateOpen &&
        !duplicateOpen &&
        !deleteOpen &&
        isUndoHotkey(e)
      ) {
        if (undo()) e.preventDefault();
        return;
      }
      if (!canEditQuote || exportOpen || templateOpen || fromTemplateOpen) return;
      const el = e.target as HTMLElement | null;
      const inField =
        !!el &&
        (el.tagName === "INPUT" ||
          el.tagName === "TEXTAREA" ||
          el.tagName === "SELECT" ||
          el.isContentEditable);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        document.getElementById("quote-catalog-search")?.focus();
        return;
      }
      if (!inField && e.key === "/") {
        e.preventDefault();
        document.getElementById("quote-catalog-search")?.focus();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    canEditQuote,
    quotePane,
    exportOpen,
    templateOpen,
    fromTemplateOpen,
    duplicateOpen,
    deleteOpen,
  ]);
}
