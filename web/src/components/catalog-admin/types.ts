import type { DragEvent } from "react";
import type { DrawerItem } from "@/components/ItemDrawer";
import type { EditableKit } from "@/components/KitEditorModal";
import type { CatalogOwnerValue } from "@/lib/catalog-owner";
import type { FolderDropZone } from "@/lib/catalog-move";

export type DragPayload =
  | {
      kind: "item" | "kit";
      id: string;
      categoryId?: string | null;
      name: string;
    }
  | {
      kind: "folder";
      id: string;
      categoryId: string;
      name: string;
      path: string;
      categoryIds: string[];
    };

export type PendingConfirm =
  | { kind: "item"; id: string; name: string }
  | { kind: "kit"; id: string; name: string }
  | { kind: "category"; id: string; name: string; path: string };

export type CatalogKit = EditableKit & {
  computedPrice: number;
  category?: { id: string; name: string; path: string } | null;
};

export type Category = {
  id: string;
  name: string;
  path: string;
  parentId: string | null;
  kind: string;
  active: boolean;
  _count: { items: number; children: number; kits: number };
};

export type Item = DrawerItem & {
  cashlessOverride: number | null;
  active: boolean;
  showInCatalog?: boolean;
  equipmentCode?: number | null;
};

export type EquipUnit = {
  id: string;
  unitNumber: number;
  qrToken: string;
  label?: string | null;
  owner?: CatalogOwnerValue | null;
  inRepair?: boolean;
  active?: boolean;
};

export type TableRow =
  | { kind: "folder"; cat: Category; sortName: string }
  | { kind: "item"; item: Item; sortName: string }
  | { kind: "kit"; kit: CatalogKit; sortName: string }
  | { kind: "kit-part"; kit: CatalogKit; part: CatalogKit["components"][number] }
  | { kind: "unit"; unit: EquipUnit; item: Item };

export type CatalogClipboard = {
  itemIds: string[];
  kitIds: string[];
  categoryIds: string[];
  label: string;
};

/** Состояние, нужное строкам дерева / таблицы / мобильного списка. */
export type CatalogRowState = {
  categories: Category[];
  selectedItemIds: Set<string>;
  selectedKitIds: Set<string>;
  selectedUnitIds: Set<string>;
  selectedCategoryIds: Set<string>;
  selectedKitId: string | null;
  renamingId: string | null;
  renameValue: string;
  dragging: DragPayload | null;
  dropTargetId: string | null;
  dropZone: FolderDropZone;
  foldersUnlocked: boolean;
  bulkBusy: boolean;
};

/** Действия оркестратора, которые вызывают строки. */
export type CatalogRowActions = {
  toggleCatalogRow: (token: string, shiftKey?: boolean) => void;
  selectFolder: (path: string) => void;
  selectKit: (kit: CatalogKit) => void;
  openItemEditor: (item: Item) => void;
  openEditKit: (kit: CatalogKit) => void;
  setCardItemId: (id: string | null) => void;
  requestHideItem: (item: { id: string; name: string }) => void;
  requestHideKit: (kit: { id: string; name: string }) => void;
  removeSelectedItemUnit: (unit: EquipUnit) => Promise<void>;
  setRenameValue: (value: string) => void;
  setRenamingId: (id: string | null) => void;
  renameCategory: (cat: Category) => Promise<void>;
  startDrag: (e: DragEvent, payload: DragPayload) => void;
  endDrag: () => void;
  startFolderDrag: (e: DragEvent, cat: Category) => void;
  onCategoryDragOver: (e: DragEvent, cat: Category) => void;
  onCategoryDragLeave: (e: DragEvent, catId: string) => void;
  onCategoryDrop: (e: DragEvent, cat: Category) => Promise<void>;
};

export type CatalogRowProps = CatalogRowState & CatalogRowActions;
