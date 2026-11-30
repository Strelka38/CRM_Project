"use client";

import { useState, type Dispatch, type SetStateAction } from "react";
import type { DrawerItem } from "@/components/ItemDrawer";
import { inferCatalogOwners, normalizeOwners } from "@/lib/catalog-owner";
import type { Category, Item } from "./types";

/** Новая позиция нужного вида или новый раздел в текущем разделе. */
export function useCatalogCreate({
  categories,
  selectedPath,
  setDrawer,
  setExpanded,
  selectFolder,
  loadItems,
  loadCats,
}: {
  categories: Category[];
  selectedPath: string;
  setDrawer: Dispatch<SetStateAction<DrawerItem | null>>;
  setExpanded: Dispatch<SetStateAction<Set<string>>>;
  selectFolder: (path: string) => void;
  loadItems: () => Promise<void>;
  loadCats: () => Promise<void>;
}) {
  const [sectionDraft, setSectionDraft] = useState<string | null>(null);
  const [sectionBusy, setSectionBusy] = useState(false);
  const [sectionError, setSectionError] = useState("");

  async function addItemOfKind(
    itemKind:
      | "EQUIPMENT"
      | "SERVICE"
      | "CONSUMABLE"
      | "COMPONENT"
      | "OTHER",
  ) {
    const cat =
      categories.find((c) => c.path === selectedPath) ||
      categories.find((c) => !c.parentId);
    if (!cat) return;
    const labels: Record<string, string> = {
      EQUIPMENT: "Новое оборудование",
      SERVICE: "Новая услуга",
      CONSUMABLE: "Новый расходный материал",
      COMPONENT: "Новые комплектующие",
      OTHER: "Новая позиция",
    };
    const name = labels[itemKind] || "Новая позиция";
    const res = await fetch("/api/catalog/items", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        categoryId: cat.id,
        name,
        basePrice: 0,
        stockQty: 0,
        itemKind,
        owners: inferCatalogOwners(cat.path, name),
      }),
    });
    if (res.ok) {
      const created = (await res.json()) as Item;
      const withCat: Item = {
        ...created,
        owners: normalizeOwners(created.owners, created.owner),
        category: created.category ?? {
          name: cat.name,
          path: cat.path,
        },
      };
      setDrawer(withCat);
      void loadItems();
      void loadCats();
    }
  }

  async function createSection() {
    const name = sectionDraft?.trim();
    if (!name) {
      setSectionError("Введите название");
      return;
    }
    setSectionBusy(true);
    setSectionError("");
    try {
      const parent = categories.find((c) => c.path === selectedPath);
      const res = await fetch("/api/catalog/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          parentId: parent?.id ?? null,
          kind: "EQUIPMENT",
        }),
      });
      const data: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        const message =
          data &&
          typeof data === "object" &&
          "error" in data &&
          typeof (data as { error: unknown }).error === "string"
            ? (data as { error: string }).error
            : "Не удалось создать раздел";
        setSectionError(message);
        return;
      }
      const created = data as { path?: string };
      setSectionDraft(null);
      if (parent) {
        setExpanded((prev) => new Set(prev).add(parent.path));
      }
      await loadCats();
      if (created.path) selectFolder(created.path);
    } finally {
      setSectionBusy(false);
    }
  }

  return {
    sectionDraft,
    setSectionDraft,
    sectionBusy,
    sectionError,
    setSectionError,
    addItemOfKind,
    createSection,
  };
}
