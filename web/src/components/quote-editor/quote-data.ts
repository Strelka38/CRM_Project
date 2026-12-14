import type { ZoneTab } from "@/components/QuoteZoneTabs";
import { isCatalogOwnerValue, normalizeOwners } from "@/lib/catalog-owner";
import { isEventColorId } from "@/lib/event-color";
import { collapseKitBlocks } from "@/lib/kit-blocks";
import { DEFAULT_CASHLESS_PERCENT } from "@/lib/pricing";
import {
  toPrismaDayMode,
  type calcByZones,
  type QuoteBlockInput,
} from "@/lib/quote-calc";
import { blockItemKind, parseItemKind } from "@/lib/quote-defaults";
import { parseTemplatePayload } from "@/lib/quote-structure";
import { BRIGADIER_QUOTE_PATCH_KEYS, isQuoteOwnerRole } from "@/lib/roles";
import { defaultZonePricing, parseZonePricing } from "@/lib/zone-pricing";
import { newId } from "./block-ops";
import type {
  ClientContact,
  EditableBlock,
  Lifecycle,
  ManagerOption,
  QuoteMeta,
} from "./types";

export function asZone(z: ZoneTab): ZoneTab {
  return {
    id: z.id,
    name: z.name,
    sortOrder: z.sortOrder,
    active: z.active !== false,
    workingDayIndexes: Array.isArray(z.workingDayIndexes) ? z.workingDayIndexes : [],
    pricing: parseZonePricing(z.pricing),
  };
}

type ApiBlock = QuoteBlockInput & {
  id: string;
  zoneId?: string | null;
  catalogItem?: { itemKind?: string } | null;
};

export type QuoteApiData = {
  id: string;
  proposalNumber: string;
  eventName: string;
  date: string;
  mountDate?: string | null;
  mountDurationDays?: number | null;
  demountDate?: string | null;
  demountDurationDays?: number | null;
  time: string;
  place: string;
  venueId?: string | null;
  client: string;
  clientId?: string | null;
  contactId?: unknown;
  requestContact?: unknown;
  managerName: string;
  ownerId?: string | null;
  owner?: { id?: string } | null;
  calendarOwners?: unknown;
  eventColor?: unknown;
  cashless: boolean;
  cashlessPercent?: number | string | null;
  durationDays: number;
  notes: string[];
  estimateDisclaimer?: unknown;
  lifecycle: Lifecycle;
  invoiceRequired: boolean;
  invoiceSent: boolean;
  paid: boolean;
  paymentComment?: string | null;
  discountPercent?: unknown;
  brief?: unknown;
  clientBrief?: unknown;
  clientBriefHidden?: unknown;
  createdAt?: string | null;
  contentRevision?: unknown;
  zones?: ZoneTab[] | null;
  blocks: ApiBlock[];
};

export function quoteMetaFromApi(data: QuoteApiData): QuoteMeta {
  return {
    id: data.id,
    proposalNumber: data.proposalNumber,
    eventName: data.eventName,
    date: data.date,
    mountDate: data.mountDate || "",
    mountDurationDays: Math.max(1, data.mountDurationDays || 1),
    demountDate: data.demountDate || "",
    demountDurationDays: Math.max(1, data.demountDurationDays || 1),
    time: data.time,
    place: data.place,
    venueId: data.venueId ?? null,
    client: data.client,
    clientId: data.clientId ?? null,
    contactId: typeof data.contactId === "string" ? data.contactId : null,
    requestContact:
      typeof data.requestContact === "string" ? data.requestContact : "",
    managerName: data.managerName,
    ownerId: data.ownerId || data.owner?.id || "",
    calendarOwners: normalizeOwners(
      Array.isArray(data.calendarOwners)
        ? data.calendarOwners.filter(isCatalogOwnerValue)
        : [],
    ),
    eventColor:
      typeof data.eventColor === "string" && isEventColorId(data.eventColor)
        ? data.eventColor
        : "",
    cashless: data.cashless,
    cashlessPercent:
      data.cashlessPercent == null
        ? DEFAULT_CASHLESS_PERCENT
        : Number(data.cashlessPercent),
    durationDays: data.durationDays,
    notes: data.notes,
    estimateDisclaimer:
      typeof data.estimateDisclaimer === "string" ? data.estimateDisclaimer : "",
    lifecycle: data.lifecycle,
    invoiceRequired: data.invoiceRequired,
    invoiceSent: data.invoiceSent,
    paid: data.paid,
    paymentComment: data.paymentComment || "",
    discountPercent: Number(data.discountPercent) || 0,
    brief: typeof data.brief === "string" ? data.brief : "",
    clientBrief: typeof data.clientBrief === "string" ? data.clientBrief : "",
    clientBriefHidden: data.clientBriefHidden === true,
    createdAt: data.createdAt || "",
  };
}

export function quoteSheetsFromApi(data: QuoteApiData): {
  zones: ZoneTab[];
  blocks: EditableBlock[];
} {
  const zones: ZoneTab[] = (data.zones || []).map((z: ZoneTab) => asZone(z));
  const fallbackZone = zones[0]?.id || "";
  const mapped: EditableBlock[] = data.blocks.map(
    (b): EditableBlock => ({
      key: b.id,
      id: b.id,
      type: b.type,
      sortOrder: b.sortOrder,
      title: b.title,
      name: b.name,
      qty: b.qty,
      unitPrice: b.unitPrice,
      cashlessOverride: b.cashlessOverride,
      dayMode: b.dayMode,
      dayCoefOverride: b.dayCoefOverride,
      catalogItemId: b.catalogItemId,
      kitId: b.kitId,
      zoneId: b.zoneId || fallbackZone,
      itemKind: blockItemKind(b),
    }),
  );
  return { zones, blocks: collapseKitBlocks(mapped) };
}

/** Тело PATCH. baseContentRevision — ревизия, с которой клиент начал правку. */
export function quotePatchPayload(
  meta: QuoteMeta,
  zones: ZoneTab[],
  blocks: EditableBlock[],
  canEditQuote: boolean,
  baseContentRevision: number,
) {
  if (!canEditQuote) {
    return {
      ...Object.fromEntries(
        BRIGADIER_QUOTE_PATCH_KEYS.map((key) => [key, meta[key]]),
      ),
      baseContentRevision,
    };
  }
  return {
    proposalNumber: meta.proposalNumber,
    eventName: meta.eventName,
    date: meta.date,
    mountDate: meta.mountDate,
    mountDurationDays: meta.mountDurationDays,
    demountDate: meta.demountDate,
    demountDurationDays: meta.demountDurationDays,
    time: meta.time,
    place: meta.place,
    venueId: meta.venueId,
    client: meta.client,
    clientId: meta.clientId,
    contactId: meta.contactId,
    requestContact: meta.requestContact,
    managerName: meta.managerName,
    ownerId: meta.ownerId || undefined,
    calendarOwners: meta.calendarOwners,
    eventColor: isEventColorId(meta.eventColor) ? meta.eventColor : "",
    cashless: meta.cashless,
    cashlessPercent: meta.cashlessPercent,
    durationDays: meta.durationDays,
    notes: meta.notes,
    estimateDisclaimer: meta.estimateDisclaimer,
    lifecycle: meta.lifecycle,
    invoiceSent: meta.invoiceSent,
    paid: meta.paid,
    paymentComment: meta.paymentComment,
    discountPercent: meta.discountPercent,
    brief: meta.brief,
    clientBrief: meta.clientBrief,
    clientBriefHidden: meta.clientBriefHidden,
    baseContentRevision,
    zones: zones.map((z, i) => ({
      id: z.id,
      name: z.name,
      sortOrder: i,
      active: z.active !== false,
      workingDayIndexes: Array.isArray(z.workingDayIndexes)
        ? z.workingDayIndexes
        : [],
      pricing: parseZonePricing(z.pricing),
    })),
    blocks: blocks.map((b, i) => ({
      id: b.id,
      type: b.type,
      sortOrder: i,
      title: b.title ?? null,
      name: b.name ?? null,
      qty: b.qty ?? 0,
      unitPrice: b.unitPrice ?? 0,
      cashlessOverride: b.cashlessOverride ?? null,
      dayMode: toPrismaDayMode(String(b.dayMode || "HALF_EXTRA")),
      dayCoefOverride: b.dayCoefOverride ?? null,
      catalogItemId: b.catalogItemId ?? null,
      kitId: b.kitId ?? null,
      zoneId: b.zoneId,
      itemKind: parseItemKind(b.itemKind),
    })),
  };
}

/** Подпись сохраняемого документа без номера ревизии. */
export function quoteDocumentSignature(
  meta: QuoteMeta,
  zones: ZoneTab[],
  blocks: EditableBlock[],
  canEditQuote: boolean,
): string {
  const { baseContentRevision: _baseContentRevision, ...document } =
    quotePatchPayload(meta, zones, blocks, canEditQuote, 0);
  void _baseContentRevision;
  return JSON.stringify(document);
}

export type QuoteTemplateChoice = {
  cashless: boolean;
  cashlessPercent: number;
  discountPercent: number;
  notes: string[];
  payload: unknown;
};

/** Новая структура сметы из шаблона: свежие id листов и строк. */
export function quoteFromTemplate(
  template: QuoteTemplateChoice,
  meta: QuoteMeta,
  makeId: () => string = newId,
): { meta: QuoteMeta; zones: ZoneTab[]; blocks: EditableBlock[] } {
  const structure = parseTemplatePayload(template.payload);
  const zones: ZoneTab[] = structure.zones.map((z, i) => ({
    id: makeId(),
    name: z.name,
    sortOrder: z.sortOrder ?? i,
    active: true,
    workingDayIndexes: [],
    pricing: defaultZonePricing(),
  }));
  if (zones.length === 0) {
    throw new Error("В шаблоне нет зон");
  }
  const lastZone = zones.length - 1;
  const blocks: EditableBlock[] = structure.blocks.map((b, i) => {
    const id = makeId();
    const zi = Math.min(Math.max(0, b.zoneIndex), lastZone);
    return {
      key: id,
      id,
      type: b.type as EditableBlock["type"],
      sortOrder: b.sortOrder ?? i,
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
      zoneId: zones[zi].id,
    };
  });
  return {
    meta: {
      ...meta,
      cashless: template.cashless,
      cashlessPercent: Number(template.cashlessPercent) || 0,
      discountPercent: Number(template.discountPercent) || 0,
      notes: Array.isArray(template.notes) ? template.notes : meta.notes,
    },
    zones,
    blocks: collapseKitBlocks(blocks),
  };
}

export function contactOptionLabel(contact: { name: string; phone: string }) {
  const name = contact.name.trim();
  const phone = contact.phone.trim();
  if (name && phone) return `${name}, ${phone}`;
  return name || phone || "Контакт";
}

export function parseClientContacts(data: unknown): ClientContact[] {
  if (!Array.isArray(data)) return [];
  return data.flatMap((row) => {
    if (!row || typeof row !== "object" || !("id" in row)) return [];
    const id = typeof row.id === "string" ? row.id : "";
    if (!id) return [];
    return [
      {
        id,
        name: "name" in row && typeof row.name === "string" ? row.name : "",
        phone: "phone" in row && typeof row.phone === "string" ? row.phone : "",
      },
    ];
  });
}

export type ApiUser = {
  id: string;
  name: string;
  role: string;
  active: boolean;
  phone?: string;
  owners?: unknown;
};

export function managerOptions(list: ApiUser[]): ManagerOption[] {
  return list
    .filter((u) => isQuoteOwnerRole(u.role) && u.active)
    .map((u) => ({
      id: u.id,
      name: u.name,
      phone: typeof u.phone === "string" ? u.phone : "",
      owners: normalizeOwners(
        Array.isArray(u.owners) ? u.owners.filter(isCatalogOwnerValue) : [],
      ),
    }));
}

/** Контакт для экспорта: выбранный или первый из карточки заказчика. */
export function exportContact(
  current: QuoteMeta,
  visibleContacts: ClientContact[],
) {
  const chosen =
    visibleContacts.find((item) => item.id === current.contactId) ||
    (current.contactId ? null : visibleContacts[0]);
  return {
    contactId: current.contactId,
    contactName: chosen?.name || "",
    clientPhone: chosen ? chosen.phone : "",
    mountDate: current.mountDate,
  };
}

type ZoneSummary = ReturnType<typeof calcByZones>;

export function sheetTotals(
  activeTab: string,
  summary: ZoneSummary,
  zones: ZoneTab[],
) {
  if (activeTab === "summary") {
    return {
      name: "Сводная",
      payable: summary.payable,
      itemCount: summary.itemCount,
      subtotal: summary.subtotal,
      discount: summary.discount,
      tax: summary.tax,
    };
  }
  const z = summary.zones.find((row) => row.zoneId === activeTab);
  return {
    name: zones.find((zone) => zone.id === activeTab)?.name || "вкладка",
    payable: z?.payable ?? 0,
    itemCount: z?.itemCount ?? 0,
    subtotal: z?.subtotal ?? 0,
    discount: z?.discount ?? 0,
    tax: z?.tax ?? 0,
  };
}

export function positionsLabel(count: number) {
  if (count % 10 === 1 && count % 100 !== 11) return "позиция";
  if (
    count % 10 >= 2 &&
    count % 10 <= 4 &&
    (count % 100 < 12 || count % 100 > 14)
  ) {
    return "позиции";
  }
  return "позиций";
}
