import type { CatalogKit, Category, EquipUnit, Item } from "./types";

export type EquipmentItemPayload = {
  equipmentUnits?: EquipUnit[];
  stockQty?: number;
  equipmentCode?: number | null;
};

export async function fetchCategoryTree(): Promise<Category[]> {
  const res = await fetch("/api/catalog/categories?tree=1");
  const data: unknown = await res.json().catch(() => null);
  return Array.isArray(data) ? (data as Category[]) : [];
}

/** Позиции раздела (со скрытыми); null — ответ не массив. */
export async function fetchCategoryItems(categoryId: string): Promise<Item[] | null> {
  const params = new URLSearchParams({
    categoryId,
    includeHidden: "1",
  });
  const res = await fetch(`/api/catalog/items?${params}`);
  const data: unknown = await res.json();
  return Array.isArray(data) ? (data as Item[]) : null;
}

/** Комплекты раздела; null — ответ не массив. */
export async function fetchCategoryKits(categoryId: string): Promise<CatalogKit[] | null> {
  const res = await fetch(
    `/api/kits?${new URLSearchParams({ categoryId })}`,
  );
  const data: unknown = await res.json();
  return Array.isArray(data) ? (data as CatalogKit[]) : null;
}

/** Карточка складской позиции с единицами; `ok: false` — сервер отказал. */
export async function fetchEquipmentItem(
  itemId: string,
): Promise<{ ok: false } | { ok: true; data: EquipmentItemPayload }> {
  const res = await fetch(`/api/equipment/items/${itemId}`);
  if (!res.ok) return { ok: false };
  return { ok: true, data: await res.json() };
}
