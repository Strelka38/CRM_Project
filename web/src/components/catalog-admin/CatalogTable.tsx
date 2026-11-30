import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { RowCheckbox, SortableTh, TableColumns } from "@/components/ui";
import { IconGripVertical } from "@/components/ui/icons";
import { isFolderDropBlocked } from "@/lib/catalog-move";
import { formatUnitId } from "@/lib/equipment-id";
import { formatMoney } from "@/lib/format";
import type { SortState } from "@/lib/table-sort";
import { CardProfileButton, FirmTag, TypeGlyph } from "./glyphs";
import type { CatalogRowProps, TableRow } from "./types";

/** Таблица каталога (десктоп): разделы, позиции, комплекты, состав, единицы. */
export function CatalogTable({
  tableRows,
  sortedTableRows,
  sort,
  onSort,
  toggleSelectAllVisible,
  viewingEquipmentUnits,
  addUnitToSelectedItem,
  syncSelectedItemUnits,
  ...props
}: CatalogRowProps & {
  tableRows: TableRow[];
  sortedTableRows: TableRow[];
  sort: SortState | null;
  onSort: (key: string) => void;
  toggleSelectAllVisible: () => void;
  viewingEquipmentUnits: boolean;
  addUnitToSelectedItem: () => Promise<void>;
  syncSelectedItemUnits: () => Promise<void>;
}) {
  const {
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
  } = props;
  return (
    <TableColumns
      tableId="catalog"
      className="data-table-shell hidden overflow-x-auto md:block"
    >
      <table className="data-table w-full text-sm">
        <thead className="bg-[var(--table-head)] text-caption font-medium text-[var(--muted)]">
          <tr>
            <th className="w-10 px-2 py-2">
              <input
                type="checkbox"
                checked={
                  tableRows.some(
                    (r) =>
                      r.kind === "item" ||
                      r.kind === "kit" ||
                      r.kind === "unit" ||
                      r.kind === "folder",
                  ) &&
                  tableRows.every((r) =>
                    r.kind === "item"
                      ? selectedItemIds.has(r.item.id)
                      : r.kind === "kit"
                        ? selectedKitIds.has(r.kit.id)
                        : r.kind === "unit"
                          ? selectedUnitIds.has(r.unit.id)
                          : r.kind === "folder"
                            ? selectedCategoryIds.has(r.cat.id)
                            : true,
                  )
                }
                onChange={toggleSelectAllVisible}
                aria-label="Выбрать все"
              />
            </th>
            <SortableTh
              label="ID"
              sortKey="id"
              state={sort}
              onSort={onSort}
              className="w-16 px-2 py-2"
            />
            <SortableTh
              label="Наименование"
              sortKey="name"
              state={sort}
              onSort={onSort}
              className="min-w-[14rem] px-3 py-2"
            />
            <SortableTh
              label="Цена"
              sortKey="price"
              state={sort}
              onSort={onSort}
              className="w-24 px-2 py-2"
            />
            <SortableTh
              label="Кол-во"
              sortKey="qty"
              state={sort}
              onSort={onSort}
              className="w-16 px-2 py-2"
            />
            <th className="w-12 px-2 py-2" />
          </tr>
        </thead>
        <tbody>
          {sortedTableRows.length === 0 ? (
            <tr>
              <td
                colSpan={6}
                className="px-3 py-10 text-center text-sm text-[var(--muted)]"
              >
                {viewingEquipmentUnits ? (
                  <div className="flex flex-col items-center gap-3">
                    <p>Нет единиц у этой позиции</p>
                    <div className="flex flex-wrap justify-center gap-2">
                      <Button
                        size="sm"
                        disabled={bulkBusy}
                        onClick={() => void addUnitToSelectedItem()}
                      >
                        + Единица
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={bulkBusy}
                        onClick={() => void syncSelectedItemUnits()}
                      >
                        Догнать до склада
                      </Button>
                    </div>
                  </div>
                ) : (
                  "Нет позиций в этом разделе"
                )}
              </td>
            </tr>
          ) : (
            sortedTableRows.map((row) => {
              if (row.kind === "folder") {
                const { cat } = row;
                const isRenaming = renamingId === cat.id;
                const isDropTarget =
                  dropTargetId === cat.id && dragging != null;
                const folderBlocked =
                  dragging?.kind === "folder" &&
                  isFolderDropBlocked(
                    categories,
                    dragging.categoryIds,
                    cat,
                    dropZone,
                  );
                const draggingFolder =
                  dragging?.kind === "folder" &&
                  dragging.categoryIds.includes(cat.id);
                return (
                  <tr
                    key={`folder-${cat.id}`}
                    onDragOver={(e) => onCategoryDragOver(e, cat)}
                    onDragLeave={(e) => onCategoryDragLeave(e, cat.id)}
                    onDrop={(e) => void onCategoryDrop(e, cat)}
                    className={`border-t border-[var(--line)] hover:bg-[var(--panel-muted)] ${
                      draggingFolder ? "opacity-40" : ""
                    } ${
                      isDropTarget && folderBlocked
                        ? "opacity-60"
                        : isDropTarget &&
                            dragging?.kind === "folder" &&
                            dropZone === "before"
                          ? "shadow-[inset_0_2px_0_0_var(--accent)]"
                          : isDropTarget &&
                              dragging?.kind === "folder" &&
                              dropZone === "after"
                            ? "shadow-[inset_0_-2px_0_0_var(--accent)]"
                            : isDropTarget
                              ? "bg-[var(--accent)]/15"
                              : selectedCategoryIds.has(cat.id)
                                ? "bg-[var(--selected)]/40"
                                : ""
                    }`}
                  >
                    <td className="px-2 py-2 text-center">
                      <RowCheckbox
                        checked={selectedCategoryIds.has(cat.id)}
                        label={`Выбрать ${cat.name}`}
                        onToggle={(shiftKey) =>
                          toggleCatalogRow(`folder:${cat.id}`, shiftKey)
                        }
                      />
                    </td>
                    <td className="px-2 py-2 text-[var(--muted)]">—</td>
                    <td className="px-3 py-2" colSpan={3}>
                      {isRenaming ? (
                        <input
                          className="field my-0.5 min-w-0 w-full max-w-sm py-0.5 text-sm"
                          value={renameValue}
                          autoFocus
                          onChange={(e) => setRenameValue(e.target.value)}
                          onBlur={() => void renameCategory(cat)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              void renameCategory(cat);
                            }
                            if (e.key === "Escape") setRenamingId(null);
                          }}
                          onClick={(e) => e.stopPropagation()}
                        />
                      ) : (
                        <button
                          type="button"
                          draggable={foldersUnlocked}
                          onDragStart={(e) => {
                            e.stopPropagation();
                            startFolderDrag(e, cat);
                          }}
                          onDragEnd={endDrag}
                          onDragOver={(e) => onCategoryDragOver(e, cat)}
                          onDragLeave={(e) => onCategoryDragLeave(e, cat.id)}
                          onDrop={(e) => void onCategoryDrop(e, cat)}
                          title={
                            foldersUnlocked
                              ? "Перетащите раздел"
                              : undefined
                          }
                          className={`inline-flex items-center gap-2 font-semibold text-[var(--ink)] hover:underline ${
                            foldersUnlocked
                              ? "cursor-grab active:cursor-grabbing"
                              : ""
                          }`}
                          onClick={() => selectFolder(cat.path)}
                        >
                          <TypeGlyph kind="folder" />
                          {cat.name}
                        </button>
                      )}
                    </td>
                    <td />
                  </tr>
                );
              }

              if (row.kind === "kit-part") {
                const { kit, part } = row;
                const ci = part.catalogItem;
                return (
                  <tr
                    key={`kit-part-${kit.id}-${ci.id}`}
                    className="border-t border-[var(--line)] hover:bg-[var(--panel-muted)]"
                  >
                    <td className="px-2 py-2" />
                    <td className="px-2 py-2 tabular-nums text-xs text-[var(--muted)]">
                      {"equipmentCode" in ci && ci.equipmentCode
                        ? String(ci.equipmentCode)
                        : ci.id.slice(-6)}
                    </td>
                    <td className="px-3 py-2">
                      <span className="inline-flex items-center gap-2 font-semibold text-[var(--ink)]">
                        <TypeGlyph
                          kind={
                            "itemKind" in ci && typeof ci.itemKind === "string"
                              ? ci.itemKind
                              : "EQUIPMENT"
                          }
                        />
                        {ci.name}
                      </span>
                    </td>
                    <td className="px-2 py-2 tabular-nums">
                      {formatMoney(ci.basePrice)}
                    </td>
                    <td className="px-2 py-2 text-center tabular-nums">
                      {part.qty}
                    </td>
                    <td className="px-2 py-2 text-right">
                      <CardProfileButton
                        label="Карточка"
                        onClick={() => setCardItemId(ci.id)}
                      />
                    </td>
                  </tr>
                );
              }

              if (row.kind === "unit") {
                const { unit, item } = row;
                const article = formatUnitId(
                  item.equipmentCode,
                  unit.unitNumber,
                );
                return (
                  <tr
                    key={`unit-${unit.id}`}
                    className={`border-t border-[var(--line)] hover:bg-[var(--panel-muted)] ${
                      selectedUnitIds.has(unit.id)
                        ? "bg-[var(--selected)]/40"
                        : ""
                    }`}
                  >
                    <td className="px-2 py-2 text-center">
                      <RowCheckbox
                        checked={selectedUnitIds.has(unit.id)}
                        label={`Выбрать ${article}`}
                        onToggle={(shiftKey) =>
                          toggleCatalogRow(`unit:${unit.id}`, shiftKey)
                        }
                      />
                    </td>
                    <td className="px-2 py-2 tabular-nums text-xs text-[var(--muted)]">
                      {article}
                    </td>
                    <td className="px-3 py-2">
                      <Link
                        href={`/q/${unit.qrToken}`}
                        target="_blank"
                        className="inline-flex items-center gap-2 font-semibold text-[var(--ink)] hover:underline"
                      >
                        <TypeGlyph kind="unit" />
                        {unit.label || `Ед. №${unit.unitNumber}`}
                        <FirmTag
                          owners={unit.owner ? [unit.owner] : []}
                        />
                      </Link>
                    </td>
                    <td className="px-2 py-2 text-[var(--muted)]">—</td>
                    <td className="px-2 py-2 text-center tabular-nums">
                      1
                    </td>
                    <td className="px-2 py-2 text-right">
                      <button
                        type="button"
                        disabled={bulkBusy}
                        className="mr-2 text-sm text-[var(--danger)] hover:underline disabled:opacity-50"
                        onClick={() => void removeSelectedItemUnit(unit)}
                      >
                        Убрать
                      </button>
                      <CardProfileButton
                        label="Карточка"
                        onClick={() => setCardItemId(item.id)}
                      />
                    </td>
                  </tr>
                );
              }

              if (row.kind === "kit") {
                const { kit } = row;
                const isDragging =
                  dragging?.kind === "kit" && dragging.id === kit.id;
                return (
                  <tr
                    key={`kit-${kit.id}`}
                    className={`border-t border-[var(--line)] hover:bg-[var(--panel-muted)] ${
                      isDragging ? "opacity-40" : ""
                    } ${selectedKitIds.has(kit.id) || selectedKitId === kit.id ? "bg-[var(--selected)]/40" : ""}`}
                  >
                    <td className="px-2 py-2 text-center">
                      <RowCheckbox
                        checked={selectedKitIds.has(kit.id)}
                        label={`Выбрать ${kit.name}`}
                        onToggle={(shiftKey) =>
                          toggleCatalogRow(`kit:${kit.id}`, shiftKey)
                        }
                      />
                    </td>
                    <td className="px-2 py-2 text-[var(--muted)]">—</td>
                    <td className="px-3 py-2">
                      <button
                        type="button"
                        className="inline-flex items-center gap-2 text-left font-semibold text-[var(--ink)] hover:underline"
                        onClick={() => selectKit(kit)}
                      >
                        <TypeGlyph kind="kit" />
                        <span className="min-w-0">
                          {kit.name}
                          {kit.showInCatalog !== true ? (
                            <span className="ml-1.5 rounded border border-[var(--line)] px-1 py-0.5 text-caption font-normal text-[var(--muted)]">
                              не в смете
                            </span>
                          ) : null}
                        </span>
                      </button>
                      <div className="mt-0.5 text-xs text-[var(--muted)]">
                        <span
                          draggable
                          title="Перетащить в раздел"
                          onDragStart={(e) =>
                            startDrag(e, {
                              kind: "kit",
                              id: kit.id,
                              categoryId: kit.categoryId,
                              name: kit.name,
                            })
                          }
                          onDragEnd={endDrag}
                          className="mr-1 inline-block cursor-grab select-none align-middle active:cursor-grabbing"
                        >
                          <IconGripVertical size={12} />
                        </span>
                        {kit.components.length} в сост.
                      </div>
                    </td>
                    <td className="px-2 py-2 tabular-nums text-[var(--muted)]">
                      {formatMoney(kit.computedPrice)}
                    </td>
                    <td className="px-2 py-2 text-center text-[var(--muted)]">
                      —
                    </td>
                    <td className="px-2 py-2 text-right">
                      <button
                        type="button"
                        className="mr-2 text-sm text-[var(--accent)] hover:underline"
                        onClick={() => openEditKit(kit)}
                      >
                        Изменить
                      </button>
                      <button
                        type="button"
                        className="text-sm text-[var(--danger)]"
                        onClick={() =>
                          requestHideKit({
                            id: kit.id,
                            name: kit.name,
                          })
                        }
                      >
                        Удалить
                      </button>
                    </td>
                  </tr>
                );
              }

              const { item } = row;
              return (
                <tr
                  key={`item-${item.id}`}
                  className={`border-t border-[var(--line)] hover:bg-[var(--panel-muted)] ${
                    selectedItemIds.has(item.id)
                      ? "bg-[var(--selected)]/40"
                      : ""
                  }`}
                >
                  <td className="px-2 py-2 text-center">
                      <RowCheckbox
                        checked={selectedItemIds.has(item.id)}
                        label={`Выбрать ${item.name}`}
                        onToggle={(shiftKey) =>
                          toggleCatalogRow(`item:${item.id}`, shiftKey)
                        }
                      />
                  </td>
                  <td className="px-2 py-2 tabular-nums text-xs text-[var(--muted)]">
                    {item.equipmentCode ?? item.id.slice(-6)}
                  </td>
                  <td className="px-3 py-2">
                    <button
                      type="button"
                      className="inline-flex max-w-full items-center gap-2 text-left font-semibold text-[var(--ink)] hover:underline"
                      onClick={() => openItemEditor(item)}
                    >
                      <TypeGlyph kind={item.itemKind || "EQUIPMENT"} />
                      <span className="min-w-0">
                        {item.name}
                        <FirmTag owners={item.owners} owner={item.owner} />
                        {item.showInCatalog === false ? (
                          <span className="ml-1.5 rounded border border-[var(--line)] px-1 py-0.5 text-caption font-normal text-[var(--muted)]">
                            не в смете
                          </span>
                        ) : null}
                      </span>
                    </button>
                  </td>
                  <td className="px-2 py-2 tabular-nums">
                    {formatMoney(item.basePrice)}
                  </td>
                  <td className="px-2 py-2 text-center tabular-nums">
                    {item.stockQty}
                  </td>
                  <td className="px-2 py-2 text-right">
                    {item.itemKind === "EQUIPMENT" || !item.itemKind ? (
                      <CardProfileButton
                        label="Карточка"
                        onClick={() => setCardItemId(item.id)}
                      />
                    ) : (
                      <button
                        type="button"
                        className="text-sm text-[var(--danger)]"
                        onClick={() =>
                          requestHideItem({
                            id: item.id,
                            name: item.name,
                          })
                        }
                      >
                        Удалить
                      </button>
                    )}
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </TableColumns>
  );
}
