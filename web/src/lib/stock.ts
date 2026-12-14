import { prisma } from "./db";
import { STATS_LIFECYCLES } from "./lifecycle";
import { blocksInActiveZones } from "./quote-calc";
import { addDays, formatDateKey, parseEventDate, startOfDay } from "./dates";
import { zoneWorkingDays, type ZoneWorkingDays } from "./quote-assignment-days";
import {
  dateRangesOverlap,
  quoteOccupancyRange,
  type QuoteScheduleFields,
} from "./quote-schedule";

type StockBlock = {
  type: string;
  catalogItemId?: string | null;
  kitId?: string | null;
  zoneId?: string | null;
  qty?: number | null;
  name?: string | null;
};

export type KitExpansionRow = {
  id: string;
  components: Array<{
    catalogItemId: string;
    qty: number | null;
    catalogItem: { id: string; name: string };
  }>;
};

export function kitIdsFromBlocks(blocks: StockBlock[]): string[] {
  return [
    ...new Set(
      blocks
        .filter(
          (b) =>
            b.type === "ITEM" &&
            b.kitId &&
            !b.catalogItemId &&
            (Number(b.qty) || 0) > 0,
        )
        .map((b) => b.kitId!),
    ),
  ];
}

/** Expand quote blocks into catalog-item quantities (kits → components). */
export function expandBlocksToItemQtySync(
  blocks: StockBlock[],
  kitMap: Map<string, KitExpansionRow>,
): Map<string, { name: string; qty: number }> {
  const needed = new Map<string, { name: string; qty: number }>();

  for (const b of blocks) {
    if (b.type !== "ITEM") continue;
    const lineQty = Number(b.qty) || 0;
    if (lineQty <= 0) continue;

    if (b.kitId && !b.catalogItemId) {
      const kit = kitMap.get(b.kitId);
      if (!kit) continue;
      for (const c of kit.components) {
        const q = lineQty * (Number(c.qty) || 0);
        if (q <= 0) continue;
        const prev = needed.get(c.catalogItemId);
        needed.set(c.catalogItemId, {
          name: c.catalogItem.name || prev?.name || "",
          qty: (prev?.qty || 0) + q,
        });
      }
      continue;
    }

    if (!b.catalogItemId) continue;
    const prev = needed.get(b.catalogItemId);
    needed.set(b.catalogItemId, {
      name: b.name || prev?.name || "",
      qty: (prev?.qty || 0) + lineQty,
    });
  }

  return needed;
}

async function loadKitMap(blocks: StockBlock[]): Promise<Map<string, KitExpansionRow>> {
  const kitIds = kitIdsFromBlocks(blocks);
  if (kitIds.length === 0) return new Map();
  const kits = await prisma.kit.findMany({
    where: { id: { in: kitIds } },
    include: {
      components: {
        include: {
          catalogItem: { select: { id: true, name: true } },
        },
      },
    },
  });
  return new Map(kits.map((k) => [k.id, k]));
}

export async function expandBlocksToItemQty(
  blocks: StockBlock[],
): Promise<Map<string, { name: string; qty: number }>> {
  return expandBlocksToItemQtySync(blocks, await loadKitMap(blocks));
}

type DailyItemDemand = {
  name: string;
  byDay: Map<number, number>;
};

function expandBlocksToDailyItemQtySync(
  blocks: StockBlock[],
  zones: ZoneWorkingDays[] | null | undefined,
  eventDays: number,
  kitMap: Map<string, KitExpansionRow>,
): Map<string, DailyItemDemand> {
  const byZone = new Map<string, StockBlock[]>();
  for (const block of blocks) {
    const key = block.zoneId || "";
    const list = byZone.get(key) || [];
    list.push(block);
    byZone.set(key, list);
  }

  const result = new Map<string, DailyItemDemand>();
  for (const [zoneId, zoneBlocks] of byZone) {
    const expanded = expandBlocksToItemQtySync(zoneBlocks, kitMap);
    const days = zoneWorkingDays(zoneId || null, eventDays, zones);
    for (const [itemId, demand] of expanded) {
      let item = result.get(itemId);
      if (!item) {
        item = { name: demand.name, byDay: new Map<number, number>() };
        result.set(itemId, item);
      } else if (!item.name && demand.name) {
        item.name = demand.name;
      }
      for (const day of days) {
        item.byDay.set(day, (item.byDay.get(day) || 0) + demand.qty);
      }
    }
  }
  return result;
}

/** Equipment demand for each event day, grouped by zone working dates. */
export async function expandBlocksToDailyItemQty(
  blocks: StockBlock[],
  zones: ZoneWorkingDays[] | null | undefined,
  eventDays: number,
): Promise<Map<string, DailyItemDemand>> {
  return expandBlocksToDailyItemQtySync(
    blocks,
    zones,
    eventDays,
    await loadKitMap(blocks),
  );
}

export type ReservationRow = {
  source: "quote" | "rental";
  quoteId: string;
  proposalNumber: string;
  eventName: string;
  client: string;
  date: string;
  lifecycle: string;
  qty: number;
  dailyQty: Record<string, number>;
};

export type StockExclude = {
  excludeQuoteId?: string;
  excludeRentalEntryId?: string;
  /** Дефицит «текущий проект»: чужие сметы за период не занимают склад. */
  ignoreOtherQuotes?: boolean;
};

/** Window used for availability: event + optional mount/demount. */
export type StockSchedule = QuoteScheduleFields;

export function occupancyOf(schedule: StockSchedule) {
  return quoteOccupancyRange(schedule);
}

function toExclude(opts?: string | StockExclude): StockExclude {
  return typeof opts === "string" ? { excludeQuoteId: opts } : opts || {};
}

function dateKeyFromDbDate(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

type QuoteReservationSource = {
  id: string;
  proposalNumber: string;
  eventName: string;
  client: string;
  date: string;
  lifecycle: string;
  durationDays: number;
  eventDate: Date | null;
  mountDate: string;
  mountDurationDays: number;
  demountDate: string;
  demountDurationDays: number;
  zones: Array<{ id: string; active: boolean; workingDayIndexes: number[] }>;
  blocks: StockBlock[];
};

function uniqueIds(catalogItemIds: string[]): string[] {
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const raw of catalogItemIds) {
    const id = raw.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  return ids;
}

function sortReservationRows(rows: ReservationRow[]) {
  rows.sort((a, b) => a.date.localeCompare(b.date, "ru"));
}

/** Event-day origin when occupancy overlaps the request window, otherwise null. */
function overlappingEventStart(
  q: QuoteReservationSource,
  window: { start: Date; end: Date },
): Date | null {
  const other = occupancyOf({
    date: q.date,
    eventDate: q.eventDate,
    durationDays: q.durationDays,
    mountDate: q.mountDate,
    mountDurationDays: q.mountDurationDays,
    demountDate: q.demountDate,
    demountDurationDays: q.demountDurationDays,
  });
  if (!other || !dateRangesOverlap(window, other)) return null;
  return parseEventDate(q.date);
}

/**
 * One reservation row per requested item on this quote.
 * Qty is the peak of that quote's own days inside the window, not the sum.
 */
function rowsFromQuote(
  q: QuoteReservationSource,
  window: { start: Date; end: Date },
  kitMap: Map<string, KitExpansionRow>,
  itemIds: ReadonlySet<string>,
): Array<{ itemId: string; row: ReservationRow }> {
  const eventStart = overlappingEventStart(q, window);
  if (!eventStart) return [];
  const activeBlocks = blocksInActiveZones(q.zones, q.blocks);
  const expanded = expandBlocksToDailyItemQtySync(
    activeBlocks,
    q.zones.filter((zone) => zone.active !== false),
    q.durationDays,
    kitMap,
  );
  const out: Array<{ itemId: string; row: ReservationRow }> = [];
  for (const [itemId, itemDemand] of expanded) {
    if (!itemIds.has(itemId)) continue;
    const dailyQty: Record<string, number> = {};
    for (const [dayIndex, qty] of itemDemand.byDay) {
      const day = addDays(eventStart, dayIndex - 1);
      if (!dateRangesOverlap(window, { start: day, end: day })) continue;
      dailyQty[formatDateKey(day)] = qty;
    }
    const qty = Math.max(0, ...Object.values(dailyQty));
    if (qty <= 0) continue;
    out.push({
      itemId,
      row: {
        source: "quote",
        quoteId: q.id,
        proposalNumber: q.proposalNumber,
        eventName: q.eventName,
        client: q.client,
        date: q.date,
        lifecycle: q.lifecycle,
        qty,
        dailyQty,
      },
    });
  }
  return out;
}

function rentalReservation(
  r: {
    id: string;
    title: string;
    date: Date;
    client: { companyName: string } | null;
  },
  qty: number,
  window: { start: Date; end: Date },
): ReservationRow | null {
  const rentalDay = new Date(
    r.date.getUTCFullYear(),
    r.date.getUTCMonth(),
    r.date.getUTCDate(),
    12,
  );
  if (!dateRangesOverlap(window, { start: rentalDay, end: rentalDay })) {
    return null;
  }
  if (qty <= 0) return null;
  const dateKey = dateKeyFromDbDate(r.date);
  return {
    source: "rental",
    quoteId: r.id,
    proposalNumber: "Аренда",
    eventName: r.title || "Аренда оборудования",
    client: r.client?.companyName || "",
    date: dateKey,
    lifecycle: "RENTAL",
    qty,
    dailyQty: { [dateKey]: qty },
  };
}

/** Quotes + calendar rentals that reserve this catalog item on overlapping occupancy. */
export async function getReservationDetails(
  catalogItemId: string,
  schedule: StockSchedule,
  excludeQuoteIdOrOpts?: string | StockExclude,
): Promise<ReservationRow[]> {
  const window = occupancyOf(schedule);
  if (!window) return [];

  const opts = toExclude(excludeQuoteIdOrOpts);

  const quotes = opts.ignoreOtherQuotes
    ? []
    : await prisma.quote.findMany({
    where: {
      lifecycle: { in: [...STATS_LIFECYCLES] },
      eventDate: { not: null },
      ...(opts.excludeQuoteId ? { id: { not: opts.excludeQuoteId } } : {}),
      OR: [
        {
          blocks: {
            some: { catalogItemId, type: "ITEM", qty: { gt: 0 } },
          },
        },
        {
          blocks: {
            some: {
              type: "ITEM",
              kitId: { not: null },
              catalogItemId: null,
              qty: { gt: 0 },
            },
          },
        },
      ],
    },
    include: {
      zones: {
        select: { id: true, active: true, workingDayIndexes: true },
      },
      blocks: {
        where: {
          type: "ITEM",
          qty: { gt: 0 },
          OR: [{ catalogItemId }, { kitId: { not: null }, catalogItemId: null }],
        },
      },
    },
  });

  const rows: ReservationRow[] = [];
  const only = new Set([catalogItemId]);
  for (const q of quotes) {
    if (!overlappingEventStart(q, window)) continue;
    const activeBlocks = blocksInActiveZones(q.zones, q.blocks);
    const kitMap = await loadKitMap(activeBlocks);
    for (const { row } of rowsFromQuote(q, window, kitMap, only)) {
      rows.push(row);
    }
  }

  const rentals = await prisma.calendarEntry.findMany({
    where: {
      kind: "RENTAL",
      ...(opts.excludeRentalEntryId
        ? { id: { not: opts.excludeRentalEntryId } }
        : {}),
      lines: { some: { catalogItemId, qty: { gt: 0 } } },
    },
    include: {
      lines: {
        where: { catalogItemId, qty: { gt: 0 } },
      },
      client: { select: { companyName: true } },
    },
  });

  for (const r of rentals) {
    const qty = r.lines.reduce((sum, l) => sum + (Number(l.qty) || 0), 0);
    const row = rentalReservation(r, qty, window);
    if (row) rows.push(row);
  }

  sortReservationRows(rows);
  return rows;
}

/**
 * Reservations for many equipment ids.
 * Quotes and rentals are loaded once; each quote is expanded once.
 */
async function reservationDetailsMany(
  catalogItemIds: string[],
  schedule: StockSchedule,
  excludeQuoteIdOrOpts?: string | StockExclude,
): Promise<Map<string, ReservationRow[]>> {
  const ids = uniqueIds(catalogItemIds);
  const buckets = new Map<string, ReservationRow[]>(
    ids.map((id) => [id, []]),
  );
  if (ids.length === 0) return buckets;

  const window = occupancyOf(schedule);
  if (!window) return buckets;

  const opts = toExclude(excludeQuoteIdOrOpts);
  const idSet = new Set(ids);

  const quotes: QuoteReservationSource[] = [];
  if (!opts.ignoreOtherQuotes) {
    const kitLinks = await prisma.kitComponent.findMany({
      where: { catalogItemId: { in: ids }, qty: { gt: 0 } },
      select: { kitId: true },
    });
    const kitIds = [...new Set(kitLinks.map((link) => link.kitId))];
    const kitQuoteClause =
      kitIds.length > 0
        ? [
            {
              blocks: {
                some: {
                  type: "ITEM" as const,
                  kitId: { in: kitIds },
                  catalogItemId: null,
                  qty: { gt: 0 },
                },
              },
            },
          ]
        : [];
    const found = await prisma.quote.findMany({
      where: {
        lifecycle: { in: [...STATS_LIFECYCLES] },
        eventDate: { not: null },
        ...(opts.excludeQuoteId ? { id: { not: opts.excludeQuoteId } } : {}),
        OR: [
          {
            blocks: {
              some: {
                catalogItemId: { in: ids },
                type: "ITEM",
                qty: { gt: 0 },
              },
            },
          },
          ...kitQuoteClause,
        ],
      },
      include: {
        zones: {
          select: { id: true, active: true, workingDayIndexes: true },
        },
        blocks: {
          where: {
            type: "ITEM",
            qty: { gt: 0 },
            OR: [
              { catalogItemId: { in: ids } },
              ...(kitIds.length > 0
                ? [{ kitId: { in: kitIds }, catalogItemId: null }]
                : []),
            ],
          },
        },
      },
    });
    quotes.push(...found);
  }

  const activeBlocks: StockBlock[] = [];
  const overlapping: QuoteReservationSource[] = [];
  for (const q of quotes) {
    if (!overlappingEventStart(q, window)) continue;
    overlapping.push(q);
    activeBlocks.push(...blocksInActiveZones(q.zones, q.blocks));
  }
  const kitMap = await loadKitMap(activeBlocks);
  for (const q of overlapping) {
    for (const { itemId, row } of rowsFromQuote(q, window, kitMap, idSet)) {
      buckets.get(itemId)?.push(row);
    }
  }

  const rentals = await prisma.calendarEntry.findMany({
    where: {
      kind: "RENTAL",
      ...(opts.excludeRentalEntryId
        ? { id: { not: opts.excludeRentalEntryId } }
        : {}),
      lines: { some: { catalogItemId: { in: ids }, qty: { gt: 0 } } },
    },
    include: {
      lines: {
        where: { catalogItemId: { in: ids }, qty: { gt: 0 } },
      },
      client: { select: { companyName: true } },
    },
  });

  for (const rental of rentals) {
    const qtyByItem = new Map<string, number>();
    for (const line of rental.lines) {
      if (!idSet.has(line.catalogItemId)) continue;
      qtyByItem.set(
        line.catalogItemId,
        (qtyByItem.get(line.catalogItemId) || 0) + (Number(line.qty) || 0),
      );
    }
    for (const [itemId, qty] of qtyByItem) {
      const row = rentalReservation(rental, qty, window);
      if (row) buckets.get(itemId)?.push(row);
    }
  }

  for (const rows of buckets.values()) sortReservationRows(rows);
  return buckets;
}

/** Reserved qty of catalog item on overlapping confirmed/completed events */
export async function getReservedQty(
  catalogItemId: string,
  schedule: StockSchedule,
  excludeQuoteIdOrOpts?: string | StockExclude,
): Promise<number> {
  const rows = await getReservationDetails(
    catalogItemId,
    schedule,
    excludeQuoteIdOrOpts,
  );
  return peakReservedQty(rows);
}

export function peakReservedQty(
  rows: Array<Pick<ReservationRow, "dailyQty">>,
): number {
  const byDay = new Map<string, number>();
  for (const row of rows) {
    for (const [day, qty] of Object.entries(row.dailyQty)) {
      byDay.set(day, (byDay.get(day) || 0) + qty);
    }
  }
  return Math.max(0, ...byDay.values());
}

export async function getAvailability(
  catalogItemId: string,
  schedule: StockSchedule,
  excludeQuoteIdOrOpts?: string | StockExclude,
) {
  const item = await prisma.catalogItem.findUnique({
    where: { id: catalogItemId },
    select: {
      id: true,
      name: true,
      stockQty: true,
      itemKind: true,
      basePrice: true,
    },
  });
  if (!item) return null;

  // Services/personnel: soft check only
  if (item.itemKind === "SERVICE" || item.itemKind === "PERSONNEL") {
    return {
      ...item,
      reserved: 0,
      available: item.stockQty > 0 ? item.stockQty : 9999,
      unlimited: item.stockQty <= 0,
      reservations: [] as ReservationRow[],
    };
  }

  const reservations = await getReservationDetails(
    catalogItemId,
    schedule,
    excludeQuoteIdOrOpts,
  );
  const reserved = peakReservedQty(reservations);
  return {
    ...item,
    reserved,
    available: Math.max(0, item.stockQty - reserved),
    unlimited: false,
    reservations,
  };
}

export type ItemAvailability = NonNullable<
  Awaited<ReturnType<typeof getAvailability>>
>;

/**
 * Same shape as getAvailability, one round of queries for the whole id list.
 * Unknown ids are null. Services and personnel stay a soft check.
 */
export async function getAvailabilityMany(
  catalogItemIds: string[],
  schedule: StockSchedule,
  excludeQuoteIdOrOpts?: string | StockExclude,
): Promise<Map<string, ItemAvailability | null>> {
  const ids = uniqueIds(catalogItemIds);
  const out = new Map<string, ItemAvailability | null>();
  if (ids.length === 0) return out;

  const items = await prisma.catalogItem.findMany({
    where: { id: { in: ids } },
    select: {
      id: true,
      name: true,
      stockQty: true,
      itemKind: true,
      basePrice: true,
    },
  });
  const byId = new Map(items.map((item) => [item.id, item]));
  const hardIds: string[] = [];

  for (const id of ids) {
    const item = byId.get(id);
    if (!item) {
      out.set(id, null);
      continue;
    }
    if (item.itemKind === "SERVICE" || item.itemKind === "PERSONNEL") {
      out.set(id, {
        ...item,
        reserved: 0,
        available: item.stockQty > 0 ? item.stockQty : 9999,
        unlimited: item.stockQty <= 0,
        reservations: [] as ReservationRow[],
      });
      continue;
    }
    hardIds.push(id);
  }

  const reservationsByItem = await reservationDetailsMany(
    hardIds,
    schedule,
    excludeQuoteIdOrOpts,
  );
  for (const id of hardIds) {
    const item = byId.get(id);
    if (!item) continue;
    const reservations = reservationsByItem.get(id) ?? [];
    const reserved = peakReservedQty(reservations);
    out.set(id, {
      ...item,
      reserved,
      available: Math.max(0, item.stockQty - reserved),
      unlimited: false,
      reservations,
    });
  }
  return out;
}

export type StockIssue = {
  catalogItemId: string;
  name: string;
  needed: number;
  available: number;
  stockQty: number;
  shortfall: number;
};

export async function validateQuoteStock(
  quoteId: string,
  blocks: StockBlock[],
  schedule: StockSchedule,
  zones?: ZoneWorkingDays[] | null,
  stockOpts?: StockExclude,
): Promise<StockIssue[]> {
  const needed = await expandBlocksToDailyItemQty(
    blocks,
    zones,
    schedule.durationDays,
  );
  const eventStart = schedule.eventDate
    ? startOfDay(schedule.eventDate)
    : parseEventDate(schedule.date);

  const issues: StockIssue[] = [];
  const avById = await getAvailabilityMany([...needed.keys()], schedule, {
    excludeQuoteId: quoteId,
    ignoreOtherQuotes: stockOpts?.ignoreOtherQuotes,
  });
  for (const [itemId, { name, byDay }] of needed) {
    const av = avById.get(itemId);
    if (!av || av.unlimited) continue;
    const reservations = av.reservations;
    let worst:
      | { needed: number; available: number; shortfall: number }
      | undefined;
    for (const [dayIndex, qty] of byDay) {
      const dayKey = eventStart
        ? formatDateKey(addDays(eventStart, dayIndex - 1))
        : "";
      const reserved = dayKey
        ? reservations.reduce(
            (sum, row) => sum + (row.dailyQty[dayKey] || 0),
            0,
          )
        : av.reserved;
      const available = Math.max(0, av.stockQty - reserved);
      const shortfall = Math.max(0, qty - available);
      if (!worst || shortfall > worst.shortfall) {
        worst = { needed: qty, available, shortfall };
      }
    }
    if (worst && worst.shortfall > 0) {
      issues.push({
        catalogItemId: itemId,
        name: name || av.name,
        needed: worst.needed,
        available: worst.available,
        stockQty: av.stockQty,
        shortfall: worst.shortfall,
      });
    }
  }
  return issues;
}
