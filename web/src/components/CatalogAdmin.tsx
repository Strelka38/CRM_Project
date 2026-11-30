"use client";

import { useEffect, useMemo, useState, type MouseEvent } from "react";
import { useRememberedState } from "@/lib/use-view-memory";
import { type AddAction } from "@/components/CatalogAddToolbar";
import { useNotify, useShiftRange, useTableSort } from "@/components/ui";
import {
  ItemDrawer,
  type DrawerItem,
  type DrawerItemPatch,
} from "@/components/ItemDrawer";
import {
  KitEditorModal,
  type EditableKit,
} from "@/components/KitEditorModal";
import { EquipmentCardDrawer } from "@/components/EquipmentItemPage";
import {
  fetchCategoryItems,
  fetchCategoryKits,
  fetchCategoryTree,
  fetchEquipmentItem,
  type EquipmentItemPayload,
} from "./catalog-admin/api";
import { CatalogMobileList } from "./catalog-admin/CatalogMobileRow";
import { CatalogAddSheet, CatalogMoreSheet } from "./catalog-admin/CatalogSheets";
import { CatalogTable } from "./catalog-admin/CatalogTable";
import {
  CatalogBreadcrumbs,
  CatalogDesktopToolbar,
  CatalogMobileToolbar,
  CatalogSectionForm,
} from "./catalog-admin/CatalogToolbars";
import { CatalogDeleteConfirm } from "./catalog-admin/CatalogDeleteConfirm";
import {
  CatalogTreeDrawer,
  CatalogTreePane,
  type CatalogTreeModel,
} from "./catalog-admin/CatalogTree";
import {
  buildCatalogTableRows,
  findLoaded,
  catalogRowSortValue,
  catalogRowTokens,
  selectableRowIds,
} from "./catalog-admin/tableRows";
import {
  ancestorPaths,
  groupCategoriesByParent,
  rebaseCategoryPath,
} from "./catalog-admin/tree";
import type {
  CatalogKit,
  CatalogRowProps,
  Category,
  EquipUnit,
  Item,
} from "./catalog-admin/types";
import { useCatalogBulk } from "./catalog-admin/useCatalogBulk";
import { useCatalogCreate } from "./catalog-admin/useCatalogCreate";
import { useCatalogCsv } from "./catalog-admin/useCatalogCsv";
import { useCatalogDelete } from "./catalog-admin/useCatalogDelete";
import { useCatalogDrag } from "./catalog-admin/useCatalogDrag";
import { useCatalogUnits } from "./catalog-admin/useCatalogUnits";
import { WriteOffModal } from "./catalog-admin/WriteOffModal";


export function CatalogAdmin() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [selectedPath, setSelectedPath] = useRememberedState("catalog.path", "");
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [selectedKitId, setSelectedKitId] = useState<string | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [itemsByCat, setItemsByCat] = useState<Record<string, Item[]>>({});
  const [kitsByCat, setKitsByCat] = useState<Record<string, CatalogKit[]>>(
    {},
  );
  const [unitsByItem, setUnitsByItem] = useState<Record<string, EquipUnit[]>>(
    {},
  );
  const [q, setQ] = useRememberedState("catalog.q", "");
  const [drawer, setDrawer] = useState<DrawerItem | null>(null);
  const [expanded, setExpanded] = useRememberedState<Set<string>>(
    "catalog.expanded",
    () => new Set(),
  );
  /** На телефоне дерево разделов живёт в выдвижном ящике, а не в колонке слева. */
  const [treeOpen, setTreeOpen] = useState(false);
  const [addSheetOpen, setAddSheetOpen] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [kits, setKits] = useState<CatalogKit[]>([]);
  const [kitEditorOpen, setKitEditorOpen] = useState(false);
  const [editingKit, setEditingKit] = useState<EditableKit | null>(null);
  const [selectedItemIds, setSelectedItemIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [selectedKitIds, setSelectedKitIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [selectedUnitIds, setSelectedUnitIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<Set<string>>(
    () => new Set(),
  );
  const applyRange = useShiftRange();
  const notify = useNotify();
  const [bulkBusy, setBulkBusy] = useState(false);
  const [cardItemId, setCardItemId] = useState<string | null>(null);

  async function loadCats() {
    setCategories(await fetchCategoryTree());
  }

  async function loadItems() {
    const params = new URLSearchParams();
    params.set("includeHidden", "1");
    const cat = categories.find((c) => c.path === selectedPath);
    if (q.trim()) {
      params.set("q", q.trim());
      if (selectedPath) params.set("path", selectedPath);
    } else if (cat) {
      params.set("categoryId", cat.id);
    } else {
      setItems([]);
      return;
    }
    const res = await fetch(`/api/catalog/items?${params}`);
    const data: unknown = await res.json();
    const list = Array.isArray(data) ? (data as Item[]) : [];
    setItems(list);
    if (cat && !q.trim()) {
      setItemsByCat((prev) => ({ ...prev, [cat.id]: list }));
    }
  }

  async function loadKits() {
    const params = new URLSearchParams();
    const cat = categories.find((c) => c.path === selectedPath);
    if (q.trim()) {
      params.set("q", q.trim());
      if (selectedPath) params.set("path", selectedPath);
    } else if (cat) {
      params.set("categoryId", cat.id);
    } else {
      setKits([]);
      return;
    }
    const res = await fetch(`/api/kits?${params}`);
    const data: unknown = await res.json();
    const list = Array.isArray(data) ? (data as CatalogKit[]) : [];
    setKits(list);
    if (cat && !q.trim()) {
      setKitsByCat((prev) => ({ ...prev, [cat.id]: list }));
    }
  }

  function storeCatItems(categoryId: string, list: Item[] | null) {
    if (list) {
      setItemsByCat((prev) => ({ ...prev, [categoryId]: list }));
    }
  }

  function storeCatKits(categoryId: string, list: CatalogKit[] | null) {
    if (list) {
      setKitsByCat((prev) => ({ ...prev, [categoryId]: list }));
    }
  }

  async function ensureCatItems(categoryId: string) {
    if (itemsByCat[categoryId]) return;
    storeCatItems(categoryId, await fetchCategoryItems(categoryId));
  }

  async function ensureCatKits(categoryId: string) {
    if (kitsByCat[categoryId]) return;
    storeCatKits(categoryId, await fetchCategoryKits(categoryId));
  }


  function patchItemFields(
    itemId: string,
    patch: Partial<Pick<Item, "stockQty" | "equipmentCode">>,
  ) {
    const apply = (it: Item) => (it.id === itemId ? { ...it, ...patch } : it);
    setItems((prev) => prev.map(apply));
    setItemsByCat((prev) => {
      const next = { ...prev };
      for (const [cid, list] of Object.entries(next)) {
        next[cid] = list.map(apply);
      }
      return next;
    });
  }

  function applyEquipmentItemPayload(
    itemId: string,
    data: EquipmentItemPayload,
  ) {
    if (Array.isArray(data.equipmentUnits)) {
      setUnitsByItem((prev) => ({ ...prev, [itemId]: data.equipmentUnits! }));
    }
    const patch: Partial<Pick<Item, "stockQty" | "equipmentCode">> = {};
    if (typeof data.stockQty === "number") patch.stockQty = data.stockQty;
    if (data.equipmentCode != null) patch.equipmentCode = data.equipmentCode;
    if (Object.keys(patch).length) patchItemFields(itemId, patch);
  }

  function storeItemUnits(
    itemId: string,
    result: Awaited<ReturnType<typeof fetchEquipmentItem>>,
  ) {
    if (!result.ok) {
      setUnitsByItem((prev) => ({ ...prev, [itemId]: [] }));
      return;
    }
    const data = result.data;
    applyEquipmentItemPayload(itemId, data);
    if (!Array.isArray(data.equipmentUnits)) {
      setUnitsByItem((prev) => ({ ...prev, [itemId]: [] }));
    }
  }

  async function ensureItemUnits(itemId: string, force = false) {
    if (!force && unitsByItem[itemId]) return;
    storeItemUnits(itemId, await fetchEquipmentItem(itemId));
  }

  const {
    csvImportRef,
    csvBusy,
    csvMessage,
    setCsvMessage,
    exportCsv,
    importCsv,
    syncAllUnitsToStock,
    exportWarehouseCsv,
  } = useCatalogCsv({
    selectedItemId,
    ensureItemUnits,
    loadCats,
    loadItems,
    loadKits,
  });


  const {
    pendingConfirm,
    setPendingConfirm,
    confirmBusy,
    requestHideItem,
    requestHideKit,
    runConfirmedAction,
  } = useCatalogDelete({
    drawer,
    setDrawer,
    selectedPath,
    setSelectedPath,
    selectedItemId,
    setSelectedItemId,
    loadItems,
    loadKits,
    loadCats,
  });

  const {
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
  } = useCatalogBulk({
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
  });

  const { addUnitToSelectedItem, syncSelectedItemUnits, removeSelectedItemUnit } =
    useCatalogUnits({
      selectedItemId,
      setUnitsByItem,
      setSelectedUnitIds,
      setBulkBusy,
      setCsvMessage,
      applyEquipmentItemPayload,
      ensureItemUnits,
      loadItems,
      setWriteOffReason,
      setWriteOffComment,
      setWriteOffError,
      setWriteOffOpen,
    });

  const {
    sectionDraft,
    setSectionDraft,
    sectionBusy,
    sectionError,
    setSectionError,
    addItemOfKind,
    createSection,
  } = useCatalogCreate({
    categories,
    selectedPath,
    setDrawer,
    setExpanded,
    selectFolder,
    loadItems,
    loadCats,
  });

  useEffect(() => {
    void fetchCategoryTree().then(setCategories);
  }, []);


  useEffect(() => {
    const t = setTimeout(() => {
      void loadItems();
      void loadKits();
    }, 150);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedPath, q, categories]);


  useEffect(() => {
    if (!selectedItemId || unitsByItem[selectedItemId]) return;
    const itemId = selectedItemId;
    void fetchEquipmentItem(itemId).then((result) => storeItemUnits(itemId, result));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedItemId]);

  useEffect(() => {
    if (!selectedPath) return;
    setExpanded((prev) => {
      const next = new Set(prev);
      next.add(selectedPath);
      for (const p of ancestorPaths(selectedPath)) next.add(p);
      return next;
    });
    const cat = categories.find((c) => c.path === selectedPath);
    if (cat) {
      const categoryId = cat.id;
      if (!itemsByCat[categoryId]) {
        void fetchCategoryItems(categoryId).then((list) => storeCatItems(categoryId, list));
      }
      if (!kitsByCat[categoryId]) {
        void fetchCategoryKits(categoryId).then((list) => storeCatKits(categoryId, list));
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedPath, categories]);

  const byParent = useMemo(() => groupCategoriesByParent(categories), [categories]);

  const roots = useMemo(() => byParent.get(null) ?? [], [byParent]);


  function selectFolder(path: string) {
    setTreeOpen(false);
    setSelectedPath(path);
    setSelectedItemId(null);
    setSelectedKitId(null);
    setSelectedItemIds(new Set());
    setSelectedKitIds(new Set());
    setSelectedUnitIds(new Set());
    setSelectedCategoryIds(new Set());
  }

  function selectItem(item: Item) {
    setSelectedItemId(item.id);
    setSelectedKitId(null);
    if (item.category?.path) setSelectedPath(item.category.path);
    void ensureItemUnits(item.id);
    setSelectedItemIds(new Set());
    setSelectedKitIds(new Set());
    setSelectedUnitIds(new Set());
    setSelectedCategoryIds(new Set());
  }

  function openItemEditor(item: Item) {
    setTreeOpen(false);
    selectItem(item);
    if (item.itemKind === "EQUIPMENT" || !item.itemKind) {
      setCardItemId(item.id);
    } else {
      setDrawer(item);
    }
  }

  function selectKit(kit: CatalogKit) {
    setSelectedKitId(kit.id);
    setSelectedItemId(null);
    if (kit.category?.path) setSelectedPath(kit.category.path);
    setSelectedItemIds(new Set());
    setSelectedKitIds(new Set());
    setSelectedUnitIds(new Set());
    setSelectedCategoryIds(new Set());
  }

  function toggleExpand(path: string, e: MouseEvent) {
    e.stopPropagation();
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
    const cat = categories.find((c) => c.path === path);
    if (cat) {
      void ensureCatItems(cat.id);
      void ensureCatKits(cat.id);
    }
  }

  async function renameCategory(cat: Category) {
    const name = renameValue.trim();
    if (!name || name === cat.name) {
      setRenamingId(null);
      return;
    }
    const res = await fetch(`/api/catalog/categories/${cat.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    if (res.ok) {
      const updated = (await res.json()) as Category;
      if (selectedPath === cat.path || selectedPath.startsWith(cat.path + "/")) {
        setSelectedPath(rebaseCategoryPath(selectedPath, cat.path, updated.path));
      }
      setExpanded((prev) => {
        const next = new Set<string>();
        for (const p of prev) next.add(rebaseCategoryPath(p, cat.path, updated.path));
        return next;
      });
      void loadCats();
      void loadItems();
    }
    setRenamingId(null);
  }

  function onAddAction(action: AddAction) {
    if (action === "section") {
      setSectionError("");
      setSectionDraft("");
      return;
    }
    if (action === "kit") {
      openNewKit();
      return;
    }
    if (action === "equipment") void addItemOfKind("EQUIPMENT");
    if (action === "service") void addItemOfKind("SERVICE");
    if (action === "consumable") void addItemOfKind("CONSUMABLE");
    if (action === "component") void addItemOfKind("COMPONENT");
  }

  async function patchItem(id: string, data: Record<string, unknown>) {
    const res = await fetch(`/api/catalog/items/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    if (res.ok) {
      const updated = await res.json();
      const movedAway =
        typeof data.categoryId === "string" &&
        selectedPath &&
        updated.category?.path &&
        updated.category.path !== selectedPath &&
        !updated.category.path.startsWith(`${selectedPath}/`);

      if (movedAway) {
        setItems((prev) => prev.filter((item) => item.id !== id));
        if (drawer?.id === id) setDrawer(null);
      } else {
        setItems((prev) =>
          prev.map((item) =>
            item.id === id ? { ...item, ...updated } : item,
          ),
        );
        setDrawer((prev) =>
          prev?.id === id ? { ...prev, ...updated } : prev,
        );
      }
      void loadCats();
    }
  }

  async function saveDrawerItem(id: string, data: DrawerItemPatch) {
    await patchItem(id, data);
  }

  async function moveItemToCategory(itemId: string, categoryId: string) {
    await patchItem(itemId, { categoryId });
  }

  async function moveKitToCategory(kitId: string, categoryId: string) {
    const res = await fetch(`/api/kits/${kitId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ categoryId: categoryId || null }),
    });
    if (res.ok) {
      void loadKits();
      void loadCats();
    }
  }

  const {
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
  } = useCatalogDrag({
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
  });


  const selectedCategory = useMemo(
    () => categories.find((c) => c.path === selectedPath) || null,
    [categories, selectedPath],
  );

  function openNewKit() {
    const cat =
      selectedCategory || categories.find((c) => !c.parentId) || null;
    if (!cat) {
      notify({ title: "Сначала выберите раздел в дереве слева", tone: "warning" });
      return;
    }
    setEditingKit(null);
    setKitEditorOpen(true);
  }

  function openEditKit(kit: CatalogKit) {
    setEditingKit(kit);
    setKitEditorOpen(true);
  }

  const kitCategory =
    editingKit?.categoryId
      ? categories.find((c) => c.id === editingKit.categoryId) ||
        selectedCategory
      : selectedCategory || categories.find((c) => !c.parentId) || null;

  function applyPhotoChange(updated: DrawerItem) {
    setItems((prev) =>
      prev.map((item) =>
        item.id === updated.id ? { ...item, ...updated } : item,
      ),
    );
    setDrawer((prev) =>
      prev?.id === updated.id ? { ...prev, ...updated } : prev,
    );
  }

  function startRename(cat: Category, e?: MouseEvent) {
    e?.stopPropagation();
    setRenamingId(cat.id);
    setRenameValue(cat.name);
  }

  function renameSelectedFolder() {
    if (selectedCategoryIds.size !== 1) return;
    const id = [...selectedCategoryIds][0];
    const cat = categories.find((c) => c.id === id);
    if (cat) startRename(cat);
  }

  const selectedLabel = selectedPath || "весь каталог";
  const selectedItem = useMemo(
    () => findLoaded(selectedItemId, items, itemsByCat),
    [selectedItemId, items, itemsByCat],
  );
  const selectedKit = useMemo(
    () => findLoaded(selectedKitId, kits, kitsByCat),
    [selectedKitId, kits, kitsByCat],
  );
  const selectedUnits = useMemo(
    () =>
      selectedItemId
        ? (unitsByItem[selectedItemId] ?? []).filter((u) => u.active !== false)
        : [],
    [selectedItemId, unitsByItem],
  );
  const viewingEquipmentUnits = Boolean(
    selectedItem &&
      selectedItemId &&
      !selectedKitId &&
      !q.trim() &&
      (selectedItem.itemKind === "EQUIPMENT" || !selectedItem.itemKind),
  );
  const childFolders = useMemo(
    () =>
      selectedCategory ? (byParent.get(selectedCategory.id) ?? []) : roots,
    [selectedCategory, byParent, roots],
  );

  const tableRows = useMemo(
    () =>
      buildCatalogTableRows({
        q,
        items,
        kits,
        selectedItemId,
        selectedItem,
        selectedUnits,
        selectedKitId,
        selectedKit,
        childFolders,
      }),
    [
      q,
      items,
      kits,
      selectedItemId,
      selectedItem,
      selectedUnits,
      selectedKitId,
      selectedKit,
      childFolders,
    ],
  );

  const { sorted: sortedTableRows, sort, onSort } = useTableSort(
    tableRows,
    catalogRowSortValue,
  );

  function toggleCatalogRow(token: string, shiftKey = false) {
    const order = catalogRowTokens(sortedTableRows);
    const flat = new Set<string>([
      ...[...selectedItemIds].map((id) => `item:${id}`),
      ...[...selectedKitIds].map((id) => `kit:${id}`),
      ...[...selectedUnitIds].map((id) => `unit:${id}`),
      ...[...selectedCategoryIds].map((id) => `folder:${id}`),
    ]);
    const next = applyRange(order, flat, token, shiftKey);
    const take = (prefix: string) =>
      new Set(
        [...next]
          .filter((id) => id.startsWith(prefix))
          .map((id) => id.slice(prefix.length)),
      );
    setSelectedItemIds(take("item:"));
    setSelectedKitIds(take("kit:"));
    setSelectedUnitIds(take("unit:"));
    setSelectedCategoryIds(take("folder:"));
  }

  function toggleSelectAllVisible() {
    const { itemIds, kitIds, unitIds, categoryIds } = selectableRowIds(tableRows);
    const allSelected =
      itemIds.every((id) => selectedItemIds.has(id)) &&
      kitIds.every((id) => selectedKitIds.has(id)) &&
      unitIds.every((id) => selectedUnitIds.has(id)) &&
      categoryIds.every((id) => selectedCategoryIds.has(id)) &&
      itemIds.length + kitIds.length + unitIds.length + categoryIds.length >
        0;
    if (allSelected) {
      setSelectedItemIds(new Set());
      setSelectedKitIds(new Set());
      setSelectedUnitIds(new Set());
      setSelectedCategoryIds(new Set());
    } else {
      setSelectedItemIds(new Set(itemIds));
      setSelectedKitIds(new Set(kitIds));
      setSelectedUnitIds(new Set(unitIds));
      setSelectedCategoryIds(new Set(categoryIds));
    }
  }

  const rowProps: CatalogRowProps = {
    categories,
    selectedItemIds,
    selectedKitIds,
    selectedUnitIds,
    selectedCategoryIds,
    selectedKitId,
    renamingId,
    renameValue,
    dragging,
    dropTargetId,
    dropZone,
    foldersUnlocked,
    bulkBusy,
    toggleCatalogRow,
    selectFolder,
    selectKit,
    openItemEditor,
    openEditKit,
    setCardItemId,
    requestHideItem,
    requestHideKit,
    removeSelectedItemUnit,
    setRenameValue,
    setRenamingId,
    renameCategory,
    startDrag,
    endDrag,
    startFolderDrag,
    onCategoryDragOver,
    onCategoryDragLeave,
    onCategoryDrop,
  };

  const tree: CatalogTreeModel = {
    ...rowProps,
    byParent,
    itemsByCat,
    kitsByCat,
    expanded,
    selectedPath,
    selectedItemId,
    toggleExpand,
    startRename,
  };

  const treePaneProps = {
    tree,
    roots,
    q,
    setQ,
    selectedLabel,
    rowCount: tableRows.length,
    onRootDragOver,
    onRootDrop,
  };

  const csvActions = {
    csvBusy,
    csvImportRef,
    exportCsv,
    exportWarehouseCsv,
    syncAllUnitsToStock,
  };

  const selectionActions = {
    selectedCount,
    selectedCategoryIds,
    clipboard,
    bulkBusy,
    bulkAction,
    cutSelection,
    pasteClipboard,
    printSelectedQr,
    renameSelectedFolder,
  };

  const unitActions = {
    viewingEquipmentUnits,
    addUnitToSelectedItem,
    syncSelectedItemUnits,
  };

  return (
    <div className="w-full px-4 py-6 md:px-6">
      <header className="mb-8 animate-fade-up">
        <h1 className="mt-1 text-2xl font-medium tracking-tight md:text-3xl">
          Каталог
        </h1>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Структура разделов, позиции, комплекты и карточки оборудования.
          Комплектующие не попадают в каталог сметы.
        </p>
      </header>

      <div className="grid w-full gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <aside
          className={`hidden min-h-0 flex-col overflow-hidden rounded-xl border bg-[var(--panel)] transition-colors lg:flex ${
            dragging
              ? "border-[var(--accent)] border-dashed"
              : "border-[var(--line)]"
          }`}
        >
          <CatalogTreePane variant="desktop" {...treePaneProps} />
        </aside>

        <CatalogTreeDrawer
          open={treeOpen}
          onClose={() => setTreeOpen(false)}
          {...treePaneProps}
        />

        <section className="rounded-xl border border-[var(--line)] bg-[var(--panel)]">
          <CatalogBreadcrumbs
            selectedPath={selectedPath}
            selectedItem={selectedItem}
            selectedKit={selectedKit}
            bulkBusy={bulkBusy}
            selectFolder={selectFolder}
            openEditKit={openEditKit}
            {...unitActions}
          />
          <CatalogMobileToolbar
            selectedPath={selectedPath}
            rowCount={tableRows.length}
            foldersUnlocked={foldersUnlocked}
            bulkBusy={bulkBusy}
            viewingEquipmentUnits={viewingEquipmentUnits}
            selectedCount={selectedCount}
            setTreeOpen={setTreeOpen}
            toggleFolderMove={toggleFolderMove}
            setMobileMoreOpen={setMobileMoreOpen}
            setAddSheetOpen={setAddSheetOpen}
            addUnitToSelectedItem={addUnitToSelectedItem}
          />

          <CatalogDesktopToolbar
            {...selectionActions}
            {...csvActions}
            viewingEquipmentUnits={viewingEquipmentUnits}
            foldersUnlocked={foldersUnlocked}
            onAddAction={onAddAction}
            addUnitToSelectedItem={addUnitToSelectedItem}
            toggleFolderMove={toggleFolderMove}
          />

          {foldersUnlocked || folderMoveError ? (
            <p
              className={`border-b border-[var(--line)] px-4 py-2 text-xs ${
                folderMoveError
                  ? "text-[var(--danger)]"
                  : "text-[var(--accent)]"
              }`}
            >
              {folderMoveError ||
                "Разделы разблокированы. Перетащите папку: середина — внутрь, край строки — рядом, «Все разделы» — в корень."}
            </p>
          ) : null}

          {sectionDraft !== null ? (
            <CatalogSectionForm
              sectionDraft={sectionDraft}
              sectionBusy={sectionBusy}
              sectionError={sectionError}
              selectedPath={selectedPath}
              setSectionDraft={setSectionDraft}
              setSectionError={setSectionError}
              createSection={createSection}
            />
          ) : null}

          <input
            ref={csvImportRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void importCsv(file);
            }}
          />
          {csvMessage ? (
            <p className="border-b border-[var(--line)] px-4 py-2 text-xs text-[var(--muted)]">
              {csvMessage}
            </p>
          ) : null}

          <CatalogMobileList
            {...rowProps}
            {...unitActions}
            sortedTableRows={sortedTableRows}
          />

          <CatalogTable
            {...rowProps}
            {...unitActions}
            tableRows={tableRows}
            sortedTableRows={sortedTableRows}
            sort={sort}
            onSort={onSort}
            toggleSelectAllVisible={toggleSelectAllVisible}
          />
        </section>
      </div>

      <CatalogAddSheet
        {...unitActions}
        addSheetOpen={addSheetOpen}
        setAddSheetOpen={setAddSheetOpen}
        onAddAction={onAddAction}
      />

      <CatalogMoreSheet
        {...selectionActions}
        {...csvActions}
        mobileMoreOpen={mobileMoreOpen}
        setMobileMoreOpen={setMobileMoreOpen}
      />

      <ItemDrawer
        item={drawer}
        onClose={() => setDrawer(null)}
        onHide={() =>
          drawer && requestHideItem({ id: drawer.id, name: drawer.name })
        }
        onSave={saveDrawerItem}
        onPhotoChange={applyPhotoChange}
        categories={categories}
        modal={false}
      />

      <KitEditorModal
        open={kitEditorOpen}
        categoryId={kitCategory?.id ?? null}
        categoryPath={kitCategory?.path}
        categories={categories}
        kit={editingKit}
        onClose={() => {
          setKitEditorOpen(false);
          setEditingKit(null);
        }}
        onSaved={() => {
          void loadKits();
          void loadCats();
        }}
      />

      <WriteOffModal
        writeOffOpen={writeOffOpen}
        setWriteOffOpen={setWriteOffOpen}
        writeOffReason={writeOffReason}
        setWriteOffReason={setWriteOffReason}
        writeOffComment={writeOffComment}
        setWriteOffComment={setWriteOffComment}
        writeOffError={writeOffError}
        bulkBusy={bulkBusy}
        selectedUnitIds={selectedUnitIds}
        confirmWriteOffUnits={confirmWriteOffUnits}
      />

      <EquipmentCardDrawer
        itemId={cardItemId}
        onClose={() => setCardItemId(null)}
        onChanged={() => {
          if (cardItemId) void ensureItemUnits(cardItemId, true);
          void loadItems();
          void loadCats();
        }}
      />

      <CatalogDeleteConfirm
        pendingConfirm={pendingConfirm}
        confirmBusy={confirmBusy}
        setPendingConfirm={setPendingConfirm}
        runConfirmedAction={runConfirmedAction}
      />
    </div>
  );
}
