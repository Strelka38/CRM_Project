import type { RefObject } from "react";
import {
  CatalogAddToolbar,
  CatalogExportMenu,
  CatalogFolderLockButton,
  CatalogSelectionActions,
  type AddAction,
} from "@/components/CatalogAddToolbar";
import { Button } from "@/components/ui/Button";
import { IconFolder } from "@/components/ui/icons";
import type { CatalogClipboard, CatalogKit, Item } from "./types";

/** «/ Каталог / раздел / позиция» с быстрыми действиями единиц и комплекта. */
export function CatalogBreadcrumbs({
  selectedPath,
  selectedItem,
  selectedKit,
  viewingEquipmentUnits,
  bulkBusy,
  selectFolder,
  addUnitToSelectedItem,
  syncSelectedItemUnits,
  openEditKit,
}: {
  selectedPath: string;
  selectedItem: Item | null;
  selectedKit: CatalogKit | null;
  viewingEquipmentUnits: boolean;
  bulkBusy: boolean;
  selectFolder: (path: string) => void;
  addUnitToSelectedItem: () => Promise<void>;
  syncSelectedItemUnits: () => Promise<void>;
  openEditKit: (kit: CatalogKit) => void;
}) {
  return (
    <div className="border-b border-[var(--line)] px-4 py-2 text-xs text-[var(--muted)]">
      / Каталог
      {selectedPath
        ? selectedPath.split("/").map((part, i, arr) => {
            const path = arr.slice(0, i + 1).join("/");
            return (
              <span key={path}>
                {" / "}
                <button
                  type="button"
                  className="hover:text-[var(--accent)] hover:underline"
                  onClick={() => selectFolder(path)}
                >
                  {part}
                </button>
              </span>
            );
          })
        : null}
      {selectedItem ? (
        <>
          {" / "}
          <span className="text-[var(--ink)]">{selectedItem.name}</span>
          {viewingEquipmentUnits ? (
            <>
              <button
                type="button"
                disabled={bulkBusy}
                className="ml-2 text-[var(--accent)] hover:underline disabled:opacity-50"
                onClick={() => void addUnitToSelectedItem()}
              >
                + Единица
              </button>
              <button
                type="button"
                disabled={bulkBusy}
                className="ml-2 text-[var(--muted)] hover:text-[var(--accent)] hover:underline disabled:opacity-50"
                onClick={() => void syncSelectedItemUnits()}
              >
                Догнать
              </button>
            </>
          ) : null}
        </>
      ) : null}
      {selectedKit ? (
        <>
          {" / "}
          <span className="text-[var(--ink)]">{selectedKit.name}</span>
          <button
            type="button"
            className="ml-2 text-[var(--accent)] hover:underline"
            onClick={() => openEditKit(selectedKit)}
          >
            Изменить
          </button>
        </>
      ) : null}
    </div>
  );
}

/** Телефон: выбор раздела, замок папок, «…» и добавление. */
export function CatalogMobileToolbar({
  selectedPath,
  rowCount,
  foldersUnlocked,
  bulkBusy,
  viewingEquipmentUnits,
  selectedCount,
  setTreeOpen,
  toggleFolderMove,
  setMobileMoreOpen,
  setAddSheetOpen,
  addUnitToSelectedItem,
}: {
  selectedPath: string;
  rowCount: number;
  foldersUnlocked: boolean;
  bulkBusy: boolean;
  viewingEquipmentUnits: boolean;
  selectedCount: number;
  setTreeOpen: (open: boolean) => void;
  toggleFolderMove: () => void;
  setMobileMoreOpen: (open: boolean) => void;
  setAddSheetOpen: (open: boolean) => void;
  addUnitToSelectedItem: () => Promise<void>;
}) {
  return (
    <div className="flex flex-col gap-2 border-b border-[var(--line)] p-3 md:hidden">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setTreeOpen(true)}
          className="field flex min-w-0 flex-1 items-center gap-2 text-left text-sm"
        >
          <IconFolder className="shrink-0 text-[var(--muted)]" />
          <span className="truncate">
            {selectedPath ? selectedPath.split("/").pop() : "Все разделы"}
          </span>
          <span className="ml-auto shrink-0 text-caption text-[var(--muted)]">
            {rowCount}
          </span>
        </button>
        <CatalogFolderLockButton
          unlocked={foldersUnlocked}
          disabled={bulkBusy}
          onToggle={toggleFolderMove}
        />
        <Button
          variant="secondary"
          onClick={() => setMobileMoreOpen(true)}
          aria-label="Ещё действия"
          className="shrink-0 px-3"
        >
          …
        </Button>
      </div>
      {viewingEquipmentUnits ? (
        <div className="flex gap-2">
          <Button
            onClick={() => void addUnitToSelectedItem()}
            disabled={bulkBusy}
            className="flex-1"
          >
            + Единица
          </Button>
          <Button
            variant="secondary"
            onClick={() => setAddSheetOpen(true)}
            className="shrink-0 px-3"
          >
            …
          </Button>
        </div>
      ) : (
        <Button onClick={() => setAddSheetOpen(true)} className="w-full">
          Добавить в каталог
        </Button>
      )}
      {selectedCount > 0 ? (
        <p className="text-caption text-[var(--muted)]">
          Выбрано: {selectedCount} — действия в меню «…»
        </p>
      ) : null}
    </div>
  );
}

/** Десктоп: добавление, действия с выбранным, замок папок, CSV. */
export function CatalogDesktopToolbar({
  bulkBusy,
  csvBusy,
  viewingEquipmentUnits,
  selectedCount,
  selectedCategoryIds,
  clipboard,
  foldersUnlocked,
  csvImportRef,
  onAddAction,
  addUnitToSelectedItem,
  bulkAction,
  cutSelection,
  pasteClipboard,
  printSelectedQr,
  renameSelectedFolder,
  toggleFolderMove,
  exportCsv,
  exportWarehouseCsv,
  syncAllUnitsToStock,
}: {
  bulkBusy: boolean;
  csvBusy: boolean;
  viewingEquipmentUnits: boolean;
  selectedCount: number;
  selectedCategoryIds: Set<string>;
  clipboard: CatalogClipboard | null;
  foldersUnlocked: boolean;
  csvImportRef: RefObject<HTMLInputElement | null>;
  onAddAction: (action: AddAction) => void;
  addUnitToSelectedItem: () => Promise<void>;
  bulkAction: (action: "delete" | "copy") => Promise<void>;
  cutSelection: () => void;
  pasteClipboard: () => Promise<void>;
  printSelectedQr: () => void;
  renameSelectedFolder: () => void;
  toggleFolderMove: () => void;
  exportCsv: () => Promise<void>;
  exportWarehouseCsv: () => Promise<void>;
  syncAllUnitsToStock: () => Promise<void>;
}) {
  return (
    <div className="hidden w-full items-center gap-2 border-b border-[var(--line)] px-4 py-3 md:flex">
      <CatalogAddToolbar
        onAction={onAddAction}
        disabled={bulkBusy}
        onAddUnit={
          viewingEquipmentUnits
            ? () => void addUnitToSelectedItem()
            : undefined
        }
      />
      <div className="ml-auto flex items-center gap-1">
        <CatalogSelectionActions
          count={selectedCount}
          disabled={bulkBusy}
          clipboardLabel={clipboard?.label ?? null}
          canRename={selectedCategoryIds.size === 1}
          onDelete={() => void bulkAction("delete")}
          onCut={cutSelection}
          onPaste={() => void pasteClipboard()}
          onPrintQr={printSelectedQr}
          onRename={renameSelectedFolder}
        />
        <CatalogFolderLockButton
          unlocked={foldersUnlocked}
          disabled={bulkBusy}
          onToggle={toggleFolderMove}
        />
        <CatalogExportMenu
          csvBusy={csvBusy}
          onExportCsv={() => void exportCsv()}
          onImportCsv={() => csvImportRef.current?.click()}
          onExportWarehouse={() => void exportWarehouseCsv()}
          onSyncUnits={() => void syncAllUnitsToStock()}
        />
      </div>
    </div>
  );
}

/** Строка создания раздела / подраздела. */
export function CatalogSectionForm({
  sectionDraft,
  sectionBusy,
  sectionError,
  selectedPath,
  setSectionDraft,
  setSectionError,
  createSection,
}: {
  sectionDraft: string;
  sectionBusy: boolean;
  sectionError: string;
  selectedPath: string;
  setSectionDraft: (draft: string | null) => void;
  setSectionError: (error: string) => void;
  createSection: () => Promise<void>;
}) {
  return (
    <form
      className="flex flex-wrap items-center gap-1 border-b border-[var(--line)] px-4 py-3"
      onSubmit={(e) => {
        e.preventDefault();
        void createSection();
      }}
    >
      <input
        autoFocus
        value={sectionDraft}
        onChange={(e) => setSectionDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            setSectionDraft(null);
            setSectionError("");
          }
        }}
        placeholder={
          selectedPath
            ? `Подраздел в «${selectedPath.split("/").pop()}»`
            : "Название раздела"
        }
        className="field w-full py-1 text-sm md:w-52"
        disabled={sectionBusy}
      />
      <button
        type="submit"
        disabled={sectionBusy}
        className="rounded-md border border-[var(--line)] px-2 py-1 text-xs disabled:opacity-50"
      >
        {sectionBusy ? "…" : "Создать"}
      </button>
      <button
        type="button"
        className="rounded-md px-2 py-1 text-xs text-[var(--muted)] hover:text-[var(--ink)]"
        onClick={() => {
          setSectionDraft(null);
          setSectionError("");
        }}
      >
        Отмена
      </button>
      {sectionError ? (
        <span className="text-xs text-[var(--danger)]">
          {sectionError}
        </span>
      ) : null}
    </form>
  );
}
