import type { CatalogOwner } from "@prisma/client";
import {
  normalizeOwners,
  quoteCalendarCompanies,
  type CatalogOwnerValue,
} from "@/lib/catalog-owner";
import { prisma } from "@/lib/db";
import { addDays, formatDateKey, parseEventDate } from "@/lib/dates";
import { resolveQuoteEventColor } from "@/lib/event-color";
import { payoutViewFromGrant, readUserFinanceGrant } from "@/lib/finance-grant";
import { ROSTER_LIFECYCLES, STATS_LIFECYCLES } from "@/lib/lifecycle";
import { calcAssignmentBasePay, employeeEventPay } from "@/lib/payroll";
import { ensurePayoutsSchemaOnce } from "@/lib/payouts-server";
import {
  canSeeShiftPay,
  freelancerSlotOwners,
  ownersAllowed,
  payoutEventsScope,
  scopeSlotOwners,
  type LedgerEvent,
  type LedgerPay,
  type LedgerPerson,
  type LedgerSlot,
  type LedgerSlotRef,
  type PayoutEventsLedger,
  type PayoutEventsScope,
} from "@/lib/payouts-events";
import {
  formatYearMonthLabel,
  getYearMonthRange,
  parseYearMonth,
  toYearMonthParam,
} from "@/lib/period";
import { normDayIndex, workingDayCount } from "@/lib/quote-assignment-days";
import {
  ensureMountSpecialtyId,
  inferAssignmentZoneId,
} from "@/lib/quote-assignment-slots";
import {
  assignmentOwners,
  assignmentRates,
  isVacantAssignment,
  mountDutyFlags,
  serializeAssignmentPay,
} from "@/lib/quote-assignments";
import {
  buildQuoteRosterItems,
  rosterItemPast,
  rosterPersonName,
  type RosterItem,
} from "@/lib/roster";
import {
  applyRosterAssignFreelancer,
  applyRosterAssignUser,
  type RosterSlotRef,
} from "@/lib/roster-server";
import { isAdmin } from "@/lib/roles";

/** Срост: все фирмы, суммы смен не отдаются. */
export const ROSTER_SCOPE: PayoutEventsScope = { owners: null, staff: false };

export class PayoutEventsError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export type PayoutEventsViewer = {
  id: string;
  role: string;
};

export async function readPayoutEventsScope(
  viewer: PayoutEventsViewer,
): Promise<PayoutEventsScope> {
  const [grant, user] = await Promise.all([
    readUserFinanceGrant(viewer.id),
    prisma.user.findUnique({ where: { id: viewer.id }, select: { owners: true } }),
  ]);
  return payoutEventsScope({
    admin: isAdmin(viewer.role),
    viewerOwners: (user?.owners ?? []) as CatalogOwnerValue[],
    grant: grant ? payoutViewFromGrant(grant) : null,
  });
}

const payUserSelect = {
  id: true,
  name: true,
  firstName: true,
  lastName: true,
  owners: true,
  specialties: {
    select: { specialtyId: true, hourlyRate: true, shiftRate: true },
  },
} as const;

const ledgerAssignmentSelect = {
  id: true,
  quoteId: true,
  kind: true,
  dayIndex: true,
  userId: true,
  isFreelancer: true,
  freelancerName: true,
  specialtyId: true,
  zoneId: true,
  onMount: true,
  onDemount: true,
  owners: true,
  payMode: true,
  hours: true,
  rateOverride: true,
  payCoef: true,
  bonus: true,
  montageAmount: true,
  demontageAmount: true,
  fuelAmount: true,
  specialty: { select: { id: true, name: true } },
  user: { select: payUserSelect },
} as const;

type PayAssignment = Parameters<typeof serializeAssignmentPay>[0];

function ledgerPay(a: PayAssignment): LedgerPay {
  const pay = serializeAssignmentPay(a);
  const rates = assignmentRates(a);
  const duty = mountDutyFlags(a);
  return {
    total: employeeEventPay({
      kind: a.kind,
      onMount: duty.onMount,
      onDemount: duty.onDemount,
      pay: pay.pay,
      bonus: a.bonus,
      montageAmount: pay.montageAmount,
      demontageAmount: a.demontageAmount,
      fuelAmount: a.fuelAmount,
    }),
    baseRate: calcAssignmentBasePay({
      payMode: a.payMode,
      hours: a.hours,
      rateOverride: null,
      hourlyRate: rates.hourlyRate,
      shiftRate: rates.shiftRate,
    }),
    rateOverride: a.rateOverride ?? null,
    payCoef: a.payCoef ?? null,
    bonus: Math.max(0, Number(a.bonus) || 0),
    montageAmount: Math.max(0, Number(a.montageAmount) || 0),
    demontageAmount: Math.max(0, Number(a.demontageAmount) || 0),
    fuelAmount: Math.max(0, Number(a.fuelAmount) || 0),
  };
}

function itemRef(item: RosterItem, quoteId: string): LedgerSlotRef {
  return {
    source: "quote",
    quoteId,
    assignmentIds: item.assignmentIds,
    userId: item.userId,
    entryRole: item.vacant ? "vacant" : "assignee",
    dayIndexStart: item.dayIndexStart,
    dayIndexEnd: item.dayIndexEnd,
    eventDays: item.eventDays,
    mountDuty: item.mountDuty,
  };
}

/** Мероприятия месяца с людьми и суммами смен; чужие суммы не уходят с сервера. */
export async function buildPayoutEventsLedger(opts: {
  viewer: PayoutEventsViewer;
  ym: string;
  canAssign: boolean;
  /** roster — срост: все люди и мероприятия, без сумм. */
  mode?: "pay" | "roster";
}): Promise<PayoutEventsLedger> {
  await ensurePayoutsSchemaOnce();
  const roster = opts.mode === "roster";
  const scope = roster ? ROSTER_SCOPE : await readPayoutEventsScope(opts.viewer);
  const month = parseYearMonth(opts.ym || null);
  const range = getYearMonthRange(month);
  const todayKey = formatDateKey(new Date());

  const [quotes, staff, freelancers, specialties] = await Promise.all([
    prisma.quote.findMany({
      where: {
        eventDate: { gte: range.from, lt: range.to },
        lifecycle: { in: roster ? [...ROSTER_LIFECYCLES] : [...STATS_LIFECYCLES] },
      },
      orderBy: [{ eventDate: "asc" }, { createdAt: "asc" }],
      select: {
        id: true,
        proposalNumber: true,
        eventName: true,
        client: true,
        date: true,
        eventDate: true,
        durationDays: true,
        mountDate: true,
        mountDurationDays: true,
        demountDate: true,
        demountDurationDays: true,
        lifecycle: true,
        calendarOwners: true,
        eventColor: true,
        owner: { select: { owners: true, eventColor: true } },
        zones: {
          select: { id: true, name: true, sortOrder: true, workingDayIndexes: true },
        },
        assignments: {
          select: ledgerAssignmentSelect,
          orderBy: { createdAt: "asc" },
        },
      },
    }),
    opts.canAssign
      ? prisma.user.findMany({
          where: { active: true },
          orderBy: [{ lastName: "asc" }, { firstName: "asc" }, { name: "asc" }],
          select: {
            id: true,
            name: true,
            firstName: true,
            lastName: true,
            owners: true,
            specialties: { select: { specialty: { select: { id: true, name: true } } } },
          },
        })
      : Promise.resolve([]),
    opts.canAssign
      ? prisma.freelancer.findMany({
          where: { active: true },
          orderBy: { name: "asc" },
          select: {
            id: true,
            name: true,
            specialties: { select: { specialty: { select: { id: true, name: true } } } },
          },
        })
      : Promise.resolve([]),
    opts.canAssign
      ? prisma.specialty.findMany({
          where: { active: true },
          orderBy: { name: "asc" },
          select: { id: true, name: true },
        })
      : Promise.resolve([]),
  ]);

  const events: LedgerEvent[] = [];
  for (const q of quotes) {
    const managerOwners = (q.owner?.owners ?? []) as CatalogOwnerValue[];
    const items = buildQuoteRosterItems({
      ...q,
      firmOwners: managerOwners,
    });
    const anyItem = items[0];
    if (!anyItem?.eventStart) continue;
    const itemsByAssignment = new Map<string, RosterItem[]>();
    for (const item of items) {
      if (item.zoneMark || item.assignmentIds.length !== 1) continue;
      const id = item.assignmentIds[0]!;
      itemsByAssignment.set(id, [...(itemsByAssignment.get(id) ?? []), item]);
    }
    const slots: LedgerSlot[] = q.assignments.map((a) => {
      const vacant = isVacantAssignment(a);
      const owners = vacant
        ? normalizeOwners(a.owners as CatalogOwnerValue[])
        : normalizeOwners(assignmentOwners(a));
      const duty = mountDutyFlags(a);
      const windows = (itemsByAssignment.get(a.id) ?? []).map((item) => ({
        start: item.start,
        end: item.end,
        mountDuty: item.mountDuty,
        role: item.role,
        ref: itemRef(item, q.id),
      }));
      return {
        id: a.id,
        kind: a.kind === "MOUNT" ? "MOUNT" : "EVENT",
        vacant,
        freelancer: Boolean(a.isFreelancer),
        name: vacant
          ? ""
          : a.isFreelancer
            ? a.freelancerName.trim() || "Фрилансер"
            : a.user
              ? rosterPersonName(a.user)
              : "Сотрудник",
        specialtyId: a.specialtyId,
        specialtyName: a.specialty?.name ?? "",
        owners,
        onMount: duty.onMount,
        onDemount: duty.onDemount,
        windows,
        pay: !vacant && canSeeShiftPay(scope, owners) ? ledgerPay(a) : null,
      };
    });
    const openDuties = items
      .filter((item) => item.id.startsWith(`qa:${q.id}:open:`) && item.mountDuty)
      .map((item) => ({
        duty: item.mountDuty!,
        start: item.start,
        end: item.end,
        ref: itemRef(item, q.id),
      }));
    const eventDays = anyItem.eventDays;
    const eventStart = anyItem.eventStart;
    const startDate = parseEventDate(eventStart);
    const eventEnd = startDate
      ? formatDateKey(addDays(startDate, eventDays - 1))
      : eventStart;
    events.push({
      quoteId: q.id,
      proposalNumber: q.proposalNumber,
      title: q.eventName.trim() || q.client.trim() || `№${q.proposalNumber}`,
      client: q.client,
      date: q.date,
      eventStart,
      eventEnd,
      eventDays,
      mountStart: anyItem.mountStart ?? eventStart,
      mountEnd: anyItem.mountEnd ?? eventStart,
      demountStart: anyItem.demountStart ?? eventEnd,
      demountEnd: anyItem.demountEnd ?? eventEnd,
      color: resolveQuoteEventColor(
        q.eventColor,
        q.owner?.eventColor,
        managerOwners,
      ).fill,
      firmOwners: quoteCalendarCompanies(
        q.calendarOwners as CatalogOwnerValue[],
        managerOwners,
      ),
      lifecycle: q.lifecycle,
      past: rosterItemPast({ end: eventEnd, eventStart, eventDays }, todayKey),
      slots: slots.filter((slot) => slot.windows.length > 0),
      openDuties,
    });
  }

  const people: LedgerPerson[] = [];
  if (opts.canAssign) {
    for (const u of staff) {
      const owners = normalizeOwners(u.owners as CatalogOwnerValue[]);
      if (!ownersAllowed(scope, owners)) continue;
      people.push({
        id: u.id,
        kind: "staff",
        name: rosterPersonName(u),
        owners,
        specialties: u.specialties.map((s) => s.specialty),
      });
    }
    if (scope.owners === null || scope.owners.length > 0) {
      for (const f of freelancers) {
        people.push({
          id: f.id,
          kind: "freelancer",
          name: f.name,
          owners: [],
          specialties: f.specialties.map((s) => s.specialty),
        });
      }
    }
  }

  return {
    ym: toYearMonthParam(month),
    label: formatYearMonthLabel(month),
    fullAccess: scope.owners === null && scope.staff,
    scopeOwners: scope.owners,
    canAssign: opts.canAssign,
    events,
    people,
    specialties,
  };
}

export type ShiftPayPatch = {
  rateOverride?: number | null;
  payCoef?: number | null;
  bonus?: number;
  montageAmount?: number;
  demontageAmount?: number;
  fuelAmount?: number;
};

/** Правка суммы смены. Только люди фирм зоны зрителя. */
export async function updatePayoutEventShift(opts: {
  viewer: PayoutEventsViewer;
  assignmentId: string;
  patch: ShiftPayPatch;
}): Promise<LedgerPay> {
  await ensurePayoutsSchemaOnce();
  const scope = await readPayoutEventsScope(opts.viewer);
  const existing = await prisma.quoteAssignment.findUnique({
    where: { id: opts.assignmentId },
    select: ledgerAssignmentSelect,
  });
  if (!existing) throw new PayoutEventsError("Смена не найдена", 404);
  if (isVacantAssignment(existing)) {
    throw new PayoutEventsError("Сначала поставьте человека на слот", 400);
  }
  if (!canSeeShiftPay(scope, assignmentOwners(existing))) {
    throw new PayoutEventsError("Forbidden", 403);
  }
  const { patch } = opts;
  const updated = await prisma.quoteAssignment.update({
    where: { id: opts.assignmentId },
    data: {
      ...(patch.rateOverride !== undefined ? { rateOverride: patch.rateOverride } : {}),
      ...(patch.payCoef !== undefined ? { payCoef: patch.payCoef } : {}),
      ...(patch.bonus !== undefined ? { bonus: patch.bonus } : {}),
      ...(patch.montageAmount !== undefined ? { montageAmount: patch.montageAmount } : {}),
      ...(patch.demontageAmount !== undefined
        ? { demontageAmount: patch.demontageAmount }
        : {}),
      ...(patch.fuelAmount !== undefined ? { fuelAmount: patch.fuelAmount } : {}),
    },
    select: ledgerAssignmentSelect,
  });
  return ledgerPay(updated);
}

async function ledgerQuote(quoteId: string) {
  const quote = await prisma.quote.findUnique({
    where: { id: quoteId },
    select: {
      id: true,
      lifecycle: true,
      durationDays: true,
      calendarOwners: true,
      owner: { select: { owners: true } },
    },
  });
  if (!quote || !(STATS_LIFECYCLES as readonly string[]).includes(quote.lifecycle)) {
    throw new PayoutEventsError("Мероприятие не найдено", 404);
  }
  return quote;
}

/**
 * Человек на вакансию — та же логика, что в сросте.
 * Штат — только фирмы зоны; фрилансер получает фирму слота / зоны.
 */
export async function assignPayoutEventSlot(opts: {
  viewer: PayoutEventsViewer;
  slot: LedgerSlotRef;
  person: { kind: "staff" | "freelancer"; id: string };
  forcePast: boolean;
  scope?: PayoutEventsScope;
}) {
  const scope = opts.scope ?? (await readPayoutEventsScope(opts.viewer));
  const quote = await ledgerQuote(opts.slot.quoteId);
  const rows = opts.slot.assignmentIds.length
    ? await prisma.quoteAssignment.findMany({
        where: { id: { in: opts.slot.assignmentIds }, quoteId: quote.id },
        select: { id: true, userId: true, isFreelancer: true, owners: true },
      })
    : [];
  if (rows.length !== opts.slot.assignmentIds.length) {
    throw new PayoutEventsError("Слот не найден", 404);
  }
  if (rows.some((row) => !isVacantAssignment(row))) {
    throw new PayoutEventsError("Слот уже занят", 409);
  }
  if (rows.length === 0 && !opts.slot.mountDuty) {
    throw new PayoutEventsError("Некорректный слот", 400);
  }
  const ref: RosterSlotRef = { ...opts.slot, entryRole: "vacant" };

  if (opts.person.kind === "staff") {
    const user = await prisma.user.findFirst({
      where: { id: opts.person.id, active: true },
      select: { owners: true },
    });
    if (!user) throw new PayoutEventsError("Сотрудник не найден", 404);
    if (!ownersAllowed(scope, user.owners as CatalogOwnerValue[])) {
      throw new PayoutEventsError("Сотрудник другой фирмы", 403);
    }
    await applyRosterAssignUser(ref, opts.person.id, opts.forcePast);
    return;
  }

  if (scope.owners !== null && scope.owners.length === 0) {
    throw new PayoutEventsError("Forbidden", 403);
  }
  const freelancer = await prisma.freelancer.findFirst({
    where: { id: opts.person.id, active: true },
    select: { name: true },
  });
  if (!freelancer) throw new PayoutEventsError("Фрилансер не найден", 404);
  const owners = freelancerSlotOwners({
    scope,
    slotOwners: rows.flatMap((row) => row.owners as CatalogOwnerValue[]),
    eventOwners: quoteCalendarCompanies(
      quote.calendarOwners as CatalogOwnerValue[],
      (quote.owner?.owners ?? []) as CatalogOwnerValue[],
    ),
  });
  await applyRosterAssignFreelancer(ref, opts.person.id, opts.forcePast);
  if (owners.length > 0) {
    await prisma.quoteAssignment.updateMany({
      where: {
        quoteId: quote.id,
        isFreelancer: true,
        freelancerName: freelancer.name,
        owners: { isEmpty: true },
      },
      data: { owners: owners as CatalogOwner[] },
    });
  }
}

/** Новая вакансия на мероприятии с фирмой из зоны зрителя. */
export async function createPayoutEventSlot(opts: {
  viewer: PayoutEventsViewer;
  quoteId: string;
  kind: "EVENT" | "MOUNT";
  specialtyId?: string | null;
  dayIndex?: number | null;
  duty?: "mount" | "demount" | "both";
  owners: CatalogOwnerValue[];
  scope?: PayoutEventsScope;
}) {
  const scope = opts.scope ?? (await readPayoutEventsScope(opts.viewer));
  const quote = await ledgerQuote(opts.quoteId);
  const owners = normalizeOwners(opts.owners);
  const allowed = scopeSlotOwners(scope);
  if (owners.some((owner) => !allowed.includes(owner))) {
    throw new PayoutEventsError("Чужая фирма", 403);
  }
  if (scope.owners !== null && owners.length === 0) {
    throw new PayoutEventsError("Выберите фирму", 400);
  }

  if (opts.kind === "MOUNT") {
    const specialtyId = await ensureMountSpecialtyId(prisma);
    const duty = opts.duty ?? "both";
    return prisma.quoteAssignment.create({
      data: {
        quoteId: quote.id,
        userId: null,
        isFreelancer: false,
        freelancerName: "",
        specialtyId,
        kind: "MOUNT",
        zoneId: null,
        dayIndex: null,
        payMode: "SHIFT",
        owners: owners as CatalogOwner[],
        onMount: duty !== "demount",
        onDemount: duty !== "mount",
      },
      select: { id: true },
    });
  }

  if (!opts.specialtyId) throw new PayoutEventsError("Выберите должность", 400);
  const specialty = await prisma.specialty.findFirst({
    where: { id: opts.specialtyId, active: true },
    select: { id: true },
  });
  if (!specialty) throw new PayoutEventsError("Должность не найдена", 400);
  const dayIndex = normDayIndex(opts.dayIndex);
  if (dayIndex != null && dayIndex > workingDayCount(quote.durationDays)) {
    throw new PayoutEventsError("Такого дня нет в мероприятии", 400);
  }
  const zoneId = await inferAssignmentZoneId(prisma, quote.id, specialty.id, "EVENT");
  return prisma.quoteAssignment.create({
    data: {
      quoteId: quote.id,
      userId: null,
      isFreelancer: false,
      freelancerName: "",
      specialtyId: specialty.id,
      kind: "EVENT",
      zoneId,
      dayIndex,
      payMode: "SHIFT",
      owners: owners as CatalogOwner[],
    },
    select: { id: true },
  });
}
