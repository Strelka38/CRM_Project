"use client";

import { useCallback, useEffect, useEffectEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { readViewMemory, writeViewMemory } from "@/lib/view-memory";
import {
  mobilePaneFallback,
  parseEditorPane,
  restoredEditorPane,
  type EditorPane,
} from "./panes";

function withPane(prev: Set<EditorPane>, pane: EditorPane) {
  if (prev.has(pane)) return prev;
  const next = new Set(prev);
  next.add(pane);
  return next;
}

/**
 * Раздел карточки сметы: из `?tab=`, иначе запомненный на время сессии.
 * `openedPanes` — разделы, которые уже открывали: их держим смонтированными.
 */
export function useEditorPane({
  quoteId,
  initialPane,
  isManager,
  viewQuote,
  isMobile,
}: {
  quoteId: string;
  initialPane: string | null;
  isManager: boolean;
  viewQuote: boolean;
  isMobile: boolean;
}) {
  const router = useRouter();
  const memoryKey = `quote.pane.${quoteId}`;
  // Читать память при первом рендере безопасно: до загрузки сметы разметка
  // от раздела не зависит, а на сервере память всегда пустая.
  const [editorPane, setEditorPane] = useState<EditorPane>(
    () =>
      restoredEditorPane(
        initialPane,
        readViewMemory<EditorPane>(memoryKey),
        isManager,
        viewQuote,
      ) ?? parseEditorPane(initialPane, isManager, viewQuote),
  );
  const [openedPanes, setOpenedPanes] = useState<Set<EditorPane>>(
    () => withPane(new Set([parseEditorPane(initialPane, isManager, viewQuote)]), editorPane),
  );

  const syncKey = `${initialPane ?? ""}|${isManager}|${viewQuote}|${memoryKey}`;
  const [syncedKey, setSyncedKey] = useState(syncKey);
  if (syncedKey !== syncKey) {
    setSyncedKey(syncKey);
    const pane = restoredEditorPane(
      initialPane,
      readViewMemory<EditorPane>(memoryKey),
      isManager,
      viewQuote,
    );
    if (pane) {
      setEditorPane(pane);
      setOpenedPanes((prev) => withPane(prev, pane));
    }
  }

  const [redirect, setRedirect] = useState<{ pane: EditorPane } | null>(null);
  const mobileFallback = isMobile ? mobilePaneFallback(editorPane, viewQuote) : null;
  if (mobileFallback) {
    setEditorPane(mobileFallback);
    setOpenedPanes((prev) => withPane(prev, mobileFallback));
    setRedirect({ pane: mobileFallback });
  }

  useEffect(() => {
    if (!initialPane) return;
    writeViewMemory(memoryKey, parseEditorPane(initialPane, isManager, viewQuote));
  }, [initialPane, isManager, viewQuote, memoryKey]);

  const rememberPaneUrl = useCallback(
    (next: EditorPane) => {
      writeViewMemory(memoryKey, next);
      const params = new URLSearchParams();
      if (next !== "quote") params.set("tab", next);
      const qs = params.toString();
      router.replace(`/quotes/${quoteId}${qs ? `?${qs}` : ""}`, { scroll: false });
    },
    [memoryKey, quoteId, router],
  );

  const syncRedirect = useEffectEvent((pane: EditorPane) => rememberPaneUrl(pane));
  useEffect(() => {
    if (redirect) syncRedirect(redirect.pane);
  }, [redirect]);

  const goToPane = useCallback(
    (next: EditorPane) => {
      setEditorPane(next);
      setOpenedPanes((prev) => withPane(prev, next));
      rememberPaneUrl(next);
    },
    [rememberPaneUrl],
  );

  return { editorPane, openedPanes, goToPane };
}
