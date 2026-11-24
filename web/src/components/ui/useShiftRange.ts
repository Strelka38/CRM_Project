"use client";

import { useCallback, useRef } from "react";
import { rangeSelectIds } from "@/lib/range-selection";

/**
 * Shift+клик выделяет блок строк в текущем порядке списка.
 * Порядок передаётся в момент клика, чтобы хук можно было вызвать выше,
 * чем вычисляется отсортированный список.
 */
export function useShiftRange() {
  const anchorRef = useRef<number | null>(null);
  const orderRef = useRef("");

  return useCallback(
    (
      orderedIds: readonly string[],
      selected: ReadonlySet<string>,
      id: string,
      shiftKey: boolean,
    ) => {
      const order = orderedIds.join("\0");
      if (orderRef.current !== order) {
        orderRef.current = order;
        anchorRef.current = null;
      }
      const result = rangeSelectIds(
        orderedIds,
        selected,
        id,
        shiftKey,
        anchorRef.current,
      );
      anchorRef.current = result.anchorIndex;
      return result.next;
    },
    [],
  );
}
