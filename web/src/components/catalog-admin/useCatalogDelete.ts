"use client";

import { useState, type Dispatch, type SetStateAction } from "react";
import type { DrawerItem } from "@/components/ItemDrawer";
import type { PendingConfirm } from "./types";

/** Удаление позиции / комплекта / раздела после подтверждения. */
export function useCatalogDelete({
  drawer,
  setDrawer,
  selectedPath,
  setSelectedPath,
  selectedItemId,
  setSelectedItemId,
  loadItems,
  loadKits,
  loadCats,
}: {
  drawer: DrawerItem | null;
  setDrawer: Dispatch<SetStateAction<DrawerItem | null>>;
  selectedPath: string;
  setSelectedPath: Dispatch<SetStateAction<string>>;
  selectedItemId: string | null;
  setSelectedItemId: Dispatch<SetStateAction<string | null>>;
  loadItems: () => Promise<void>;
  loadKits: () => Promise<void>;
  loadCats: () => Promise<void>;
}) {
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(
    null,
  );
  const [confirmBusy, setConfirmBusy] = useState(false);

  async function executeHideCategory(cat: {
    id: string;
    name: string;
    path: string;
  }) {
    await fetch(`/api/catalog/categories/${cat.id}`, { method: "DELETE" });
    if (
      selectedPath === cat.path ||
      selectedPath.startsWith(cat.path + "/")
    ) {
      setSelectedPath("");
      setSelectedItemId(null);
    }
    void loadCats();
    void loadItems();
  }

  function requestHideItem(item: { id: string; name: string }) {
    setPendingConfirm({ kind: "item", id: item.id, name: item.name });
  }

  function requestHideKit(kit: { id: string; name: string }) {
    setPendingConfirm({ kind: "kit", id: kit.id, name: kit.name });
  }

  async function executeHideItem(id: string) {
    await fetch(`/api/catalog/items/${id}`, { method: "DELETE" });
    if (drawer?.id === id) setDrawer(null);
    if (selectedItemId === id) setSelectedItemId(null);
    void loadItems();
    void loadCats();
  }

  async function executeHideKit(id: string) {
    await fetch(`/api/kits/${id}`, { method: "DELETE" });
    void loadKits();
  }

  async function runConfirmedAction() {
    if (!pendingConfirm) return;
    setConfirmBusy(true);
    try {
      if (pendingConfirm.kind === "item") {
        await executeHideItem(pendingConfirm.id);
      } else if (pendingConfirm.kind === "kit") {
        await executeHideKit(pendingConfirm.id);
      } else {
        await executeHideCategory(pendingConfirm);
      }
      setPendingConfirm(null);
    } finally {
      setConfirmBusy(false);
    }
  }

  return {
    pendingConfirm,
    setPendingConfirm,
    confirmBusy,
    requestHideItem,
    requestHideKit,
    runConfirmedAction,
  };
}
