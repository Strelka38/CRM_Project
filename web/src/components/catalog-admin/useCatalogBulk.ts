"use client";

import { useState, type Dispatch, type SetStateAction } from "react";
import type { CatalogClipboard, CatalogKit, Category, Item } from "./types";

type SetIds = Dispatch<SetStateAction<Set<string>>>;

/**
 * Действия с выбранными строками: удалить / списать единицы, вырезать и
 * вставить в раздел, печать QR.
 */
export function useCatalogBulk({
  categories,
  items,
  kits,
  itemsByCat,
  kitsByCat,
  selectedPath,
  setSelectedPath,
  selectedItemId,
  setSelectedItemId,
  selectedItemIds,
  setSelectedItemIds,
  selectedKitIds,
  setSelectedKitIds,
  selectedUnitIds,
  setSelectedUnitIds,
  selectedCategoryIds,
  setSelectedCategoryIds,
  setItemsByCat,
  setKitsByCat,
  setBulkBusy,
  ensureItemUnits,
  loadItems,
  loadKits,
  loadCats,
}: {
  categories: Category[];
  items: Item[];
  kits: CatalogKit[];
  itemsByCat: Record<string, Item[]>;
  kitsByCat: Record<string, CatalogKit[]>;
  selectedPath: string;
  setSelectedPath: Dispatch<SetStateAction<string>>;
  selectedItemId: string | null;
  setSelectedItemId: Dispatch<SetStateAction<string | null>>;
  selectedItemIds: Set<string>;
  setSelectedItemIds: SetIds;
  selectedKitIds: Set<string>;
  setSelectedKitIds: SetIds;
  selectedUnitIds: Set<string>;
  setSelectedUnitIds: SetIds;
  selectedCategoryIds: Set<string>;
  setSelectedCategoryIds: SetIds;
  setItemsByCat: Dispatch<SetStateAction<Record<string, Item[]>>>;
  setKitsByCat: Dispatch<SetStateAction<Record<string, CatalogKit[]>>>;
  setBulkBusy: Dispatch<SetStateAction<boolean>>;
  ensureItemUnits: (itemId: string, force?: boolean) => Promise<void>;
  loadItems: () => Promise<void>;
  loadKits: () => Promise<void>;
  loadCats: () => Promise<void>;
}) {
  const [writeOffOpen, setWriteOffOpen] = useState(false);
  const [writeOffReason, setWriteOffReason] = useState<"DAMAGED" | "LOST">(
    "DAMAGED",
  );
  const [writeOffComment, setWriteOffComment] = useState("");
  const [writeOffError, setWriteOffError] = useState("");
  const [clipboard, setClipboard] = useState<CatalogClipboard | null>(null);

  const selectedCount =
    selectedItemIds.size +
    selectedKitIds.size +
    selectedUnitIds.size +
    selectedCategoryIds.size;

  async function bulkAction(action: "delete" | "copy") {
    if (selectedCount === 0) return;
    if (action === "delete") {
      if (selectedUnitIds.size > 0 && selectedItemIds.size === 0 && selectedKitIds.size === 0 && selectedCategoryIds.size === 0) {
        setWriteOffReason("DAMAGED");
        setWriteOffComment("");
        setWriteOffError("");
        setWriteOffOpen(true);
        return;
      }
      const ok = window.confirm(
        `Удалить выбранные объекты (${selectedCount})?`,
      );
      if (!ok) return;
    }
    setBulkBusy(true);
    try {
      const res = await fetch("/api/catalog/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          itemIds: [...selectedItemIds],
          kitIds: [...selectedKitIds],
          unitIds: [...selectedUnitIds],
          categoryIds: [...selectedCategoryIds],
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        alert(data.error || "Не удалось выполнить действие");
        return;
      }
      setSelectedItemIds(new Set());
      setSelectedKitIds(new Set());
      setSelectedUnitIds(new Set());
      if (selectedCategoryIds.size) {
        const deleted = categories.filter((c) =>
          selectedCategoryIds.has(c.id),
        );
        if (
          deleted.some(
            (c) =>
              selectedPath === c.path ||
              selectedPath.startsWith(`${c.path}/`),
          )
        ) {
          setSelectedPath("");
          setSelectedItemId(null);
        }
      }
      setSelectedCategoryIds(new Set());
      if (selectedItemId) void ensureItemUnits(selectedItemId, true);
      void loadItems();
      void loadKits();
      void loadCats();
    } finally {
      setBulkBusy(false);
    }
  }

  function clipboardLabelForSelection() {
    const catCount = selectedCategoryIds.size;
    const itemCount = selectedItemIds.size;
    const kitCount = selectedKitIds.size;
    if (catCount === 1 && itemCount === 0 && kitCount === 0) {
      return (
        categories.find((c) => selectedCategoryIds.has(c.id))?.name || "раздел"
      );
    }
    if (itemCount === 1 && catCount === 0 && kitCount === 0) {
      const id = [...selectedItemIds][0];
      const item =
        items.find((it) => it.id === id) ||
        Object.values(itemsByCat)
          .flat()
          .find((it) => it.id === id);
      return item?.name || "позиция";
    }
    if (kitCount === 1 && catCount === 0 && itemCount === 0) {
      const id = [...selectedKitIds][0];
      const kit =
        kits.find((k) => k.id === id) ||
        Object.values(kitsByCat)
          .flat()
          .find((k) => k.id === id);
      return kit?.name || "комплект";
    }
    const n = catCount + itemCount + kitCount;
    return `${n} объект${n === 1 ? "" : n < 5 ? "а" : "ов"}`;
  }

  function cutSelection() {
    const itemIds = [...selectedItemIds];
    const kitIds = [...selectedKitIds];
    const categoryIds = [...selectedCategoryIds];
    if (itemIds.length + kitIds.length + categoryIds.length === 0) {
      alert("Вырезать можно раздел, позицию или комплект");
      return;
    }
    setClipboard({
      itemIds,
      kitIds,
      categoryIds,
      label: clipboardLabelForSelection(),
    });
    setSelectedItemIds(new Set());
    setSelectedKitIds(new Set());
    setSelectedUnitIds(new Set());
    setSelectedCategoryIds(new Set());
  }

  function pasteTargetCategoryId() {
    return categories.find((c) => c.path === selectedPath)?.id ?? null;
  }

  async function pasteClipboard() {
    if (!clipboard) return;
    const targetCategoryId = pasteTargetCategoryId();
    setBulkBusy(true);
    try {
      const res = await fetch("/api/catalog/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "move",
          itemIds: clipboard.itemIds,
          kitIds: clipboard.kitIds,
          categoryIds: clipboard.categoryIds,
          targetCategoryId,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        alert(data.error || "Не удалось вставить");
        return;
      }
      setClipboard(null);
      setItemsByCat({});
      setKitsByCat({});
      void loadItems();
      void loadKits();
      void loadCats();
    } finally {
      setBulkBusy(false);
    }
  }

  async function confirmWriteOffUnits() {
    if (selectedUnitIds.size === 0) return;
    setBulkBusy(true);
    setWriteOffError("");
    try {
      const res = await fetch("/api/catalog/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "delete",
          unitIds: [...selectedUnitIds],
          writeOffReason,
          writeOffComment: writeOffComment.trim(),
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setWriteOffError(data.error || "Не удалось списать");
        return;
      }
      setWriteOffOpen(false);
      setSelectedUnitIds(new Set());
      if (selectedItemId) void ensureItemUnits(selectedItemId, true);
      void loadItems();
      void loadCats();
    } catch {
      setWriteOffError("Не удалось списать");
    } finally {
      setBulkBusy(false);
    }
  }

  function printSelectedQr() {
    if (selectedUnitIds.size > 0 && selectedItemId) {
      window.open(
        `/catalog/print-qr?ids=${encodeURIComponent(selectedItemId)}&unitIds=${encodeURIComponent(
          [...selectedUnitIds].join(","),
        )}`,
        "_blank",
      );
      return;
    }
    const ids =
      selectedItemIds.size > 0
        ? [...selectedItemIds]
        : selectedItemId
          ? [selectedItemId]
          : [];
    if (ids.length === 0) {
      alert("Выберите позиции или единицы для печати QR");
      return;
    }
    window.open(
      `/catalog/print-qr?ids=${encodeURIComponent(ids.join(","))}`,
      "_blank",
    );
  }

  return {
    selectedCount,
    clipboard,
    writeOffOpen,
    setWriteOffOpen,
    writeOffReason,
    setWriteOffReason,
    writeOffComment,
    setWriteOffComment,
    writeOffError,
    setWriteOffError,
    bulkAction,
    cutSelection,
    pasteClipboard,
    confirmWriteOffUnits,
    printSelectedQr,
  };
}
