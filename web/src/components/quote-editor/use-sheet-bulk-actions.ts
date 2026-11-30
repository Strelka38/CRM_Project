"use client";

import { useState, type Dispatch, type SetStateAction } from "react";
import { useShiftRange } from "@/components/ui";
import { fetchCatalogPrices, fetchKitParts } from "./api";
import {
  applyCatalogPrices,
  cloneBlocksTo,
  keyRange,
  priceRefreshTargets,
  zoneKitIds,
} from "./block-ops";
import type { EditableBlock, KitPart } from "./types";

/**
 * Действия из меню вкладки листа: выделение строк, копия/перенос/удаление
 * выделенного, обновление цен из каталога, состав комплектов.
 */
export function useSheetBulkActions({
  blocks,
  zoneBlocks,
  setBlocks,
  rememberQuote,
  notify,
}: {
  blocks: EditableBlock[];
  zoneBlocks: EditableBlock[];
  setBlocks: Dispatch<SetStateAction<EditableBlock[]>>;
  rememberQuote: () => void;
  notify: (message: string) => void;
}) {
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set());
  const applyRange = useShiftRange();
  const [kitsOpen, setKitsOpen] = useState(false);
  const [kitParts, setKitParts] = useState<Record<string, KitPart[]>>({});

  function clearSelection() {
    setSelectedKeys(new Set());
  }

  function toggleSelected(key: string, shiftKey = false) {
    setSelectedKeys((prev) =>
      applyRange(
        zoneBlocks.map((block) => block.key),
        prev,
        key,
        shiftKey,
      ),
    );
  }

  function selectRange(fromId: string, toId: string) {
    const next = keyRange(
      zoneBlocks.map((block) => block.key),
      fromId,
      toId,
    );
    if (next) setSelectedKeys(next);
  }

  function copySelected(zoneId: string, targetZoneId: string) {
    if (selectedKeys.size === 0) return;
    rememberQuote();
    setBlocks((prev) =>
      cloneBlocksTo(
        prev,
        (b) => b.zoneId === zoneId && selectedKeys.has(b.key),
        targetZoneId,
      ),
    );
    notify("Выделенные строки скопированы");
  }

  function moveSelected(zoneId: string, targetZoneId: string) {
    if (selectedKeys.size === 0 || zoneId === targetZoneId) return;
    rememberQuote();
    setBlocks((prev) =>
      prev.map((b) =>
        b.zoneId === zoneId && selectedKeys.has(b.key)
          ? { ...b, zoneId: targetZoneId }
          : b,
      ),
    );
    clearSelection();
    notify("Выделенные строки перенесены");
  }

  function deleteSelected(zoneId: string) {
    if (selectedKeys.size === 0) return;
    rememberQuote();
    setBlocks((prev) =>
      prev.filter((b) => !(b.zoneId === zoneId && selectedKeys.has(b.key))),
    );
    clearSelection();
  }

  async function refreshZonePrices(zoneId: string, only?: Set<string>) {
    const { itemIds, kitIds } = priceRefreshTargets(blocks, zoneId, only);
    if (itemIds.length === 0 && kitIds.length === 0) {
      notify("В листе нет позиций из каталога");
      return;
    }
    const prices = await fetchCatalogPrices(itemIds, kitIds);
    const result = applyCatalogPrices(
      blocks,
      zoneId,
      only,
      prices.itemPrices,
      prices.kitPrices,
    );
    if (result.updated === 0) {
      notify("В каталоге нет новых цен для этих позиций");
      return;
    }
    rememberQuote();
    setBlocks(result.blocks);
    notify(
      result.updated === 1
        ? "Цена обновлена: 1 позиция"
        : `Цены обновлены: ${result.updated}`,
    );
  }

  async function setKitContents(zoneId: string, open: boolean) {
    if (!open) {
      setKitsOpen(false);
      return;
    }
    const ids = zoneKitIds(blocks, zoneId);
    if (ids.length === 0) {
      notify("В листе нет комплектов");
      setKitsOpen(false);
      return;
    }
    const entries = await Promise.all(
      ids.map(
        async (id) =>
          [id, kitParts[id] ? kitParts[id] : await fetchKitParts(id)] as const,
      ),
    );
    setKitParts((prev) => {
      const next = { ...prev };
      for (const [id, parts] of entries) next[id] = [...parts];
      return next;
    });
    setKitsOpen(true);
  }

  return {
    selectedKeys,
    clearSelection,
    toggleSelected,
    selectRange,
    copySelected,
    moveSelected,
    deleteSelected,
    refreshZonePrices,
    kitsOpen,
    kitParts,
    setKitContents,
  };
}
