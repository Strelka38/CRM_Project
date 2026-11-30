import {
  CATALOG_ADD_ACTIONS,
  type AddAction,
} from "@/components/CatalogAddToolbar";
import { ActionSheet } from "@/components/ui";
import type { CatalogClipboard } from "./types";

/** Телефон: «Добавить в каталог». */
export function CatalogAddSheet({
  addSheetOpen,
  setAddSheetOpen,
  viewingEquipmentUnits,
  addUnitToSelectedItem,
  syncSelectedItemUnits,
  onAddAction,
}: {
  addSheetOpen: boolean;
  setAddSheetOpen: (open: boolean) => void;
  viewingEquipmentUnits: boolean;
  addUnitToSelectedItem: () => Promise<void>;
  syncSelectedItemUnits: () => Promise<void>;
  onAddAction: (action: AddAction) => void;
}) {
  return (
    <ActionSheet
      open={addSheetOpen}
      onClose={() => setAddSheetOpen(false)}
      title="Добавить в каталог"
      groups={[
        {
          items: [
            ...(viewingEquipmentUnits
              ? [
                  {
                    label: "Единица",
                    onSelect: () => void addUnitToSelectedItem(),
                  },
                  {
                    label: "Догнать до склада",
                    onSelect: () => void syncSelectedItemUnits(),
                  },
                ]
              : []),
            ...CATALOG_ADD_ACTIONS.map((a) => ({
              label: a.title.replace(/^\+\s*/, ""),
              onSelect: () => onAddAction(a.id),
            })),
          ],
        },
      ]}
    />
  );
}

/** Телефон: «…» — действия с выбранным, вставка, файлы. */
export function CatalogMoreSheet({
  mobileMoreOpen,
  setMobileMoreOpen,
  selectedCount,
  selectedCategoryIds,
  clipboard,
  bulkBusy,
  csvBusy,
  csvImportRef,
  printSelectedQr,
  cutSelection,
  renameSelectedFolder,
  bulkAction,
  pasteClipboard,
  exportCsv,
  exportWarehouseCsv,
  syncAllUnitsToStock,
}: {
  mobileMoreOpen: boolean;
  setMobileMoreOpen: (open: boolean) => void;
  selectedCount: number;
  selectedCategoryIds: Set<string>;
  clipboard: CatalogClipboard | null;
  bulkBusy: boolean;
  csvBusy: boolean;
  csvImportRef: { current: HTMLInputElement | null };
  printSelectedQr: () => void;
  cutSelection: () => void;
  renameSelectedFolder: () => void;
  bulkAction: (action: "delete" | "copy") => Promise<void>;
  pasteClipboard: () => Promise<void>;
  exportCsv: () => Promise<void>;
  exportWarehouseCsv: () => Promise<void>;
  syncAllUnitsToStock: () => Promise<void>;
}) {
  return (
    <ActionSheet
      open={mobileMoreOpen}
      onClose={() => setMobileMoreOpen(false)}
      title={
        selectedCount > 0 ? `Выбрано: ${selectedCount}` : "Каталог"
      }
      groups={[
        ...(selectedCount > 0
          ? [
              {
                items: [
                  {
                    label: "Печать QR",
                    onSelect: printSelectedQr,
                  },
                  {
                    label: "Вырезать",
                    onSelect: cutSelection,
                  },
                  ...(selectedCategoryIds.size === 1
                    ? [
                        {
                          label: "Переименовать раздел",
                          onSelect: renameSelectedFolder,
                        },
                      ]
                    : []),
                  {
                    label: "Удалить",
                    danger: true,
                    disabled: bulkBusy,
                    onSelect: () => void bulkAction("delete"),
                  },
                ],
              },
            ]
          : []),
        ...(clipboard
          ? [
              {
                items: [
                  {
                    label: `Вставить: ${clipboard.label}`,
                    onSelect: () => void pasteClipboard(),
                  },
                ],
              },
            ]
          : []),
        {
          title: "Файлы",
          items: [
            {
              label: "Экспорт CSV",
              disabled: csvBusy,
              onSelect: () => void exportCsv(),
            },
            {
              label: "Импорт CSV",
              disabled: csvBusy,
              onSelect: () => csvImportRef.current?.click(),
            },
            {
              label: "Складской отчёт",
              disabled: csvBusy,
              onSelect: () => void exportWarehouseCsv(),
            },
            {
              label: "Догнать до склада",
              disabled: csvBusy,
              onSelect: () => void syncAllUnitsToStock(),
            },
          ],
        },
      ]}
    />
  );
}
