import type { QuoteImportSource } from "@/lib/quote-excel-import";
import {
  kitPartsFromComponents,
  kitPriceFromComponents,
  type CatalogPrice,
  type KitComponentsResponse,
} from "./block-ops";
import type { KitPart } from "./types";

export async function fetchCatalogPrices(itemIds: string[], kitIds: string[]) {
  const [itemsRes, kits] = await Promise.all([
    itemIds.length
      ? fetch(
          `/api/catalog/items?ids=${encodeURIComponent(itemIds.join(","))}`,
        ).then((res) => res.json())
      : Promise.resolve([]),
    Promise.all(
      kitIds.map(async (id) => {
        const res = await fetch(`/api/kits/${id}`);
        if (!res.ok) return null;
        const kit = (await res.json()) as KitComponentsResponse;
        return { id, price: kitPriceFromComponents(kit) };
      }),
    ),
  ]);
  const itemPrices = new Map<string, CatalogPrice>();
  if (Array.isArray(itemsRes)) {
    for (const item of itemsRes as Array<CatalogPrice & { id: string }>) {
      itemPrices.set(item.id, item);
    }
  }
  const kitPrices = new Map(
    kits
      .filter((kit): kit is { id: string; price: number } => kit?.price != null)
      .map((kit) => [kit.id, kit.price]),
  );
  return { itemPrices, kitPrices };
}

export async function fetchKitParts(id: string): Promise<KitPart[]> {
  const res = await fetch(`/api/kits/${id}`);
  if (!res.ok) return [];
  const kit = (await res.json()) as KitComponentsResponse;
  return kitPartsFromComponents(kit);
}

export type SheetImportChoice = {
  source: QuoteImportSource;
  cashless: boolean;
  mode?: "replace" | "append";
  file?: File;
};

export async function postSheetImport(quoteId: string, choice: SheetImportChoice & { file: File }) {
  const body = new FormData();
  body.set("file", choice.file);
  body.set("source", choice.source);
  body.set("cashless", choice.cashless ? "1" : "0");
  body.set("mode", choice.mode === "replace" ? "replace" : "append");
  const res = await fetch(`/api/quotes/${quoteId}/import-excel`, {
    method: "POST",
    body,
  });
  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    warnings?: string[];
  };
  return { ok: res.ok, data };
}
