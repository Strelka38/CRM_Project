import type { PickedCatalogItem, PickedKit } from "@/components/CatalogPicker";
import type { ZoneTab } from "@/components/QuoteZoneTabs";
import type { StockInfo } from "@/components/StockMarks";
import {
  isPersonnelOrServiceKind,
  SERVICES_SECTION_TITLE,
} from "@/lib/quote-defaults";
import { parseZonePricing } from "@/lib/zone-pricing";
import type { EditableBlock, KitPart } from "./types";

export function uid() {
  return `tmp-${Math.random().toString(36).slice(2, 10)}`;
}

export function newId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID().replace(/-/g, "").slice(0, 24);
  }
  return `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

export function sortedZoneBlocks(blocks: EditableBlock[], zoneId: string) {
  return blocks
    .filter((b) => b.zoneId === zoneId)
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

/** Вставка в конец раздела `sectionTitle` листа; раздела нет — создаётся в конце листа. */
export function insertAfterSection(
  list: EditableBlock[],
  zoneId: string,
  sectionTitle: string,
  item: EditableBlock,
): EditableBlock[] {
  const next = [...list];
  let sectionIdx = next.findIndex(
    (b) =>
      b.zoneId === zoneId && b.type === "SECTION" && b.title === sectionTitle,
  );
  if (sectionIdx < 0) {
    let insertAt = next.length;
    for (let i = next.length - 1; i >= 0; i--) {
      if (next[i].zoneId === zoneId) {
        insertAt = i + 1;
        break;
      }
    }
    next.splice(insertAt, 0, {
      key: uid(),
      type: "SECTION",
      sortOrder: 0,
      title: sectionTitle,
      zoneId,
    });
    sectionIdx = insertAt;
  }
  let end = sectionIdx + 1;
  while (end < next.length) {
    if (next[end].zoneId === zoneId && next[end].type === "SECTION") break;
    end++;
  }
  next.splice(end, 0, item);
  return next.map((b, i) => ({ ...b, sortOrder: i }));
}

export function sectionBlock(zoneId: string, sortOrder: number): EditableBlock {
  return {
    key: uid(),
    type: "SECTION",
    sortOrder,
    title: "Новый раздел",
    zoneId,
  };
}

export type CustomLineKind = "rental" | "service";

/** Своя строка: услуга — в раздел услуг (закуп 0, маржа = клиент), аренда — в конец. */
export function appendCustomLine(
  prev: EditableBlock[],
  kind: CustomLineKind,
  zoneId: string,
): EditableBlock[] {
  const service = kind === "service";
  const item: EditableBlock = {
    key: uid(),
    type: "ITEM",
    sortOrder: 0,
    name: service ? "Новая услуга" : "Новая позиция",
    qty: 0,
    unitPrice: 0,
    dayMode: service ? "FULL_DAYS" : "HALF_EXTRA",
    zoneId,
    itemKind: service ? "SERVICE" : "EQUIPMENT",
  };
  return service
    ? insertAfterSection(prev, zoneId, SERVICES_SECTION_TITLE, item)
    : [...prev, { ...item, sortOrder: prev.length }];
}

export function catalogItemBlock(
  item: PickedCatalogItem,
  zoneId: string,
  qty: number,
): EditableBlock {
  return {
    key: uid(),
    type: "ITEM",
    sortOrder: 0,
    name: item.name,
    qty,
    unitPrice: item.basePrice,
    cashlessOverride: item.cashlessOverride,
    dayMode: item.dayMode,
    catalogItemId: item.id,
    zoneId,
    itemKind: item.itemKind || "EQUIPMENT",
  };
}

export function pickedQty(qty: number) {
  return Math.max(1, Math.round(qty) || 1);
}

/**
 * Позиция из каталога: в том же листе — плюс к количеству, иначе новая
 * строка в разделе категории. `notice` — если такая же есть на другом листе.
 */
export function addCatalogItemToBlocks(
  prev: EditableBlock[],
  item: PickedCatalogItem,
  zoneId: string,
  qty: number,
  zones: ZoneTab[],
): { blocks: EditableBlock[]; notice: string | null } {
  const sectionTitle = isPersonnelOrServiceKind(item.itemKind)
    ? SERVICES_SECTION_TITLE
    : item.category.path.split("/")[0] || item.category.name;
  const existingSameZone = prev.find(
    (b) =>
      b.type === "ITEM" &&
      b.catalogItemId === item.id &&
      b.zoneId === zoneId &&
      !b.kitId,
  );
  if (existingSameZone) {
    return {
      blocks: prev.map((b) =>
        b.key === existingSameZone.key
          ? { ...b, qty: (Number(b.qty) || 0) + qty }
          : b,
      ),
      notice: null,
    };
  }
  const existingOther = prev.find(
    (b) =>
      b.type === "ITEM" &&
      b.catalogItemId === item.id &&
      b.zoneId !== zoneId &&
      !b.kitId,
  );
  let notice: string | null = null;
  if (existingOther) {
    const zoneName =
      zones.find((z) => z.id === existingOther.zoneId)?.name || "другой зоне";
    notice = `«${item.name}» уже есть в зоне «${zoneName}» — добавлено ещё раз`;
  }
  return {
    blocks: insertAfterSection(
      prev,
      zoneId,
      sectionTitle,
      catalogItemBlock(item, zoneId, qty),
    ),
    notice,
  };
}

export function addKitToBlocks(
  prev: EditableBlock[],
  kit: PickedKit,
  zoneId: string,
  qty: number,
): EditableBlock[] {
  const sectionTitle =
    kit.category?.path.split("/")[0] || kit.category?.name || "Комплекты";
  const existing = prev.find(
    (b) =>
      b.type === "ITEM" &&
      b.kitId === kit.id &&
      !b.catalogItemId &&
      b.zoneId === zoneId,
  );
  if (existing) {
    return prev.map((b) =>
      b.key === existing.key ? { ...b, qty: (Number(b.qty) || 0) + qty } : b,
    );
  }
  return insertAfterSection(prev, zoneId, sectionTitle, {
    key: uid(),
    type: "ITEM",
    sortOrder: 0,
    name: kit.name,
    qty,
    unitPrice: kit.computedPrice,
    dayMode: "FIXED1",
    catalogItemId: null,
    kitId: kit.id,
    zoneId,
    itemKind: "EQUIPMENT",
  });
}

export function insertCatalogItemAt(
  prev: EditableBlock[],
  zoneId: string,
  index: number,
  item: PickedCatalogItem,
  qty: number,
): EditableBlock[] {
  const zone = sortedZoneBlocks(prev, zoneId);
  const others = prev.filter((b) => b.zoneId !== zoneId);
  const at = Math.max(0, Math.min(index, zone.length));
  const nextZone = [
    ...zone.slice(0, at),
    catalogItemBlock(item, zoneId, qty),
    ...zone.slice(at),
  ];
  return [...others, ...nextZone].map((b, i) => ({ ...b, sortOrder: i }));
}

export function replaceZoneOrder(
  prev: EditableBlock[],
  zoneId: string,
  nextZoneBlocks: EditableBlock[],
): EditableBlock[] {
  const others = prev.filter((b) => b.zoneId !== zoneId);
  return [...others, ...nextZoneBlocks].map((x, i) => ({ ...x, sortOrder: i }));
}

/** Копии строк с новыми id в конце списка, на листе `targetZoneId`. */
export function cloneBlocksTo(
  prev: EditableBlock[],
  pick: (block: EditableBlock) => boolean,
  targetZoneId: string,
  makeId: () => string = newId,
): EditableBlock[] {
  const clones = prev.filter(pick).map((b) => {
    const nid = makeId();
    return { ...b, key: nid, id: nid, zoneId: targetZoneId };
  });
  return [...prev, ...clones].map((b, i) => ({ ...b, sortOrder: i }));
}

export function insertZoneCopy(
  prev: ZoneTab[],
  zone: ZoneTab,
  nextId: string,
): ZoneTab[] {
  const index = prev.findIndex((z) => z.id === zone.id);
  const copy: ZoneTab = {
    ...zone,
    id: nextId,
    name: `${zone.name} копия`,
    pricing: parseZonePricing(zone.pricing),
  };
  const next = [...prev];
  next.splice(Math.max(0, index) + 1, 0, copy);
  return next.map((z, i) => ({ ...z, sortOrder: i }));
}

export function moveZone(prev: ZoneTab[], id: string, dir: -1 | 1): ZoneTab[] {
  const index = prev.findIndex((z) => z.id === id);
  const target = index + dir;
  if (index < 0 || target < 0 || target >= prev.length) return prev;
  const next = [...prev];
  const [row] = next.splice(index, 1);
  next.splice(target, 0, row);
  return next.map((z, i) => ({ ...z, sortOrder: i }));
}

export function keyRange(
  ids: string[],
  fromId: string,
  toId: string,
): Set<string> | null {
  const from = ids.indexOf(fromId);
  const to = ids.indexOf(toId);
  if (from < 0 || to < 0) return null;
  const start = Math.min(from, to);
  const end = Math.max(from, to);
  return new Set(ids.slice(start, end + 1));
}

/** Каталожные позиции и комплекты листа, у которых можно обновить цену. */
export function priceRefreshTargets(
  blocks: EditableBlock[],
  zoneId: string,
  only?: Set<string>,
) {
  const targets = blocks.filter(
    (b) =>
      b.zoneId === zoneId && b.type === "ITEM" && (!only || only.has(b.key)),
  );
  const itemIds = [
    ...new Set(
      targets
        .map((b) => b.catalogItemId)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const kitIds = [
    ...new Set(
      targets
        .filter((b) => b.kitId && !b.catalogItemId)
        .map((b) => b.kitId as string),
    ),
  ];
  return { itemIds, kitIds };
}

export type KitComponentsResponse = {
  components?: Array<{
    qty?: number;
    catalogItem?: { basePrice?: number; name?: string };
  }>;
};

export function kitPriceFromComponents(kit: KitComponentsResponse) {
  return Array.isArray(kit.components)
    ? kit.components.reduce(
        (sum, component) =>
          sum +
          (Number(component.qty) || 0) *
            (Number(component.catalogItem?.basePrice) || 0),
        0,
      )
    : null;
}

export function kitPartsFromComponents(kit: KitComponentsResponse): KitPart[] {
  return Array.isArray(kit.components)
    ? kit.components.map((component) => ({
        name: component.catalogItem?.name || "Позиция",
        qty: Number(component.qty) || 0,
      }))
    : [];
}

export type CatalogPrice = {
  basePrice: number;
  cashlessOverride: number | null;
  itemKind?: string;
};

export function applyCatalogPrices(
  blocks: EditableBlock[],
  zoneId: string,
  only: Set<string> | undefined,
  itemPrices: Map<string, CatalogPrice>,
  kitPrices: Map<string, number>,
): { blocks: EditableBlock[]; updated: number } {
  let updated = 0;
  const next = blocks.map((b) => {
    if (b.zoneId !== zoneId || b.type !== "ITEM") return b;
    if (only && !only.has(b.key)) return b;
    if (b.catalogItemId && itemPrices.has(b.catalogItemId)) {
      const item = itemPrices.get(b.catalogItemId)!;
      updated += 1;
      return {
        ...b,
        unitPrice: Number(item.basePrice) || 0,
        cashlessOverride: item.cashlessOverride ?? null,
        itemKind: item.itemKind ?? b.itemKind,
      };
    }
    if (b.kitId && !b.catalogItemId && kitPrices.has(b.kitId)) {
      updated += 1;
      return { ...b, unitPrice: kitPrices.get(b.kitId) || 0 };
    }
    return b;
  });
  return { blocks: next, updated };
}

export function zoneKitIds(blocks: EditableBlock[], zoneId: string) {
  return [
    ...new Set(
      blocks
        .filter((b) => b.zoneId === zoneId && b.kitId && !b.catalogItemId)
        .map((b) => b.kitId as string),
    ),
  ];
}

export function catalogIdsKey(blocks: EditableBlock[]) {
  const ids = [
    ...new Set(
      blocks
        .filter((b) => b.type === "ITEM" && b.catalogItemId)
        .map((b) => b.catalogItemId!),
    ),
  ].sort();
  return ids.join(",");
}

export function kitQtyById(blocks: EditableBlock[]) {
  const map = new Map<string, number>();
  for (const block of blocks) {
    if (block.type !== "ITEM" || !block.kitId || block.catalogItemId) continue;
    map.set(block.kitId, (map.get(block.kitId) || 0) + (Number(block.qty) || 0));
  }
  return map;
}

/** Сколько не хватает на складе под позицию; комплекты не считаются. */
export function stockShortfall(
  block: { catalogItemId?: string | null; kitId?: string | null },
  stockMap: Record<string, StockInfo | null>,
  neededByItem: Map<string, number>,
) {
  const itemId = block.catalogItemId || null;
  if (!itemId || (block.kitId && !block.catalogItemId)) return 0;
  const stock = stockMap[itemId];
  const needed = neededByItem.get(itemId) || 0;
  if (!stock || stock.unlimited || needed <= stock.available) return 0;
  return needed - stock.available;
}
