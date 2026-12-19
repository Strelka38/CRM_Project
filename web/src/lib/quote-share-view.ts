import type { Prisma } from "@prisma/client";
import { resolveEstimateDisclaimer } from "@/lib/commercial-terms";
import { prisma } from "@/lib/db";
import { ensureQuoteSchemaColumns } from "@/lib/ensure-schema";
import {
  STANDARD_TEMPLATE_ID,
  baseTemplateNote,
} from "@/lib/export/export-templates";
import {
  readLegacySharedExportStore,
  readPersonalExportStoreIfPresent,
} from "@/lib/export/export-templates-personal";
import {
  blocksForExport,
  zonesForExport,
  type ExportFilters,
  type ExportMeta,
} from "@/lib/export/quote-zones";
import type { QuoteBlockInput, ZoneInput } from "@/lib/quote-calc";
import { blockItemKind } from "@/lib/quote-defaults";
import {
  isShareToken,
  parseShareFilters,
  shareClearedByLifecycle,
  sharePublisherId,
} from "@/lib/quote-share";

const shareInclude = {
  zones: { orderBy: { sortOrder: "asc" as const } },
  blocks: {
    orderBy: { sortOrder: "asc" as const },
    include: { catalogItem: { select: { itemKind: true } } },
  },
  owner: { select: { name: true, phone: true } },
  clientRef: { select: { phone: true, contactName: true } },
  contactPerson: { select: { name: true, phone: true } },
  venueRef: { select: { address: true } },
} satisfies Prisma.QuoteInclude;

export type PublicQuoteDocument = {
  meta: ExportMeta;
  zones: ZoneInput[];
  blocks: QuoteBlockInput[];
  filters: ExportFilters;
};

async function templateNoteForShare(filtersRaw: unknown): Promise<string> {
  const publisherId = sharePublisherId(filtersRaw);
  const personal = publisherId
    ? await readPersonalExportStoreIfPresent(publisherId)
    : null;
  const store = personal ?? (await readLegacySharedExportStore());
  const defaultId = store.defaultTemplateId;
  const fromDefault =
    defaultId && defaultId !== STANDARD_TEMPLATE_ID
      ? store.templates.find((item) => item.id === defaultId)?.note || ""
      : "";
  return fromDefault || baseTemplateNote(store.templates);
}

/** Данные ссылки для того же PDF, что кнопка «Скачать». */
export async function loadPublicQuoteDocument(
  token: string,
): Promise<PublicQuoteDocument | null> {
  if (!isShareToken(token)) return null;
  await ensureQuoteSchemaColumns();

  const share = await prisma.quoteShare.findUnique({
    where: { token },
    include: { quote: { include: shareInclude } },
  });
  if (!share) return null;

  if (shareClearedByLifecycle(share.quote.lifecycle)) {
    await prisma.quoteShare.deleteMany({ where: { quoteId: share.quoteId } });
    return null;
  }

  const quote = share.quote;
  const zones: ZoneInput[] = quote.zones.map((zone) => ({
    id: zone.id,
    name: zone.name,
    sortOrder: zone.sortOrder,
    active: zone.active,
    workingDayIndexes: zone.workingDayIndexes,
    pricing: zone.pricing,
  }));
  const blocks: QuoteBlockInput[] = quote.blocks.map((block) => ({
    type: block.type,
    sortOrder: block.sortOrder,
    title: block.title,
    name: block.name,
    qty: block.qty,
    unitPrice: block.unitPrice,
    cashlessOverride: block.cashlessOverride,
    dayMode: block.dayMode,
    dayCoefOverride: block.dayCoefOverride,
    zoneId: block.zoneId,
    itemKind: blockItemKind(block),
  }));
  const notes = quote.notes.map((note) => note.trim()).filter(Boolean);
  const templateNote = await templateNoteForShare(share.filters);
  const meta: ExportMeta = {
    proposalNumber: quote.proposalNumber,
    eventName: quote.eventName,
    date: quote.date,
    mountDate: quote.mountDate,
    time: quote.time,
    place: quote.place,
    client: quote.client,
    requestContact: quote.requestContact,
    managerName: quote.owner.name.trim() || quote.managerName,
    managerPhone: quote.owner.phone,
    cashless: quote.cashless,
    cashlessPercent: quote.cashlessPercent,
    durationDays: quote.durationDays,
    discountPercent: quote.discountPercent,
    notes: quote.notes,
    contactId: quote.contactId,
    contactName:
      quote.contactPerson?.name?.trim() ||
      quote.clientRef?.contactName?.trim() ||
      "",
    clientPhone: quote.contactPerson
      ? quote.contactPerson.phone.trim()
      : quote.clientRef?.phone?.trim() || "",
    address: quote.venueRef?.address?.trim() || "",
    comment: quote.paymentComment.trim() || notes.join("\n"),
    estimateDisclaimer: resolveEstimateDisclaimer(quote.estimateDisclaimer, templateNote),
  };
  const parsed = parseShareFilters(
    share.filters,
    zones.map((zone) => zone.id),
  );
  const exportZones = zonesForExport(zones, parsed.zoneIds);
  const zoneIds = exportZones.map((zone) => zone.id);
  const filters: ExportFilters = { ...parsed, zoneIds };
  return {
    meta,
    zones: exportZones,
    blocks: blocksForExport(blocks, filters),
    filters,
  };
}
