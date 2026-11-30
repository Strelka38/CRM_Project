"use client";

import { useEffect, useEffectEvent, useState } from "react";

/**
 * Подсказки по мере ввода: запрос уходит после паузы.
 * Пустой requestKey — запроса нет, список пуст.
 */
export function useDebouncedSearch<T>(
  requestKey: string,
  search: () => Promise<T[]>,
  onResults?: () => void,
  delayMs = 180,
): { items: T[]; loading: boolean } {
  const [found, setFound] = useState<{ key: string; items: T[] }>({
    key: "",
    items: [],
  });
  if (!requestKey && found.items.length > 0) {
    setFound({ key: "", items: [] });
  }
  const runSearch = useEffectEvent(search);
  const notifyResults = useEffectEvent(() => onResults?.());

  useEffect(() => {
    if (!requestKey) return;
    const t = setTimeout(async () => {
      const items = await runSearch();
      setFound({ key: requestKey, items });
      notifyResults();
    }, delayMs);
    return () => clearTimeout(t);
  }, [requestKey, delayMs]);

  return {
    items: requestKey ? found.items : [],
    loading: Boolean(requestKey) && found.key !== requestKey,
  };
}
