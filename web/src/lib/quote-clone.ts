import type { BlockType, DayMode, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { parseEventDate } from "@/lib/dates";
import { nextProposalNumber } from "@/lib/proposal-number";
import { toPrismaDayMode } from "@/lib/quote-calc";
import { DEFAULT_QUOTE_NOTES } from "@/lib/commercial-terms";
import { DEFAULT_CASHLESS_PERCENT } from "@/lib/pricing";
import { defaultQuoteZones, parseItemKind } from "@/lib/quote-defaults";
import {
  defaultDemountDate,
  defaultMountDate,
} from "@/lib/quote-schedule";
import { ensureQuoteSchemaColumns } from "@/lib/ensure-schema";
import {
  lockQuoteRow,
  withContentRevisionBump,
} from "@/lib/quote-content-revision";
import { isCatalogOwnerValue } from "@/lib/catalog-owner";
import { isEventColorId } from "@/lib/event-color";
import {
  fitImportedZones,
  MAX_QUOTE_ZONES,
  type CloneBlock,
  type CloneZone,
  type QuoteStructurePayload,
} from "@/lib/quote-structure";

export type {
  CloneBlock,
  CloneZone,
  QuoteStructurePayload,
} from "@/lib/quote-structure";
export { parseTemplatePayload } from "@/lib/quote-structure";

export type CreateQuoteFromStructureInput = {
  ownerId: string;
  managerName: string;
  date: string;
  durationDays: number;
  mountDate?: string;
  mountDurationDays?: number;
  demountDate?: string;
  demountDurationDays?: number;
  eventName?: string;
  time?: string;
  place?: string;
  client?: string;
  clientId?: string | null;
  contactId?: string | null;
  requestContact?: string;
  venueId?: string | null;
  cashless?: boolean;
  cashlessPercent?: number;
  discountPercent?: number;
  notes?: string[];
  estimateDisclaimer?: string;
  calendarOwners?: string[];
  eventColor?: string;
  structure: QuoteStructurePayload;
};

function newCuidLike() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID().replace(/-/g, "").slice(0, 24);
  }
  return `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

export function extractStructure(quote: {
  zones: Array<{ id: string; name: string; sortOrder: number }>;
  blocks: Array<{
    type: string;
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
    zoneId?: string | null;
    itemKind?: string | null;
  }>;
}): QuoteStructurePayload {
  const zones = [...quote.zones]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((z, i) => ({ name: z.name, sortOrder: i }));
  const zoneIndexById = new Map(
    [...quote.zones]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((z, i) => [z.id, i]),
  );
  const blocks: CloneBlock[] = quote.blocks.map((b) => ({
    type: b.type as CloneBlock["type"],
    sortOrder: b.sortOrder,
    title: b.title ?? null,
    name: b.name ?? null,
    qty: b.qty ?? 0,
    unitPrice: b.unitPrice ?? 0,
    cashlessOverride: b.cashlessOverride ?? null,
    dayMode: b.dayMode ?? "HALF_EXTRA",
    dayCoefOverride: b.dayCoefOverride ?? null,
    catalogItemId: b.catalogItemId ?? null,
    kitId: b.kitId ?? null,
    itemKind: b.itemKind ?? null,
    zoneIndex: zoneIndexById.get(b.zoneId || "") ?? 0,
  }));
  return { zones, blocks };
}

export async function createQuoteFromStructure(
  input: CreateQuoteFromStructureInput,
) {
  await ensureQuoteSchemaColumns();
  const proposalNumber = await nextProposalNumber();
  const date = input.date || "";
  const durationDays = Math.max(1, input.durationDays || 1);
  const zones: CloneZone[] =
    input.structure.zones.length > 0
      ? input.structure.zones
      : defaultQuoteZones();

  const zoneIds = zones.map(() => newCuidLike());
  const mountDate =
    input.mountDate || (date ? defaultMountDate(date) : "");
  const demountDate =
    input.demountDate ||
    (date ? defaultDemountDate(date, durationDays) : "");

  const quote = await prisma.quote.create({
    data: {
      ownerId: input.ownerId,
      proposalNumber,
      eventName: input.eventName || "",
      managerName: input.managerName || "",
      date,
      eventDate: parseEventDate(date),
      mountDate,
      mountDurationDays: Math.max(1, input.mountDurationDays || 1),
      demountDate,
      demountDurationDays: Math.max(1, input.demountDurationDays || 1),
      time: input.time || "",
      place: input.place || "",
      venueId: input.venueId ?? null,
      client: input.client || "",
      clientId: input.clientId ?? null,
      contactId: input.contactId ?? null,
      requestContact: input.requestContact || "",
      cashless: input.cashless ?? true,
      cashlessPercent: input.cashlessPercent ?? DEFAULT_CASHLESS_PERCENT,
      durationDays,
      discountPercent: input.discountPercent ?? 0,
      notes: input.notes?.length ? input.notes : [...DEFAULT_QUOTE_NOTES],
      estimateDisclaimer: (input.estimateDisclaimer || "").slice(0, 4000),
      ...(input.calendarOwners
        ? {
            calendarOwners: input.calendarOwners.filter(isCatalogOwnerValue),
          }
        : {}),
      ...(input.eventColor !== undefined
        ? {
            eventColor: isEventColorId(input.eventColor) ? input.eventColor : "",
          }
        : {}),
      lifecycle: "CALCULATED",
      zones: {
        create: zones.map((z, i) => ({
          id: zoneIds[i],
          name: z.name,
          sortOrder: z.sortOrder ?? i,
          ...(z.pricing ? { pricing: z.pricing as Prisma.InputJsonValue } : {}),
        })),
      },
      blocks: {
        create: input.structure.blocks.map((b, index) => {
          const zi = Math.min(
            Math.max(0, b.zoneIndex),
            zoneIds.length - 1,
          );
          return {
            zoneId: zoneIds[zi],
            type: b.type as BlockType,
            sortOrder: b.sortOrder ?? index,
            title: b.title ?? null,
            name: b.name ?? null,
            qty: b.qty ?? 0,
            unitPrice: b.unitPrice ?? 0,
            cashlessOverride: b.cashlessOverride ?? null,
            dayMode: toPrismaDayMode(b.dayMode ?? "HALF_EXTRA") as DayMode,
            dayCoefOverride: b.dayCoefOverride ?? null,
            catalogItemId: b.catalogItemId ?? null,
            kitId: b.kitId ?? null,
            itemKind: parseItemKind(b.itemKind),
          };
        }),
      },
    },
    include: {
      zones: true,
      owner: { select: { id: true, name: true, email: true } },
    },
  });

  return quote;
}

function blockCreate(zoneIds: string[], block: CloneBlock, index: number) {
  const zi = Math.min(Math.max(0, block.zoneIndex), Math.max(0, zoneIds.length - 1));
  return {
    zoneId: zoneIds[zi],
    type: block.type as BlockType,
    sortOrder: block.sortOrder ?? index,
    title: block.title ?? null,
    name: block.name ?? null,
    qty: block.qty ?? 0,
    unitPrice: block.unitPrice ?? 0,
    cashlessOverride: block.cashlessOverride ?? null,
    dayMode: toPrismaDayMode(block.dayMode ?? "HALF_EXTRA") as DayMode,
    dayCoefOverride: block.dayCoefOverride ?? null,
    catalogItemId: block.catalogItemId ?? null,
    kitId: block.kitId ?? null,
    itemKind: parseItemKind(block.itemKind),
  };
}

/** Кладёт разобранную Голову или Excel в уже существующую смету. Спеку не трогает. */
export async function applyStructureToQuote(input: {
  quoteId: string;
  structure: QuoteStructurePayload;
  mode: "replace" | "append";
}) {
  await ensureQuoteSchemaColumns();
  return prisma.$transaction(async (tx) => {
    const locked = await lockQuoteRow(tx, input.quoteId);
    if (!locked) return null;

    const zoneCount = await tx.quoteZone.count({ where: { quoteId: input.quoteId } });
    const taken = input.mode === "replace" ? 0 : zoneCount;
    const budget = MAX_QUOTE_ZONES - taken;
    if (budget < 1) {
      return {
        folded: [] as string[],
        error: `В смете уже ${MAX_QUOTE_ZONES} вкладок. Выберите «Заменить всё» или уберите вкладку.`,
      };
    }
    const fitted = fitImportedZones(input.structure, budget);

    if (input.mode === "replace") {
      await tx.quoteBlock.deleteMany({ where: { quoteId: input.quoteId } });
      await tx.quoteZone.deleteMany({ where: { quoteId: input.quoteId } });
    }
    const start = input.mode === "replace" ? 0 : taken;
    const created = [];
    for (let i = 0; i < fitted.structure.zones.length; i += 1) {
      const zone = fitted.structure.zones[i];
      created.push(
        await tx.quoteZone.create({
          data: {
            quoteId: input.quoteId,
            name: zone.name,
            sortOrder: start + i,
            ...(zone.pricing ? { pricing: zone.pricing as Prisma.InputJsonValue } : {}),
          },
          select: { id: true },
        }),
      );
    }
    const zoneIds = created.map((zone) => zone.id);
    if (fitted.structure.blocks.length > 0) {
      await tx.quoteBlock.createMany({
        data: fitted.structure.blocks.map((block, index) => ({
          quoteId: input.quoteId,
          ...blockCreate(zoneIds, block, index),
        })),
      });
    }
    await tx.quote.update({
      where: { id: input.quoteId },
      data: withContentRevisionBump({}),
    });
    return { folded: fitted.folded, error: null as string | null };
  });
}
