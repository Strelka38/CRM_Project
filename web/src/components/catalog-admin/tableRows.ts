import type { CatalogKit, Category, EquipUnit, Item, TableRow } from "./types";

/**
 * Строки правой панели: результаты поиска, состав комплекта, единицы позиции
 * или содержимое раздела (папки → позиции → комплекты).
 */
export function buildCatalogTableRows({
  q,
  items,
  kits,
  selectedItemId,
  selectedItem,
  selectedUnits,
  selectedKitId,
  selectedKit,
  childFolders,
}: {
  q: string;
  items: Item[];
  kits: CatalogKit[];
  selectedItemId: string | null;
  selectedItem: Item | null;
  selectedUnits: EquipUnit[];
  selectedKitId: string | null;
  selectedKit: CatalogKit | null;
  childFolders: Category[];
}): TableRow[] {
  if (q.trim()) {
    const rows: TableRow[] = [
      ...items.map(
        (item): TableRow => ({
          kind: "item",
          item,
          sortName: item.name.toLowerCase(),
        }),
      ),
      ...kits.map(
        (kit): TableRow => ({
          kind: "kit",
          kit,
          sortName: kit.name.toLowerCase(),
        }),
      ),
    ];
    rows.sort((a, b) =>
      "sortName" in a && "sortName" in b
        ? a.sortName.localeCompare(b.sortName, "ru")
        : 0,
    );
    return rows;
  }

  if (selectedKitId && selectedKit) {
    return selectedKit.components.map(
      (part): TableRow => ({ kind: "kit-part", kit: selectedKit, part }),
    );
  }

  if (selectedItemId && selectedItem) {
    return selectedUnits.map(
      (unit): TableRow => ({ kind: "unit", unit, item: selectedItem }),
    );
  }

  const rows: TableRow[] = [];
  for (const cat of childFolders) {
    rows.push({
      kind: "folder",
      cat,
      sortName: cat.name.toLowerCase(),
    });
  }
  rows.push(
    ...items.map(
      (item): TableRow => ({
        kind: "item",
        item,
        sortName: item.name.toLowerCase(),
      }),
    ),
    ...kits.map(
      (kit): TableRow => ({
        kind: "kit",
        kit,
        sortName: kit.name.toLowerCase(),
      }),
    ),
  );
  // В листинге раздела состава комплекта нет; ключ нужен только для полноты типа.
  const order: Record<TableRow["kind"], number> = {
    folder: 0,
    item: 1,
    kit: 2,
    unit: 3,
    "kit-part": 4,
  };
  rows.sort((a, b) => {
    const oa = order[a.kind];
    const ob = order[b.kind];
    if (oa !== ob) return oa - ob;
    if (a.kind === "folder" || b.kind === "folder") return 0;
    const sa = "sortName" in a ? a.sortName : "";
    const sb = "sortName" in b ? b.sortName : "";
    return sa.localeCompare(sb, "ru");
  });
  return rows;
}

/** Значение колонки для сортировки таблицы каталога. */
export function catalogRowSortValue(row: TableRow, key: string): unknown {
  if (key === "id") {
    if (row.kind === "item") return row.item.equipmentCode ?? row.item.id;
    if (row.kind === "unit") return row.unit.unitNumber;
    if (row.kind === "kit-part") {
      const ci = row.part.catalogItem as { equipmentCode?: number | null; id: string };
      return ci.equipmentCode ?? ci.id;
    }
    return "";
  }
  if (key === "name") {
    if (row.kind === "folder") return row.cat.name;
    if (row.kind === "item") return row.item.name;
    if (row.kind === "kit") return row.kit.name;
    if (row.kind === "kit-part") return row.part.catalogItem.name;
    if (row.kind === "unit") return row.unit.label || String(row.unit.unitNumber);
  }
  if (key === "price") {
    if (row.kind === "item") return row.item.basePrice;
    if (row.kind === "kit") return row.kit.computedPrice;
    if (row.kind === "kit-part") {
      const ci = row.part.catalogItem as { basePrice?: number };
      return (ci.basePrice ?? 0) * row.part.qty;
    }
    return null;
  }
  if (key === "qty") {
    if (row.kind === "item") return row.item.stockQty;
    if (row.kind === "kit") return row.kit.components.length;
    if (row.kind === "folder")
      return row.cat._count.items + row.cat._count.children + row.cat._count.kits;
    if (row.kind === "kit-part") return row.part.qty;
    if (row.kind === "unit") return 1;
  }
  return null;
}

/** Токены выбора (`item:id`, `folder:id`…) в порядке строк — для Shift-диапазона. */
export function catalogRowTokens(rows: TableRow[]): string[] {
  return rows.flatMap((row) => {
    if (row.kind === "folder") return [`folder:${row.cat.id}`];
    if (row.kind === "item") return [`item:${row.item.id}`];
    if (row.kind === "kit") return [`kit:${row.kit.id}`];
    if (row.kind === "unit") return [`unit:${row.unit.id}`];
    return [];
  });
}

/** Id выбираемых строк по типам («выбрать все» в шапке таблицы). */
export function selectableRowIds(rows: TableRow[]) {
  const itemIds = rows
    .filter((r) => r.kind === "item")
    .map((r) => (r as { kind: "item"; item: Item }).item.id);
  const kitIds = rows
    .filter((r) => r.kind === "kit")
    .map((r) => (r as { kind: "kit"; kit: CatalogKit }).kit.id);
  const unitIds = rows
    .filter((r) => r.kind === "unit")
    .map((r) => (r as { kind: "unit"; unit: EquipUnit }).unit.id);
  const categoryIds = rows
    .filter((r) => r.kind === "folder")
    .map((r) => (r as { kind: "folder"; cat: Category }).cat.id);
  return { itemIds, kitIds, unitIds, categoryIds };
}

/** Позиция / комплект по id: сначала текущий список, потом подгруженные разделы. */
export function findLoaded<T extends { id: string }>(
  id: string | null,
  list: T[],
  byCategory: Record<string, T[]>,
): T | null {
  return (
    (id &&
      (list.find((x) => x.id === id) ||
        Object.values(byCategory)
          .flat()
          .find((x) => x.id === id))) ||
    null
  );
}
