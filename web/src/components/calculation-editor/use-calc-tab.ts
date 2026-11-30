"use client";

import { useEffect, useRef, useState } from "react";
import type { CalcTabId } from "@/components/CalcTabs";
import { readViewMemory, writeViewMemory } from "@/lib/view-memory";
import { navTab, STAFF_ANCHOR } from "./tab";

type TabState = {
  /** quoteId + ?tab=, для которых уже применён переход. */
  source: string;
  tab: CalcTabId;
  seq: number;
  /** Номер отложенной прокрутки к сотрудникам; null — не крутить. */
  scrollId: number | null;
};

function readNavTab(memoryKey: string, initialTab: CalcTabId | undefined) {
  return navTab({
    hash: typeof window === "undefined" ? "" : window.location.hash,
    initialTab,
    stored: readViewMemory<CalcTabId>(memoryKey),
  });
}

/**
 * Активная вкладка калькуляции. Переход (якорь, ?tab=, память сессии)
 * применяется при открытии и при смене quoteId / ?tab= без перемонтирования.
 */
export function useCalcTab(
  quoteId: string,
  initialTab: CalcTabId | undefined,
  ready: boolean,
) {
  const memoryKey = `calc.tab.${quoteId}`;
  const source = `${quoteId}|${initialTab ?? ""}`;
  const [state, setState] = useState<TabState>(() => {
    const tab = readNavTab(memoryKey, initialTab) ?? "estimate";
    const staff = tab === "staff";
    return { source, tab, seq: staff ? 1 : 0, scrollId: staff ? 1 : null };
  });

  if (state.source !== source) {
    const next = readNavTab(memoryKey, initialTab);
    if (next == null) {
      setState({ ...state, source });
    } else {
      const seq = next === "staff" ? state.seq + 1 : state.seq;
      setState({
        source,
        tab: next,
        seq,
        scrollId: next === "staff" ? seq : null,
      });
    }
  }

  const { tab, scrollId } = state;

  useEffect(() => {
    writeViewMemory(memoryKey, tab);
  }, [memoryKey, tab]);

  const scrolledId = useRef(0);
  useEffect(() => {
    if (scrollId == null || scrollId === scrolledId.current) return;
    if (tab !== "staff" || !ready) return;
    const node = document.getElementById(STAFF_ANCHOR);
    if (!node) return;
    scrolledId.current = scrollId;
    requestAnimationFrame(() => node.scrollIntoView({ block: "start" }));
  }, [tab, ready, scrollId]);

  function selectTab(next: CalcTabId) {
    setState((prev) => ({ ...prev, tab: next }));
  }

  return { tab, selectTab };
}
