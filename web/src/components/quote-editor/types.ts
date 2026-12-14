import type { ZoneTab } from "@/components/QuoteZoneTabs";
import type { LifecycleStatus } from "@/components/ui/Badge";
import type { CatalogOwnerValue } from "@/lib/catalog-owner";
import type { calcDocument, QuoteBlockInput } from "@/lib/quote-calc";

export type Lifecycle = LifecycleStatus;

export type ManagerOption = {
  id: string;
  name: string;
  phone: string;
  owners: CatalogOwnerValue[];
};

export type ClientContact = { id: string; name: string; phone: string };

export type QuoteMeta = {
  id: string;
  proposalNumber: string;
  eventName: string;
  date: string;
  mountDate: string;
  mountDurationDays: number;
  demountDate: string;
  demountDurationDays: number;
  time: string;
  place: string;
  venueId: string | null;
  client: string;
  clientId: string | null;
  contactId: string | null;
  requestContact: string;
  managerName: string;
  ownerId: string;
  calendarOwners: CatalogOwnerValue[];
  /** Индивидуальный цвет мероприятия. Пусто = цвет менеджера / фирмы. */
  eventColor: string;
  cashless: boolean;
  cashlessPercent: number;
  durationDays: number;
  notes: string[];
  estimateDisclaimer: string;
  lifecycle: Lifecycle;
  invoiceRequired: boolean;
  invoiceSent: boolean;
  paid: boolean;
  paymentComment: string;
  discountPercent: number;
  brief: string;
  clientBrief: string;
  clientBriefHidden: boolean;
  createdAt: string;
};

export type EditableBlock = QuoteBlockInput & { key: string; zoneId: string };

export type CalcLine = ReturnType<typeof calcDocument>["blocks"][number];
export type CalcSection = ReturnType<typeof calcDocument>["sections"][number];

export type QuoteUndoSnap = {
  meta: QuoteMeta;
  zones: ZoneTab[];
  blocks: EditableBlock[];
  activeTab: string;
};

export type StockIssue = {
  catalogItemId?: string;
  name: string;
  needed: number;
  available: number;
  shortfall?: number;
};

export type KitPart = { name: string; qty: number };

export type PatchMeta = (
  recipe: (prev: QuoteMeta) => QuoteMeta,
  gesture?: string,
) => void;

export type UpdateMeta = <K extends keyof QuoteMeta>(
  key: K,
  value: QuoteMeta[K],
) => void;
