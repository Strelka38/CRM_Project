import { defaultQuoteZones } from "@/lib/quote-defaults";
import type { ZonePricing } from "@/lib/zone-pricing";

export type CloneZone = {
  name: string;
  sortOrder: number;
  /** Скидки листа (аренда / расходники / услуги) из импорта Головы. */
  pricing?: ZonePricing;
};

export type CloneBlock = {
  type: "SECTION" | "ITEM" | "NOTE" | "KIT_HEADER" | string;
  sortOrder: number;
  title?: string | null;
  name?: string | null;
  qty?: number | null;
  unitPrice?: number | null;
  cashlessOverride?: number | null;
  dayMode?: string | null;
  dayCoefOverride?: number | null;
  catalogItemId?: string | null;
  kitId?: string | null;
  itemKind?: string | null;
  /** Index into zones array */
  zoneIndex: number;
};

export type QuoteStructurePayload = {
  zones: CloneZone[];
  blocks: CloneBlock[];
};

export function parseTemplatePayload(raw: unknown): QuoteStructurePayload {
  const data = raw as Partial<QuoteStructurePayload>;
  const zones =
    Array.isArray(data.zones) && data.zones.length > 0
      ? data.zones.map((z, i) => ({
          name: String(z?.name || "Зона").trim() || "Зона",
          sortOrder: Number.isFinite(z?.sortOrder) ? Number(z.sortOrder) : i,
        }))
      : defaultQuoteZones();
  const blocks: CloneBlock[] = Array.isArray(data.blocks)
    ? data.blocks.map((b, i) => ({
        type: (b?.type || "ITEM") as CloneBlock["type"],
        sortOrder: Number.isFinite(b?.sortOrder) ? Number(b.sortOrder) : i,
        title: b?.title ?? null,
        name: b?.name ?? null,
        qty: b?.qty ?? 0,
        unitPrice: b?.unitPrice ?? 0,
        cashlessOverride: b?.cashlessOverride ?? null,
        dayMode: b?.dayMode ?? "HALF_EXTRA",
        dayCoefOverride: b?.dayCoefOverride ?? null,
        catalogItemId: b?.catalogItemId ?? null,
        kitId: b?.kitId ?? null,
        itemKind: b?.itemKind ?? null,
        zoneIndex: Math.max(0, Number(b?.zoneIndex) || 0),
      }))
    : [];
  return { zones, blocks };
}

/** Сколько вкладок смета держит, прежде чем лишние листы собираются в один. */
export const MAX_QUOTE_ZONES = 12;

/**
 * Если вкладок больше, чем есть места, хвост собирается в одну вкладку «Остальное».
 * budget — сколько вкладок можно занять этим импортом.
 */
export function fitImportedZones(
  structure: QuoteStructurePayload,
  budget: number,
): { structure: QuoteStructurePayload; folded: string[] } {
  const zones = structure.zones;
  const room = Math.max(0, Math.floor(budget));
  if (room === 0 || zones.length <= room) {
    return { structure, folded: [] };
  }
  const keep = Math.max(0, room - 1);
  const foldedZones = zones.slice(keep);
  const folded = foldedZones.map((zone) => zone.name || "Лист");
  const kept = zones.slice(0, keep).map((zone, index) => ({
    ...zone,
    sortOrder: index,
  }));
  const restIndex = kept.length;
  const nextZones = [
    ...kept,
    { name: "Остальное", sortOrder: restIndex },
  ];
  const keptBlocks = structure.blocks
    .filter((block) => block.zoneIndex < keep)
    .map((block) => ({ ...block }));
  const extra: CloneBlock[] = [];
  let order = keptBlocks.reduce((max, block) => Math.max(max, block.sortOrder), -1) + 1;
  foldedZones.forEach((zone, index) => {
    const sourceIndex = keep + index;
    extra.push({
      type: "SECTION",
      sortOrder: order,
      title: zone.name || "Лист",
      name: zone.name || "Лист",
      zoneIndex: restIndex,
    });
    order += 1;
    for (const block of structure.blocks) {
      if (block.zoneIndex !== sourceIndex) continue;
      extra.push({ ...block, zoneIndex: restIndex, sortOrder: order });
      order += 1;
    }
  });
  return {
    structure: { zones: nextZones, blocks: [...keptBlocks, ...extra] },
    folded,
  };
}
