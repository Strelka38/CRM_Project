import { canSeeAllEvents, type RolePermissionOverrides } from "@/lib/roles";

export type QuoteDetailFacts = {
  exists: boolean;
  /** Сотрудник стоит в назначениях этой сметы. */
  assigned: boolean;
};

/**
 * Карточка проекта, спецификация, вложения и чат.
 * Бригадир и менеджер проходят через fn.quotes.seeAll (с оверрайдами роли).
 * Сотрудник без этого права — только если назначен.
 */
export function quoteDetailReadable(
  role: string | null | undefined,
  facts: QuoteDetailFacts,
  overrides?: RolePermissionOverrides,
): boolean {
  if (!facts.exists) return false;
  if (canSeeAllEvents(role, overrides)) return true;
  return facts.assigned;
}

/**
 * Обзорная сетка календаря (?calendar=1) — все мероприятия.
 * Список смет без календаря — seeAll, иначе только свои назначения.
 */
export function quoteListShowsAll(
  role: string | null | undefined,
  calendar: boolean,
  overrides?: RolePermissionOverrides,
): boolean {
  if (calendar) return true;
  return canSeeAllEvents(role, overrides);
}

/** Поля сметы, которые рисует сетка календаря. */
export const CALENDAR_OVERVIEW_QUOTE_KEYS = [
  "id",
  "proposalNumber",
  "eventName",
  "client",
  "date",
  "eventDate",
  "mountDate",
  "mountDurationDays",
  "demountDate",
  "demountDurationDays",
  "durationDays",
  "lifecycle",
  "invoiceRequired",
  "paid",
  "calendarOwners",
  "eventColor",
  "brief",
] as const;

/** Колонки сметы, которые обзор календаря не отдаёт. */
export const CALENDAR_OVERVIEW_HIDDEN_KEYS = [
  "notes",
  "clientBrief",
  "clientBriefHidden",
  "requestContact",
  "managerName",
  "cashless",
  "cashlessPercent",
  "discountPercent",
  "paymentComment",
  "estimateDisclaimer",
  "invoiceSent",
  "sharesCustom",
  "assignmentImportWatermark",
  "specLineOrder",
  "time",
  "place",
  "venueId",
  "clientId",
  "contactId",
  "ownerId",
  "completedAt",
] as const;

type CalendarOverviewSource = {
  id: string;
  proposalNumber: string;
  eventName: string;
  client: string;
  date: string;
  eventDate: Date | null;
  mountDate: string;
  mountDurationDays: number;
  demountDate: string;
  demountDurationDays: number;
  durationDays: number;
  lifecycle: string;
  invoiceRequired: boolean;
  paid: boolean;
  calendarOwners: readonly string[];
  eventColor: string;
  brief: string;
  ownerId: string;
  owner: { owners: readonly string[]; eventColor: string | null } | null;
};

export type CalendarOverviewQuote = {
  id: string;
  proposalNumber: string;
  eventName: string;
  client: string;
  date: string;
  eventDate: Date | null;
  mountDate: string;
  mountDurationDays: number;
  demountDate: string;
  demountDurationDays: number;
  durationDays: number;
  lifecycle: string;
  invoiceRequired: boolean;
  paid: boolean;
  calendarOwners: string[];
  eventColor: string;
  brief: string;
  owner: { owners: string[]; eventColor: string | null } | null;
  staffVacantCount: number;
  staffVacant: string;
  mine: boolean;
};

/** Сетка календаря: обзорные поля и пометки смен, без карточки, спеки и денег. */
export function toCalendarOverviewQuote(
  row: CalendarOverviewSource,
  viewerId: string,
  extras: {
    staffVacantCount: number;
    staffVacant: string;
    assignedUserIds: readonly string[];
  },
): CalendarOverviewQuote {
  return {
    id: row.id,
    proposalNumber: row.proposalNumber,
    eventName: row.eventName,
    client: row.client,
    date: row.date,
    eventDate: row.eventDate,
    mountDate: row.mountDate,
    mountDurationDays: row.mountDurationDays,
    demountDate: row.demountDate,
    demountDurationDays: row.demountDurationDays,
    durationDays: row.durationDays,
    lifecycle: row.lifecycle,
    invoiceRequired: row.invoiceRequired,
    paid: row.paid,
    calendarOwners: [...row.calendarOwners],
    eventColor: row.eventColor,
    brief: row.brief,
    owner: row.owner
      ? { owners: [...row.owner.owners], eventColor: row.owner.eventColor }
      : null,
    staffVacantCount: extras.staffVacantCount,
    staffVacant: extras.staffVacant,
    mine:
      row.ownerId === viewerId || extras.assignedUserIds.includes(viewerId),
  };
}
