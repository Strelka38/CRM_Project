export const DEFAULT_QUOTE_ZONE_NAMES = [
  "Звук",
  "Свет",
  "Видео",
  "Трансляция",
  "Разное",
] as const;

export const SERVICES_SECTION_TITLE = "Услуги";

export type DefaultQuoteZone = { name: string; sortOrder: number };

export function defaultQuoteZones(): DefaultQuoteZone[] {
  return [{ name: "Зона 1", sortOrder: 0 }];
}

export function isPersonnelOrServiceKind(
  itemKind: string | null | undefined,
): boolean {
  const kind = String(itemKind || "").toUpperCase();
  return kind === "PERSONNEL" || kind === "SERVICE";
}

const ITEM_KINDS = [
  "EQUIPMENT",
  "PERSONNEL",
  "SERVICE",
  "CONSUMABLE",
  "COMPONENT",
  "OTHER",
] as const;

export type QuoteItemKind = (typeof ITEM_KINDS)[number];

/** Каталог важнее снимка на строке: смена вида в каталоге подхватывается при загрузке. */
export function blockItemKind(
  block: {
    itemKind?: string | null;
    catalogItem?: { itemKind?: string | null } | null;
  } | null | undefined,
): string | null {
  if (!block) return null;
  return block.catalogItem?.itemKind ?? block.itemKind ?? null;
}

export function parseItemKind(
  value: string | null | undefined,
): QuoteItemKind | null {
  if (!value) return null;
  return (ITEM_KINDS as readonly string[]).includes(value)
    ? (value as QuoteItemKind)
    : null;
}
