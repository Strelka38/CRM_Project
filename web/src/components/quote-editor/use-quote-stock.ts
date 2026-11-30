"use client";

import { useEffect, useMemo, useState } from "react";
import type { ZoneTab } from "@/components/QuoteZoneTabs";
import type { StockInfo } from "@/components/StockMarks";
import { peakItemQtyByWorkingDay } from "@/lib/quote-assignment-days";
import { appendOccupancyParams } from "@/lib/quote-schedule";
import { catalogIdsKey, kitQtyById } from "./block-ops";
import type { EditableBlock, QuoteMeta } from "./types";

type StockMap = Record<string, StockInfo | null>;

const NO_STOCK: StockMap = {};

/** Потребность сметы по позициям и остатки склада на её даты (без этой сметы). */
export function useQuoteStock(
  quoteId: string,
  meta: QuoteMeta | null,
  zones: ZoneTab[],
  blocks: EditableBlock[],
) {
  const neededByItem = useMemo(() => {
    const activeZones = zones.filter((zone) => zone.active !== false);
    const activeIds = new Set(activeZones.map((zone) => zone.id));
    return peakItemQtyByWorkingDay(
      blocks.filter(
        (block) =>
          block.type === "ITEM" &&
          Boolean(block.catalogItemId) &&
          (!block.zoneId || activeIds.has(block.zoneId)),
      ),
      meta?.durationDays ?? 1,
      activeZones,
    );
  }, [blocks, meta?.durationDays, zones]);

  const neededByKit = useMemo(() => kitQtyById(blocks), [blocks]);
  const idsKey = useMemo(() => catalogIdsKey(blocks), [blocks]);

  const [stockMap, setStockMap] = useState<StockMap>(NO_STOCK);
  const idle = !meta || !idsKey;
  if (idle && stockMap !== NO_STOCK) setStockMap(NO_STOCK);

  useEffect(() => {
    if (!meta || !idsKey) return;
    const t = setTimeout(() => {
      const params = new URLSearchParams();
      params.set("ids", idsKey);
      appendOccupancyParams(params, meta);
      params.set("excludeQuoteId", quoteId);
      void fetch(`/api/stock?${params}`)
        .then((r) => r.json())
        .then((data: StockMap) => {
          if (data && typeof data === "object") setStockMap(data);
        })
        .catch(() => {});
    }, 300);
    return () => clearTimeout(t);
  }, [meta, idsKey, quoteId]);

  return { stockMap, neededByItem, neededByKit };
}
