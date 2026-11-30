import Link from "next/link";
import type { DragEvent, ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { RowCheckbox } from "@/components/ui";
import { isFolderDropBlocked } from "@/lib/catalog-move";
import { formatUnitId } from "@/lib/equipment-id";
import { formatMoney } from "@/lib/format";
import { CardProfileButton, FirmTag, TypeGlyph } from "./glyphs";
import type { CatalogRowProps, TableRow } from "./types";

export function catalogMobileRowKey(row: TableRow): string {
  if (row.kind === "folder") return `m-folder-${row.cat.id}`;
  if (row.kind === "kit-part") return `m-kit-part-${row.kit.id}-${row.part.catalogItem.id}`;
  if (row.kind === "unit") return `m-unit-${row.unit.id}`;
  if (row.kind === "kit") return `m-kit-${row.kit.id}`;
  return `m-item-${row.item.id}`;
}

/**
 * Строка таблицы как карточка: на 390px пять колонок не помещаются,
 * поэтому ID и количество уходят в подпись под названием.
 */
export function CatalogMobileRow({
  row,
  ...props
}: CatalogRowProps & { row: TableRow }) {
  const {
    categories,
    selectedItemIds,
    selectedKitIds,
    selectedUnitIds,
    selectedCategoryIds,
    renamingId,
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
    endDrag,
    startFolderDrag,
    onCategoryDragOver,
    onCategoryDragLeave,
    onCategoryDrop,
  } = props;
  const shell = (
    key: string,
    opts: {
      checked?: boolean;
      onCheck?: (shiftKey: boolean) => void;
      glyph: ReactNode;
      title: ReactNode;
      meta?: ReactNode;
      price?: string;
      qty?: ReactNode;
      actions?: ReactNode;
      draggable?: boolean;
      onDragStart?: (e: DragEvent) => void;
      onDragEnd?: () => void;
      onDragOver?: (e: DragEvent) => void;
      onDragLeave?: (e: DragEvent) => void;
      onDrop?: (e: DragEvent) => void;
      className?: string;
    },
  ) => (
    <li
      key={key}
      draggable={opts.draggable}
      onDragStart={opts.onDragStart}
      onDragEnd={opts.onDragEnd}
      onDragOver={opts.onDragOver}
      onDragLeave={opts.onDragLeave}
      onDrop={opts.onDrop}
      className={`px-3 py-2.5 ${opts.className ?? ""} ${
        opts.draggable ? "cursor-grab active:cursor-grabbing" : ""
      } ${opts.checked ? "bg-[var(--selected)]/40" : ""}`}
    >
      <div className="flex items-start gap-2.5">
        {opts.onCheck ? (
          <RowCheckbox
            checked={opts.checked ?? false}
            label="Выбрать"
            onToggle={(shiftKey) => opts.onCheck?.(shiftKey)}
            className="mt-1 size-4 shrink-0"
          />
        ) : (
          <span className="mt-1 size-4 shrink-0" />
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-2">
            <span className="mt-0.5 shrink-0 text-[var(--muted)]">
              {opts.glyph}
            </span>
            <div className="min-w-0 flex-1">{opts.title}</div>
          </div>
          {opts.meta ? (
            <p className="mt-0.5 text-caption text-[var(--muted)]">
              {opts.meta}
            </p>
          ) : null}
          {opts.price || opts.qty !== undefined ? (
            <p className="mt-1 flex items-baseline gap-3 text-sm tabular-nums">
              {opts.price ? <span>{opts.price}</span> : null}
              {opts.qty !== undefined ? (
                <span className="text-[var(--muted)]">{opts.qty}</span>
              ) : null}
            </p>
          ) : null}
          {opts.actions ? (
            <div className="mt-1.5 flex flex-wrap items-center gap-3">
              {opts.actions}
            </div>
          ) : null}
        </div>
      </div>
    </li>
  );

  if (row.kind === "folder") {
    const { cat } = row;
    const isDropTarget = dropTargetId === cat.id && dragging != null;
    const folderBlocked =
      dragging?.kind === "folder" &&
      isFolderDropBlocked(categories, dragging.categoryIds, cat, dropZone);
    return shell(`m-folder-${cat.id}`, {
      checked: selectedCategoryIds.has(cat.id),
      onCheck: (shiftKey) => toggleCatalogRow(`folder:${cat.id}`, shiftKey),
      onDragOver: (e) => onCategoryDragOver(e, cat),
      onDragLeave: (e) => onCategoryDragLeave(e, cat.id),
      onDrop: (e) => void onCategoryDrop(e, cat),
      className:
        dragging?.kind === "folder" && dragging.categoryIds.includes(cat.id)
          ? "opacity-40"
          : isDropTarget && folderBlocked
            ? "opacity-60"
            : isDropTarget && dragging?.kind === "folder" && dropZone === "before"
              ? "shadow-[inset_0_2px_0_0_var(--accent)]"
              : isDropTarget && dragging?.kind === "folder" && dropZone === "after"
                ? "shadow-[inset_0_-2px_0_0_var(--accent)]"
                : isDropTarget
                  ? "bg-[var(--accent)]/15"
                  : "",
      glyph: <TypeGlyph kind="folder" />,
      title: (
        <button
          type="button"
          draggable={foldersUnlocked && renamingId !== cat.id}
          onDragStart={(e) => {
            e.stopPropagation();
            startFolderDrag(e, cat);
          }}
          onDragEnd={endDrag}
          className={`text-left font-semibold text-[var(--ink)] ${
            foldersUnlocked ? "cursor-grab active:cursor-grabbing" : ""
          }`}
          onClick={() => selectFolder(cat.path)}
        >
          {cat.name}
        </button>
      ),
      meta: `${cat._count.children} разд. · ${cat._count.items} поз. · ${cat._count.kits} компл.`,
    });
  }

  if (row.kind === "kit-part") {
    const { kit, part } = row;
    const ci = part.catalogItem;
    return shell(`m-kit-part-${kit.id}-${ci.id}`, {
      glyph: (
        <TypeGlyph
          kind={
            "itemKind" in ci && typeof ci.itemKind === "string"
              ? ci.itemKind
              : "EQUIPMENT"
          }
        />
      ),
      title: <span className="font-semibold">{ci.name}</span>,
      meta:
        "equipmentCode" in ci && ci.equipmentCode
          ? String(ci.equipmentCode)
          : ci.id.slice(-6),
      price: formatMoney(ci.basePrice),
      qty: `${part.qty} шт.`,
      actions: (
        <CardProfileButton
          label="Карточка"
          onClick={() => setCardItemId(ci.id)}
        />
      ),
    });
  }

  if (row.kind === "unit") {
    const { unit, item } = row;
    const article = formatUnitId(item.equipmentCode, unit.unitNumber);
    return shell(`m-unit-${unit.id}`, {
      checked: selectedUnitIds.has(unit.id),
      onCheck: (shiftKey) => toggleCatalogRow(`unit:${unit.id}`, shiftKey),
      glyph: <TypeGlyph kind="unit" />,
      title: (
        <Link
          href={`/q/${unit.qrToken}`}
          target="_blank"
          className="font-semibold text-[var(--ink)]"
        >
          {unit.label || `Ед. №${unit.unitNumber}`}
          <FirmTag owners={unit.owner ? [unit.owner] : []} />
        </Link>
      ),
      meta: article,
      actions: (
        <>
          <button
            type="button"
            disabled={bulkBusy}
            className="text-sm text-[var(--danger)] disabled:opacity-50"
            onClick={() => void removeSelectedItemUnit(unit)}
          >
            Убрать
          </button>
          <CardProfileButton
            label="Карточка"
            onClick={() => setCardItemId(item.id)}
          />
        </>
      ),
    });
  }

  if (row.kind === "kit") {
    const { kit } = row;
    return shell(`m-kit-${kit.id}`, {
      checked: selectedKitIds.has(kit.id),
      onCheck: (shiftKey) => toggleCatalogRow(`kit:${kit.id}`, shiftKey),
      glyph: <TypeGlyph kind="kit" />,
      title: (
        <button
          type="button"
          className="text-left font-semibold text-[var(--ink)]"
          onClick={() => selectKit(kit)}
        >
          {kit.name}
          {kit.showInCatalog !== true ? (
            <span className="ml-1.5 rounded border border-[var(--line)] px-1 py-0.5 text-caption font-normal text-[var(--muted)]">
              не в смете
            </span>
          ) : null}
        </button>
      ),
      meta: `${kit.components.length} в составе`,
      price: formatMoney(kit.computedPrice),
      actions: (
        <>
          <button
            type="button"
            className="text-sm text-[var(--accent)]"
            onClick={() => openEditKit(kit)}
          >
            Изменить
          </button>
          <button
            type="button"
            className="text-sm text-[var(--danger)]"
            onClick={() => requestHideKit({ id: kit.id, name: kit.name })}
          >
            Удалить
          </button>
        </>
      ),
    });
  }

  const { item } = row;
  const isEquipment = item.itemKind === "EQUIPMENT" || !item.itemKind;
  return shell(`m-item-${item.id}`, {
    checked: selectedItemIds.has(item.id),
    onCheck: (shiftKey) => toggleCatalogRow(`item:${item.id}`, shiftKey),
    glyph: <TypeGlyph kind={item.itemKind || "EQUIPMENT"} />,
    title: (
      <button
        type="button"
        className="text-left font-semibold text-[var(--ink)]"
        onClick={() => openItemEditor(item)}
      >
        {item.name}
        <FirmTag owners={item.owners} owner={item.owner} />
        {item.showInCatalog === false ? (
          <span className="ml-1.5 rounded border border-[var(--line)] px-1 py-0.5 text-caption font-normal text-[var(--muted)]">
            не в смете
          </span>
        ) : null}
      </button>
    ),
    meta: item.equipmentCode ?? item.id.slice(-6),
    price: formatMoney(item.basePrice),
    qty: `${item.stockQty} шт.`,
    actions: isEquipment ? (
      <CardProfileButton
        label="Карточка"
        onClick={() => setCardItemId(item.id)}
      />
    ) : (
      <button
        type="button"
        className="text-sm text-[var(--danger)]"
        onClick={() => requestHideItem({ id: item.id, name: item.name })}
      >
        Удалить
      </button>
    ),
  });
}

/** Мобильный список каталога (вместо таблицы на узком экране). */
export function CatalogMobileList({
  sortedTableRows,
  viewingEquipmentUnits,
  addUnitToSelectedItem,
  syncSelectedItemUnits,
  ...rowProps
}: CatalogRowProps & {
  sortedTableRows: TableRow[];
  viewingEquipmentUnits: boolean;
  addUnitToSelectedItem: () => Promise<void>;
  syncSelectedItemUnits: () => Promise<void>;
}) {
  const { bulkBusy } = rowProps;
  return (
    <ul className="divide-y divide-[var(--line)] md:hidden">
      {sortedTableRows.length === 0 ? (
        <li className="px-4 py-10 text-center text-sm text-[var(--muted)]">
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
        </li>
      ) : (
        sortedTableRows.map((row) => (
          <CatalogMobileRow key={catalogMobileRowKey(row)} row={row} {...rowProps} />
        ))
      )}
    </ul>
  );
}
