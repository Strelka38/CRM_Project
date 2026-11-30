/** Реестр выплат по мероприятиям: правила видимости и раскладка по дням (клиент + сервер). */

import {
  normalizeOwners,
  type CatalogOwnerValue,
} from "@/lib/catalog-owner";
import { addDays, formatDateKey, parseEventDate } from "@/lib/dates";
import type { PayoutViewScope } from "@/lib/finance-grant";

/**
 * Чьи смены видно и можно править.
 * owners null — все фирмы; [] — ни одной.
 */
export type PayoutEventsScope = {
  owners: CatalogOwnerValue[] | null;
  /** «Смены сотрудников» в личном доступе к оплатам. */
  staff: boolean;
};

/**
 * Админ — фирмы из личного доступа (пусто — все).
 * Остальные — свои фирмы из карточки, суженные личным доступом.
 */
export function payoutEventsScope(opts: {
  admin: boolean;
  viewerOwners: CatalogOwnerValue[] | null | undefined;
  grant: PayoutViewScope | null | undefined;
}): PayoutEventsScope {
  const grantOwners = normalizeOwners(opts.grant?.owners ?? []);
  const staff = opts.grant?.staff ?? true;
  if (opts.admin) {
    return { owners: grantOwners.length > 0 ? grantOwners : null, staff };
  }
  const own = normalizeOwners(opts.viewerOwners ?? []);
  const owners =
    grantOwners.length > 0 ? own.filter((owner) => grantOwners.includes(owner)) : own;
  return { owners, staff };
}

/** Фирмы человека пересекаются с зоной. Без тегов — только при полном доступе. */
export function ownersAllowed(
  scope: PayoutEventsScope,
  owners: CatalogOwnerValue[] | null | undefined,
): boolean {
  if (scope.owners === null) return true;
  const list = normalizeOwners(owners ?? []);
  return list.some((owner) => scope.owners!.includes(owner));
}

/** Сумма смены видна и правится. */
export function canSeeShiftPay(
  scope: PayoutEventsScope,
  payeeOwners: CatalogOwnerValue[] | null | undefined,
): boolean {
  return scope.staff && ownersAllowed(scope, payeeOwners);
}

/** Фирмы, которые зона может поставить на новый слот. */
export function scopeSlotOwners(scope: PayoutEventsScope): CatalogOwnerValue[] {
  return scope.owners ?? ["SHOW_MASTER", "DIAKOM", "NE_EVENT"];
}

/**
 * Фирма фрилансера на слоте: тег слота в зоне, иначе первая фирма зоны.
 * Полный доступ без тега слота — фирмы мероприятия.
 */
export function freelancerSlotOwners(opts: {
  scope: PayoutEventsScope;
  slotOwners: CatalogOwnerValue[] | null | undefined;
  eventOwners: CatalogOwnerValue[] | null | undefined;
}): CatalogOwnerValue[] {
  const slot = normalizeOwners(opts.slotOwners ?? []);
  if (opts.scope.owners === null) {
    if (slot.length > 0) return slot;
    return normalizeOwners(opts.eventOwners ?? []).slice(0, 1);
  }
  const scoped = slot.filter((owner) => opts.scope.owners!.includes(owner));
  if (scoped.length > 0) return scoped;
  return opts.scope.owners.slice(0, 1);
}

export type LedgerPay = {
  /** Итог смены: сопровождение, премия, монтаж, демонтаж, ГСМ. */
  total: number;
  /** Ставка без ручного сопровождения — подсказка в поле. */
  baseRate: number;
  rateOverride: number | null;
  /** Коэффициент смены; null — 1. */
  payCoef: number | null;
  bonus: number;
  montageAmount: number;
  demontageAmount: number;
  fuelAmount: number;
};

export type LedgerSlotRef = {
  source: "quote";
  quoteId: string;
  assignmentIds: string[];
  userId: string | null;
  entryRole: "vacant" | "assignee";
  dayIndexStart: number | null;
  dayIndexEnd: number | null;
  eventDays: number;
  mountDuty: "mount" | "demount" | null;
};

export type LedgerWindow = {
  start: string;
  end: string;
  mountDuty: "mount" | "demount" | null;
  role: string;
  ref: LedgerSlotRef;
};

export type LedgerSlot = {
  /** id назначения сметы. */
  id: string;
  kind: "EVENT" | "MOUNT";
  vacant: boolean;
  freelancer: boolean;
  name: string;
  specialtyId: string | null;
  specialtyName: string;
  /** Фирма человека (штат — карточка, фрилансер и вакансия — тег слота). */
  owners: CatalogOwnerValue[];
  onMount: boolean;
  onDemount: boolean;
  windows: LedgerWindow[];
  /** null — сумма чужой фирмы, скрыта сервером. Вакансия — тоже null. */
  pay: LedgerPay | null;
};

export type LedgerOpenDuty = {
  duty: "mount" | "demount";
  start: string;
  end: string;
  ref: LedgerSlotRef;
};

export type LedgerEvent = {
  quoteId: string;
  proposalNumber: string;
  title: string;
  client: string;
  /** Дата как в смете. */
  date: string;
  eventStart: string;
  eventEnd: string;
  eventDays: number;
  mountStart: string;
  mountEnd: string;
  demountStart: string;
  demountEnd: string;
  /** Цвет мероприятия в календаре; пусто — без цвета. */
  color: string;
  firmOwners: CatalogOwnerValue[];
  lifecycle: string;
  past: boolean;
  slots: LedgerSlot[];
  openDuties: LedgerOpenDuty[];
};

export type LedgerPerson = {
  id: string;
  kind: "staff" | "freelancer";
  name: string;
  owners: CatalogOwnerValue[];
  specialties: Array<{ id: string; name: string }>;
};

export type PayoutEventsLedger = {
  ym: string;
  label: string;
  /** Полный доступ — суммы всех фирм. */
  fullAccess: boolean;
  scopeOwners: CatalogOwnerValue[] | null;
  canAssign: boolean;
  events: LedgerEvent[];
  people: LedgerPerson[];
  specialties: Array<{ id: string; name: string }>;
};

export function eventExtent(event: Pick<
  LedgerEvent,
  "eventStart" | "eventEnd" | "mountStart" | "mountEnd" | "demountStart" | "demountEnd"
>): { start: string; end: string } {
  const keys = [
    event.eventStart,
    event.eventEnd,
    event.mountStart,
    event.mountEnd,
    event.demountStart,
    event.demountEnd,
  ].filter(Boolean);
  const sorted = [...keys].sort();
  return { start: sorted[0]!, end: sorted[sorted.length - 1]! };
}

export type LedgerDay = {
  key: string;
  /** Хотя бы одно мероприятие идёт в этот день — широкая колонка. */
  busy: boolean;
  inMonth: boolean;
};

/** Дни месяца, расширенные до монтажа / демонтажа мероприятий на краях. */
export function ledgerDays(
  ym: string,
  extents: Array<{ start: string; end: string }>,
): LedgerDay[] {
  const [y, m] = ym.split("-").map(Number);
  const monthStart = formatDateKey(new Date(y, m - 1, 1));
  const monthEnd = formatDateKey(new Date(y, m, 0));
  let first = monthStart;
  let last = monthEnd;
  for (const extent of extents) {
    if (extent.start < first) first = extent.start;
    if (extent.end > last) last = extent.end;
  }
  const busy = new Set<string>();
  for (const extent of extents) {
    for (const key of eachKey(extent.start, extent.end)) busy.add(key);
  }
  return eachKey(first, last).map((key) => ({
    key,
    busy: busy.has(key),
    inMonth: key >= monthStart && key <= monthEnd,
  }));
}

function eachKey(start: string, end: string): string[] {
  const from = parseEventDate(start);
  if (!from || end < start) return [];
  const out: string[] = [];
  for (let cur = from, i = 0; i < 400; cur = addDays(cur, 1), i += 1) {
    const key = formatDateKey(cur);
    if (key > end) break;
    out.push(key);
  }
  return out;
}

/**
 * Полосы внутри мероприятия: у каждой группы все окна в одной полосе,
 * группы кладутся по порядку в первую свободную.
 */
export function packLedgerLanes(groups: Array<Array<[number, number]>>): number[] {
  const lanes: Array<Array<[number, number]>> = [];
  return groups.map((windows) => {
    for (let lane = 0; ; lane += 1) {
      const taken = lanes[lane] ?? [];
      const clash = windows.some(([a, b]) =>
        taken.some(([c, d]) => a <= d && c <= b),
      );
      if (!clash) {
        lanes[lane] = [...taken, ...windows];
        return lane;
      }
    }
  });
}

const SLOT_ORDER = (slot: LedgerSlot) =>
  (slot.kind === "MOUNT" ? 2 : 0) + (slot.vacant ? 1 : 0);

/** Сначала смены, потом вакансии, потом монтажники; внутри — по дате и роли. */
export function sortLedgerSlots(slots: LedgerSlot[]): LedgerSlot[] {
  return [...slots].sort((a, b) => {
    const order = SLOT_ORDER(a) - SLOT_ORDER(b);
    if (order !== 0) return order;
    const start = (a.windows[0]?.start ?? "").localeCompare(b.windows[0]?.start ?? "");
    if (start !== 0) return start;
    const role = a.specialtyName.localeCompare(b.specialtyName, "ru");
    if (role !== 0) return role;
    return a.name.localeCompare(b.name, "ru");
  });
}

/** Фильтр фирмы вкладки: вакансии без тега видны в любой фирме. */
export function slotMatchesFirm(
  slot: Pick<LedgerSlot, "owners" | "vacant">,
  firm: CatalogOwnerValue | "all",
): boolean {
  if (firm === "all") return true;
  const owners = normalizeOwners(slot.owners);
  if (slot.vacant && owners.length === 0) return true;
  return owners.includes(firm);
}

export function eventMatchesFirm(
  event: Pick<LedgerEvent, "firmOwners" | "slots">,
  firm: CatalogOwnerValue | "all",
): boolean {
  if (firm === "all") return true;
  if (normalizeOwners(event.firmOwners).includes(firm)) return true;
  return event.slots.some((slot) => !slot.vacant && slotMatchesFirm(slot, firm));
}

export function eventMatchesQuery(event: LedgerEvent, needle: string): boolean {
  const q = needle.trim().toLowerCase();
  if (!q) return true;
  const hay = [
    event.title,
    event.client,
    event.proposalNumber,
    ...event.slots.map((slot) => slot.name),
  ]
    .join(" ")
    .toLowerCase();
  return hay.includes(q);
}

export type LedgerSummary = {
  /** ФОТ по видимым сменам. */
  total: number;
  /** Занятые смены, сумма которых скрыта. */
  hidden: number;
  vacant: number;
  staffed: number;
};

export function summarizeSlots(slots: LedgerSlot[]): LedgerSummary {
  const out: LedgerSummary = { total: 0, hidden: 0, vacant: 0, staffed: 0 };
  for (const slot of slots) {
    if (slot.vacant) {
      out.vacant += 1;
      continue;
    }
    out.staffed += 1;
    if (slot.pay) out.total += slot.pay.total;
    else out.hidden += 1;
  }
  return out;
}

/** Ярлык фазы дня внутри мероприятия: монтаж / день N / демонтаж. */
export function dayPhaseLabel(event: LedgerEvent, key: string): string {
  const parts: string[] = [];
  if (key >= event.mountStart && key <= event.mountEnd) parts.push("монтаж");
  if (key >= event.eventStart && key <= event.eventEnd) {
    const start = parseEventDate(event.eventStart);
    const day = parseEventDate(key);
    const index =
      start && day ? Math.round((day.getTime() - start.getTime()) / 86_400_000) + 1 : 1;
    parts.push(event.eventDays > 1 ? `день ${index}` : "мероприятие");
  }
  if (key >= event.demountStart && key <= event.demountEnd) parts.push("демонтаж");
  return parts.join(" · ");
}
