"use client";

import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type DragEvent,
  type SetStateAction,
} from "react";
import {
  folderDropZone,
  isFolderDropBlocked,
  planCategoryMoves,
  planSiblingOrder,
  relocatedSelectionPath,
  topLevelSelectedCategories,
  type FolderDropZone,
} from "@/lib/catalog-move";
import { ancestorPaths } from "./tree";
import type { CatalogKit, Category, DragPayload, Item } from "./types";

const DRAG_MIME = "application/x-crm-catalog-move";

/**
 * Перетаскивание в дереве каталога: позиции / комплекты в раздел,
 * разделы (при разблокировке) внутрь, рядом или в корень.
 */
export function useCatalogDrag({
  categories,
  byParent,
  expanded,
  setExpanded,
  selectedCategoryIds,
  bulkBusy,
  setBulkBusy,
  selectedPath,
  setSelectedPath,
  setItemsByCat,
  setKitsByCat,
  loadItems,
  loadKits,
  loadCats,
  moveItemToCategory,
  moveKitToCategory,
}: {
  categories: Category[];
  byParent: Map<string | null, Category[]>;
  expanded: Set<string>;
  setExpanded: Dispatch<SetStateAction<Set<string>>>;
  selectedCategoryIds: Set<string>;
  bulkBusy: boolean;
  setBulkBusy: Dispatch<SetStateAction<boolean>>;
  selectedPath: string;
  setSelectedPath: Dispatch<SetStateAction<string>>;
  setItemsByCat: Dispatch<SetStateAction<Record<string, Item[]>>>;
  setKitsByCat: Dispatch<SetStateAction<Record<string, CatalogKit[]>>>;
  loadItems: () => Promise<void>;
  loadKits: () => Promise<void>;
  loadCats: () => Promise<void>;
  moveItemToCategory: (itemId: string, categoryId: string) => Promise<void>;
  moveKitToCategory: (kitId: string, categoryId: string) => Promise<void>;
}) {
  const [dragging, setDragging] = useState<DragPayload | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  const [dropZone, setDropZone] = useState<FolderDropZone>("into");
  const [foldersUnlocked, setFoldersUnlocked] = useState(false);
  const [folderMoveError, setFolderMoveError] = useState("");
  const expandTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const draggingRef = useRef<DragPayload | null>(null);

  useEffect(() => {
    return () => {
      if (expandTimerRef.current) clearTimeout(expandTimerRef.current);
    };
  }, []);

  function clearExpandTimer() {
    if (expandTimerRef.current) {
      clearTimeout(expandTimerRef.current);
      expandTimerRef.current = null;
    }
  }

  function startDrag(e: DragEvent, payload: DragPayload) {
    e.dataTransfer.setData(DRAG_MIME, JSON.stringify(payload));
    e.dataTransfer.setData("text/plain", payload.name);
    e.dataTransfer.effectAllowed = "move";
    draggingRef.current = payload;
    setDragging(payload);
  }

  function endDrag() {
    clearExpandTimer();
    draggingRef.current = null;
    setDragging(null);
    setDropTargetId(null);
    setDropZone("into");
  }

  function toggleFolderMove() {
    setFoldersUnlocked((open) => !open);
    setFolderMoveError("");
    endDrag();
  }

  function startFolderDrag(e: DragEvent, cat: Category) {
    if (!foldersUnlocked || bulkBusy) {
      e.preventDefault();
      return;
    }
    const picked =
      selectedCategoryIds.has(cat.id) && selectedCategoryIds.size > 1
        ? [...selectedCategoryIds]
        : [cat.id];
    const roots = topLevelSelectedCategories(categories, picked);
    const categoryIds = roots.map((folder) => folder.id);
    startDrag(e, {
      kind: "folder",
      id: cat.id,
      categoryId: cat.id,
      path: cat.path,
      categoryIds,
      name:
        categoryIds.length > 1
          ? `${cat.name} +${categoryIds.length - 1}`
          : cat.name,
    });
  }

  function parseDragPayload(e: DragEvent): DragPayload | null {
    const current = draggingRef.current ?? dragging;
    const raw =
      e.dataTransfer.getData(DRAG_MIME) ||
      (current ? JSON.stringify(current) : "");
    if (!raw) return null;
    try {
      return JSON.parse(raw) as DragPayload;
    } catch {
      return null;
    }
  }

  function onCategoryDragOver(e: DragEvent, cat: Category) {
    const current = draggingRef.current ?? dragging;
    if (!current) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = "move";
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const zone: FolderDropZone =
      current.kind === "folder"
        ? folderDropZone(e.clientY, rect.top, rect.height)
        : "into";
    if (dropTargetId !== cat.id || zone !== "into") {
      clearExpandTimer();
      if (dropTargetId !== cat.id) setDropTargetId(cat.id);
    }
    if (dropZone !== zone) setDropZone(zone);

    const kids = byParent.get(cat.id) ?? [];
    if (
      zone === "into" &&
      kids.length > 0 &&
      !expanded.has(cat.path) &&
      !expandTimerRef.current
    ) {
      expandTimerRef.current = setTimeout(() => {
        setExpanded((prev) => new Set(prev).add(cat.path));
        expandTimerRef.current = null;
      }, 450);
    }
  }

  function onCategoryDragLeave(e: DragEvent, catId: string) {
    const related = e.relatedTarget as Node | null;
    if (related && (e.currentTarget as HTMLElement).contains(related)) return;
    clearExpandTimer();
    setDropTargetId((prev) => (prev === catId ? null : prev));
  }

  async function onCategoryDrop(e: DragEvent, cat: Category) {
    e.preventDefault();
    e.stopPropagation();
    const payload = parseDragPayload(e) || dragging;
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const zone: FolderDropZone =
      payload?.kind === "folder"
        ? folderDropZone(e.clientY, rect.top, rect.height)
        : "into";
    endDrag();
    if (!payload) return;
    if (payload.kind === "folder") {
      await moveFolders(payload, zone, cat);
      return;
    }
    if (payload.categoryId === cat.id) return;

    if (payload.kind === "item") {
      await moveItemToCategory(payload.id, cat.id);
    } else {
      await moveKitToCategory(payload.id, cat.id);
    }
  }

  function onRootDragOver(e: DragEvent) {
    if ((draggingRef.current ?? dragging)?.kind !== "folder") return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = "move";
    if (dropTargetId !== "root") setDropTargetId("root");
    if (dropZone !== "into") setDropZone("into");
  }

  async function onRootDrop(e: DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    const payload = parseDragPayload(e) || dragging;
    endDrag();
    if (!payload || payload.kind !== "folder") return;
    await moveFolders(payload, "into", null);
  }

  async function moveFolders(
    payload: Extract<DragPayload, { kind: "folder" }>,
    placement: FolderDropZone,
    target: Category | null,
  ) {
    if (!foldersUnlocked) return;
    if (isFolderDropBlocked(categories, payload.categoryIds, target, placement)) {
      return;
    }
    const moving = topLevelSelectedCategories(categories, payload.categoryIds);
    if (moving.length === 0) return;
    const movingIds = moving.map((folder) => folder.id);
    const parentId = !target
      ? null
      : placement === "into"
        ? target.id
        : target.parentId;
    if (
      placement === "into" &&
      moving.every((folder) => folder.parentId === parentId)
    ) {
      return;
    }

    const plan = planCategoryMoves(categories, movingIds, parentId);
    if (!plan.ok) {
      setFolderMoveError(plan.error);
      return;
    }

    const siblings = categories
      .filter((folder) => folder.parentId === parentId)
      .map((folder) => folder.id);
    const orderedIds =
      placement === "into" || !target
        ? [
            ...siblings.filter((id) => !movingIds.includes(id)),
            ...movingIds,
          ]
        : planSiblingOrder(siblings, movingIds, target.id, placement);
    const orderChanged = orderedIds.some((id, index) => siblings[index] !== id);
    if (plan.moves.length === 0 && !orderChanged) return;

    setBulkBusy(true);
    setFolderMoveError("");
    try {
      if (plan.moves.length > 0) {
        const res = await fetch("/api/catalog/bulk", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "move",
            itemIds: [],
            kitIds: [],
            categoryIds: movingIds,
            targetCategoryId: parentId,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setFolderMoveError(data.error || "Не удалось переместить раздел");
          return;
        }
      }
      if (orderChanged) {
        const res = await fetch("/api/catalog/categories/reorder", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ parentId, orderedIds }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setFolderMoveError(data.error || "Не удалось сохранить порядок разделов");
          void loadCats();
          return;
        }
      }
      if (selectedPath) {
        setSelectedPath(relocatedSelectionPath(selectedPath, plan.moves));
      }
      if (parentId) {
        const parent = categories.find((folder) => folder.id === parentId);
        if (parent) {
          setExpanded((prev) => {
            const next = new Set(prev);
            next.add(parent.path);
            for (const path of ancestorPaths(parent.path)) next.add(path);
            return next;
          });
        }
      }
      setItemsByCat({});
      setKitsByCat({});
      void loadItems();
      void loadKits();
      void loadCats();
    } finally {
      setBulkBusy(false);
    }
  }

  return {
    dragging,
    dropTargetId,
    dropZone,
    foldersUnlocked,
    folderMoveError,
    startDrag,
    endDrag,
    toggleFolderMove,
    startFolderDrag,
    onCategoryDragOver,
    onCategoryDragLeave,
    onCategoryDrop,
    onRootDragOver,
    onRootDrop,
  };
}
