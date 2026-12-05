import {
  normalizeOwners,
  type CatalogOwnerValue,
} from "@/lib/catalog-owner";
import {
  ownersInScope,
  payoutViewRestricted,
  scopedStaffAccrued,
  scopeLiveRow,
  type PayoutViewScope,
} from "@/lib/finance-grant";
import { parseEventDate } from "@/lib/dates";
import { notifySalaryTelegram } from "@/lib/telegram-notify";
import { prisma } from "@/lib/db";
import { ensureQuoteSchemaColumns } from "@/lib/ensure-schema";
import { STATS_LIFECYCLES } from "@/lib/lifecycle";
import {
  countedDemontageAmount,
  countedFuelAmount,
  employeeEventPay,
  employeeShiftPay,
} from "@/lib/payroll";
import {
  completedMonthsBack,
  dateToYmParam,
  collectStaffFirmOwners,
  compensationSourceKey,
  emptyStaffBreakdown,
  expenseCompanyParts,
  expensePayeeLabel,
  freelancerAssignmentSourceKey,
  mergePayouts,
  ownerShort,
  parseExpenseSourceKey,
  parseFreelancerSourceKey,
  parseStaffBreakdown,
  parseStaffMonthSourceKey,
  resolveRentalStaffId,
  staffDisplayName,
  staffMonthAmount,
  staffMonthSourceKey,
  userExistedInMonth,
  type LivePayable,
  type PayoutKindValue,
  type PayoutMark,
  type StaffMonthBreakdown,
} from "@/lib/payouts";
import {
  getYearMonthRange,
  parseYearMonth,
  toYearMonthParam,
} from "@/lib/period";
import {
  carryInFor,
  previousPeriodYm,
  monthAdjustment,
  remainingToHand,
  type MonthCloseBalance,
} from "@/lib/timesheet-balance";
import {
  assignmentOwners,
  isFreelancerAssignment,
  isVacantAssignment,
  serializeAssignmentPay,
} from "@/lib/quote-assignments";
import {
  computeQuoteSettlement,
  quoteSettlementInclude,
} from "@/lib/quote-settlement";
import { calendarDayYm } from "@/lib/task-timesheet";

let schemaReady: Promise<void> | null = null;

export function ensurePayoutsSchemaOnce() {
  if (!schemaReady) {
    schemaReady = ensureQuoteSchemaColumns().catch((e) => {
      schemaReady = null;
      throw e;
    });
  }
  return schemaReady;
}

function quoteEventDate(q: {
  eventDate?: Date | null;
  date?: string | null;
}): Date | null {
  if (q.eventDate instanceof Date && !Number.isNaN(q.eventDate.getTime())) {
    return q.eventDate;
  }
  return parseEventDate(q.date);
}

type StaffAccrual = {
  userId: string;
  payeeName: string;
  periodYm: string;
  breakdown: StaffMonthBreakdown;
  /** Теги смен этого месяца: calc-фирмы назначения и QuoteAssignment.owners. */
  assignmentOwnerTags: CatalogOwnerValue[][];
};

function staffAccrualKey(userId: string, periodYm: string) {
  return `${userId}:${periodYm}`;
}

function irkutskPeriodYm(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Irkutsk",
    year: "numeric",
    month: "2-digit",
  })
    .format(date)
    .slice(0, 7);
}

export type StaffDeskRow = {
  userId: string;
  payeeName: string;
  periodYm: string;
  owners: CatalogOwnerValue[];
  accrued: number;
  advances: number;
  carry: number;
  paid: number;
  toHand: number;
  hasComment: boolean;
  closed: boolean;
};

export type LedgerRow = {
  id: string;
  sourceKey: string;
  kind:
    | PayoutKindValue
    | "COMPENSATION"
    | "ADVANCE"
    | "BONUS"
    | "PENALTY";
  periodYm: string;
  payeeName: string;
  userId: string | null;
  amount: number;
  paidAt: string | null;
  paidByName: string | null;
  detail: string;
};

export async function buildPayoutBoard(opts?: {
  userId?: string;
  now?: Date;
  ym?: string;
  /** Сужение из карточки пользователя. Без него — полная касса. */
  view?: PayoutViewScope;
}) {
  const now = opts?.now ?? new Date();
  const months = completedMonthsBack(undefined, now);
  const previousYm = toYearMonthParam(months[0]);
  const nowYm = toYearMonthParam({
    year: now.getFullYear(),
    month: now.getMonth(),
  });
  const requestedYm =
    opts?.ym && /^\d{4}-\d{2}$/.test(opts.ym) ? opts.ym : previousYm;
  const oldest = months[months.length - 1];
  const lookbackFrom = getYearMonthRange(oldest).from;
  const lookbackTo = getYearMonthRange(months[0]).to;
  const requestedRange = getYearMonthRange(parseYearMonth(requestedYm));
  const nowRange = getYearMonthRange(parseYearMonth(nowYm));
  const rangeFrom = new Date(
    Math.min(lookbackFrom.getTime(), requestedRange.from.getTime()),
  );
  const rangeTo = new Date(
    Math.max(
      lookbackTo.getTime(),
      nowRange.to.getTime(),
      requestedRange.to.getTime(),
    ),
  );

  const [users, assignments, ownedQuotes, subAllocations, eventExpenses, marksRaw, taskRentals, closesRaw, advancesRaw, taskNotes] =
    await Promise.all([
    prisma.user.findMany({
      select: {
        id: true,
        name: true,
        firstName: true,
        lastName: true,
        patronymic: true,
        monthlySalary: true,
        owners: true,
        createdAt: true,
      },
    }),
    prisma.quoteAssignment.findMany({
      where: {
        quote: {
          lifecycle: { in: [...STATS_LIFECYCLES] },
        },
      },
      include: {
        specialty: { select: { id: true, name: true } },
        user: {
          select: {
            id: true,
            name: true,
            firstName: true,
            lastName: true,
            owners: true,
            specialties: {
              select: {
                specialtyId: true,
                hourlyRate: true,
                shiftRate: true,
              },
            },
          },
        },
        quote: {
          select: {
            id: true,
            eventName: true,
            date: true,
            eventDate: true,
            proposalNumber: true,
            lifecycle: true,
          },
        },
      },
    }),
    prisma.quote.findMany({
      where: {
        ownerId: { not: "" },
        lifecycle: { in: [...STATS_LIFECYCLES] },
        eventDate: { gte: rangeFrom, lt: rangeTo },
      },
      include: quoteSettlementInclude,
    }),
    prisma.quoteSubAllocation.findMany({
      where: {
        amount: { gt: 0 },
        quote: { lifecycle: { in: [...STATS_LIFECYCLES] } },
      },
      include: {
        subcontractor: { select: { name: true } },
        quote: {
          select: { id: true, eventName: true, date: true, eventDate: true },
        },
      },
    }),
    prisma.quoteExtraExpense.findMany({
      where: {
        quote: { lifecycle: { in: [...STATS_LIFECYCLES] } },
      },
      include: {
        user: { select: { name: true, firstName: true, lastName: true } },
        quote: {
          select: {
            id: true,
            eventName: true,
            date: true,
            eventDate: true,
            lifecycle: true,
          },
        },
      },
    }),
    prisma.payout.findMany({
      include: { paidBy: { select: { name: true } } },
      orderBy: { paidAt: "desc" },
    }),
    prisma.calendarEntryAssignee.findMany({
      where: { rentalAmount: { gt: 0 }, entry: { kind: "TASK" } },
      select: {
        userId: true,
        rentalAmount: true,
        user: { select: { name: true, firstName: true, lastName: true } },
        entry: { select: { date: true } },
      },
    }),
    prisma.timesheetMonthClose.findMany(),
    prisma.timesheetAdvance.findMany({
      orderBy: { issuedAt: "desc" },
      select: {
        id: true,
        userId: true,
        kind: true,
        amount: true,
        issuedAt: true,
      },
    }),
    prisma.calendarEntryAssignee.findMany({
      where: {
        employeeReport: { not: "" },
        entry: {
          kind: "TASK",
          date: { gte: requestedRange.from, lt: requestedRange.to },
        },
      },
      select: { userId: true },
    }),
  ]);

  const monthSet = new Set(months.map((m) => toYearMonthParam(m)));
  monthSet.add(nowYm);
  monthSet.add(requestedYm);
  const staffMap = new Map<string, StaffAccrual>();
  const taskRentalByKey = new Map<string, number>();
  const compensationByKey = new Map<string, number>();
  const commentedUsers = new Set<string>();
  const userOwners = new Map<string, CatalogOwnerValue[]>(
    users.map((user) => [
      user.id,
      normalizeOwners(user.owners as CatalogOwnerValue[]),
    ]),
  );

  function touchStaff(
    userId: string,
    payeeName: string,
    periodYm: string,
  ): StaffAccrual {
    const key = staffAccrualKey(userId, periodYm);
    let row = staffMap.get(key);
    if (!row) {
      row = {
        userId,
        payeeName,
        periodYm,
        breakdown: emptyStaffBreakdown(),
        assignmentOwnerTags: [],
      };
      staffMap.set(key, row);
    }
    return row;
  }

  for (const user of users) {
    const name = staffDisplayName(user);
    const salary = Math.max(0, Number(user.monthlySalary) || 0);
    if (salary <= 0) continue;
    const salaryMonths = [...months];
    for (const periodYm of [nowYm, requestedYm]) {
      const parsed = parseYearMonth(periodYm);
      if (!salaryMonths.some((item) => toYearMonthParam(item) === periodYm)) {
        salaryMonths.push(parsed);
      }
    }
    for (const ym of salaryMonths) {
      if (!userExistedInMonth(user.createdAt, ym)) continue;
      const periodYm = toYearMonthParam(ym);
      touchStaff(user.id, name, periodYm).breakdown.monthlySalary = salary;
    }
  }

  const live: LivePayable[] = [];

  for (const assignment of assignments) {
    const eventDate = quoteEventDate(assignment.quote);
    if (!eventDate) continue;
    const periodYm = dateToYmParam(eventDate);

    const pay = serializeAssignmentPay(assignment);
    if (isVacantAssignment(assignment)) continue;

    if (isFreelancerAssignment(assignment)) {
      const amount = employeeEventPay({
        kind: assignment.kind,
        onMount: assignment.onMount,
        onDemount: assignment.onDemount,
        pay: pay.pay,
        bonus: assignment.bonus,
        montageAmount: pay.montageAmount,
        demontageAmount: assignment.demontageAmount,
        fuelAmount: assignment.fuelAmount,
      });
      if (amount <= 0) continue;
      live.push({
        sourceKey: freelancerAssignmentSourceKey(assignment.id),
        kind: "FREELANCER_EVENT",
        periodYm,
        payeeName: pay.user.name || assignment.freelancerName || "Фрилансер",
        userId: null,
        assignmentId: assignment.id,
        quoteId: assignment.quoteId,
        quoteName: assignment.quote.eventName || "",
        quoteDate: assignment.quote.date || "",
        specialtyName: assignment.specialty.name,
        amount,
        breakdown: null,
        owners: normalizeOwners(assignment.owners as CatalogOwnerValue[]),
      });
      continue;
    }

    if (!monthSet.has(periodYm)) continue;
    if (!assignment.userId || !assignment.user) continue;
    const note = [assignment.employeeNote, assignment.employeeReport]
      .map((value) => (value || "").trim())
      .filter(Boolean)
      .join(" ");
    if (note && periodYm === requestedYm) commentedUsers.add(assignment.userId);
    const row = touchStaff(
      assignment.userId,
      staffDisplayName(assignment.user),
      periodYm,
    );
    const duty = {
      kind: assignment.kind,
      onMount: assignment.onMount,
      onDemount: assignment.onDemount,
    };
    row.breakdown.assignmentPay += employeeShiftPay({
      ...duty,
      pay: pay.pay,
      bonus: assignment.bonus,
    });
    row.breakdown.montage +=
      pay.montageAmount + countedDemontageAmount({ ...duty, demontageAmount: assignment.demontageAmount });
    row.breakdown.fuel =
      (row.breakdown.fuel ?? 0) + countedFuelAmount(assignment);
    // Штатные: assignmentOwners читает User.owners (колонка фирмы в калькуляции).
    // QuoteAssignment.owners — тег на самой смене, если он записан.
    row.assignmentOwnerTags.push(
      assignmentOwners(assignment),
      normalizeOwners(assignment.owners as CatalogOwnerValue[]),
    );
  }

  for (const quote of ownedQuotes) {
    const eventDate = quoteEventDate(quote);
    if (!eventDate || !quote.ownerId) continue;
    const periodYm = dateToYmParam(eventDate);
    if (!monthSet.has(periodYm)) continue;
    const owner = users.find((u) => u.id === quote.ownerId);
    if (!owner || !quote.owner) continue;
    try {
      const settlement = computeQuoteSettlement({
        ...quote,
        owner: {
          owners: quote.owner.owners as CatalogOwnerValue[],
          agencyPercent: quote.owner.agencyPercent,
        },
        extraExpenses: quote.extraExpenses.map((e) => ({
          ...e,
          owners: e.owners as CatalogOwnerValue[],
        })),
      });
      const agency = Math.max(0, settlement.agency.total);
      if (agency <= 0) continue;
      touchStaff(owner.id, staffDisplayName(owner), periodYm).breakdown.agency +=
        agency;
    } catch (e) {
      console.error("payouts agency", quote.id, e);
    }
  }

  for (const expense of eventExpenses) {
    const eventDate = quoteEventDate(expense.quote);
    if (!eventDate) continue;
    const periodYm = dateToYmParam(eventDate);
    if (expense.payeeKind === "COMPENSATION") {
      const amount = Math.max(0, Number(expense.amount) || 0);
      if (amount <= 0) continue;
      const person = expense.user ? staffDisplayName(expense.user) : "";
      if (expense.userId && monthSet.has(periodYm)) {
        const key = staffAccrualKey(expense.userId, periodYm);
        compensationByKey.set(key, (compensationByKey.get(key) ?? 0) + amount);
      }
      live.push({
        sourceKey: compensationSourceKey(expense.id),
        kind: "EVENT_EXPENSE",
        expenseClass: "compensation",
        periodYm,
        payeeName: person || expense.name || "Компенсация",
        userId: expense.userId,
        assignmentId: null,
        quoteId: expense.quoteId,
        quoteName: expense.quote.eventName || "",
        quoteDate: expense.quote.date || "",
        specialtyName: expense.name || "",
        amount,
        breakdown: null,
        owners: expense.userId ? (userOwners.get(expense.userId) ?? []) : undefined,
      });
      continue;
    }
    if (expense.payeeKind === "RENTAL" && monthSet.has(periodYm)) {
      const rentalUserId = resolveRentalStaffId(expense, users);
      if (rentalUserId) {
        const rentalUser = users.find((user) => user.id === rentalUserId);
        touchStaff(
          rentalUserId,
          rentalUser
            ? staffDisplayName(rentalUser)
            : expense.user
              ? staffDisplayName(expense.user)
              : "Сотрудник",
          periodYm,
        ).breakdown.rental += Math.max(0, Number(expense.amount) || 0);
        continue;
      }
    }
    const parts = expenseCompanyParts({
      id: expense.id,
      amount: expense.amount,
      mode: expense.mode,
      owners: expense.owners,
      company: expense.company,
      amountShowMaster: expense.amountShowMaster,
      amountDiakom: expense.amountDiakom,
      amountNeEvent: expense.amountNeEvent,
    });
    const who = expensePayeeLabel(expense.payeeKind);
    const person = expense.user
      ? staffDisplayName(expense.user)
      : "";
    const tail = [who, person].filter(Boolean).join(" · ");
    for (const part of parts) {
      live.push({
        sourceKey: part.sourceKey,
        kind: "EVENT_EXPENSE",
        periodYm,
        payeeName: expense.name || "Расход",
        userId: null,
        assignmentId: null,
        quoteId: expense.quoteId,
        quoteName: expense.quote.eventName || "",
        quoteDate: expense.quote.date || "",
        specialtyName: tail
          ? `${ownerShort(part.company)} · ${tail}`
          : ownerShort(part.company),
        amount: part.amount,
        breakdown: null,
        expenseClass: "vendor",
        owners: part.company ? [part.company] : [],
      });
    }
  }

  for (const allocation of subAllocations) {
    const eventDate = quoteEventDate(allocation.quote);
    if (!eventDate) continue;
    const periodYm = dateToYmParam(eventDate);
    if (!monthSet.has(periodYm)) continue;
    live.push({
      sourceKey: `sub:${allocation.id}`,
      kind: "EVENT_EXPENSE",
      periodYm,
      payeeName: allocation.subcontractor.name || "Субподряд",
      userId: null,
      assignmentId: null,
      quoteId: allocation.quoteId,
      quoteName: allocation.quote.eventName || "",
      quoteDate: allocation.quote.date || "",
      specialtyName: "Субподряд",
      amount: Math.round(allocation.amount),
      breakdown: null,
      expenseClass: "vendor",
      owners: [],
    });
  }

  for (const row of taskRentals) {
    if (!row.user) continue;
    const periodYm = calendarDayYm(row.entry.date);
    if (!monthSet.has(periodYm)) continue;
    const rental = Math.max(0, Number(row.rentalAmount) || 0);
    const key = staffAccrualKey(row.userId, periodYm);
    taskRentalByKey.set(key, (taskRentalByKey.get(key) ?? 0) + rental);
    touchStaff(
      row.userId,
      staffDisplayName(row.user),
      periodYm,
    ).breakdown.rental += rental;
  }

  for (const row of staffMap.values()) {
    const amount = staffMonthAmount(row.breakdown);
    if (amount <= 0) continue;
    live.push({
      sourceKey: staffMonthSourceKey(row.userId, row.periodYm),
      kind: "STAFF_MONTH",
      periodYm: row.periodYm,
      payeeName: row.payeeName,
      userId: row.userId,
      assignmentId: null,
      quoteId: null,
      quoteName: "",
      quoteDate: "",
      specialtyName: "",
      amount,
      breakdown: row.breakdown,
      owners: collectStaffFirmOwners([
        userOwners.get(row.userId) ?? [],
        ...row.assignmentOwnerTags,
      ]),
    });
  }

  const marks: PayoutMark[] = marksRaw.map((p) => ({
    id: p.id,
    sourceKey: p.sourceKey,
    kind: p.kind as PayoutKindValue,
    periodYm: p.periodYm,
    payeeName: p.payeeName,
    userId: p.userId,
    assignmentId: p.assignmentId,
    quoteId: p.quoteId,
    amount: p.amount,
    breakdown: parseStaffBreakdown(p.breakdown),
    paid: p.paid,
    paidAt: p.paidAt ? p.paidAt.toISOString() : null,
    paidByName: p.paidBy?.name ?? null,
    voided: p.voided,
  }));

  let filteredLive = live;
  let filteredMarks = marks;
  if (opts?.userId) {
    filteredLive = live.filter((row) => row.userId === opts.userId);
    filteredMarks = marks.filter((row) => row.userId === opts.userId);
  }
  const view = opts?.view;
  if (view && payoutViewRestricted(view)) {
    filteredLive = filteredLive.flatMap((row) => {
      const next = scopeLiveRow(row, view, userOwners.get(row.userId ?? "") ?? []);
      return next ? [next] : [];
    });
    const kept = new Set(filteredLive.map((row) => row.sourceKey));
    filteredMarks = filteredMarks.filter((row) => {
      if (row.userId && !ownersInScope(userOwners.get(row.userId), view.owners)) {
        return false;
      }
      if (!row.userId && !kept.has(row.sourceKey)) return false;
      return true;
    });
  }

  const { queue, history } = mergePayouts(filteredLive, filteredMarks);
  const staffQueue = queue.filter((row) => row.kind === "STAFF_MONTH");
  const freelancerQueue = queue.filter(
    (row) => row.kind === "FREELANCER_EVENT",
  );
  const expenseQueue = queue.filter(
    (row) => row.kind === "EVENT_EXPENSE" && row.expenseClass !== "compensation",
  );
  const compensationQueue = queue.filter(
    (row) => row.expenseClass === "compensation",
  );

  for (const note of taskNotes) commentedUsers.add(note.userId);

  const closesByUser = new Map<string, MonthCloseBalance[]>();
  const closeThisMonth = new Map<string, (typeof closesRaw)[number]>();
  for (const close of closesRaw) {
    const list = closesByUser.get(close.userId) ?? [];
    list.push({
      periodYm: close.periodYm,
      importedSalary: close.importedSalary,
      paidAmount: close.paidAmount,
      advanceAmount: close.advanceAmount,
      bonusAmount: close.bonusAmount,
      penaltyAmount: close.penaltyAmount,
      closedAt: close.closedAt ? close.closedAt.toISOString() : null,
    });
    closesByUser.set(close.userId, list);
    if (close.periodYm === requestedYm) closeThisMonth.set(close.userId, close);
  }

  const deskIds = new Set<string>();
  for (const row of staffMap.values()) {
    if (row.periodYm === requestedYm) deskIds.add(row.userId);
  }
  for (const key of compensationByKey.keys()) {
    if (key.endsWith(`:${requestedYm}`)) {
      deskIds.add(key.slice(0, -(requestedYm.length + 1)));
    }
  }
  const prevYm = previousPeriodYm(requestedYm);
  for (const close of closesRaw) {
    if (close.periodYm === requestedYm) deskIds.add(close.userId);
    if (close.periodYm === prevYm && close.closedAt && close.importedSalary != null) {
      deskIds.add(close.userId);
    }
  }

  const desk: StaffDeskRow[] = [];
  for (const userId of deskIds) {
    const user = users.find((item) => item.id === userId);
    if (!user) continue;
    const personOwners = userOwners.get(userId) ?? [];
    if (view && !ownersInScope(personOwners, view.owners)) continue;
    const key = staffAccrualKey(userId, requestedYm);
    const staff = staffMap.get(key);
    const compensation = compensationByKey.get(key) ?? 0;
    const taskRental = taskRentalByKey.get(key) ?? 0;
    const liveAccrued = staff
      ? staffMonthAmount(staff.breakdown) - taskRental + compensation
      : compensation;
    const agency = staff?.breakdown.agency ?? 0;
    const partial = Boolean(view && (!view.staff || !view.managers));
    if (view && !view.staff && !view.managers) continue;
    if (view && !view.staff && agency <= 0 && compensation <= 0) continue;
    const scopedAccrued = view
      ? scopedStaffAccrued({ liveAccrued, agency, view })
      : liveAccrued;
    if (partial && scopedAccrued <= 0) continue;
    const close = closeThisMonth.get(userId);
    const carry = carryInFor(requestedYm, closesByUser.get(userId) ?? []);
    const advances = close?.advanceAmount ?? 0;
    const paid = close?.paidAmount ?? 0;
    const balanceSalary = partial
      ? scopedAccrued
      : close?.closedAt && close.importedSalary != null
        ? close.importedSalary
        : liveAccrued;
    const advancesShown = partial ? 0 : advances;
    const carryShown = partial ? 0 : carry;
    const paidShown = partial ? 0 : paid;
    const toHand = partial
      ? scopedAccrued
      : remainingToHand(balanceSalary, carry, advances, paid, monthAdjustment(close));
    const hasComment = commentedUsers.has(userId);
    if (
      liveAccrued === 0 &&
      toHand === 0 &&
      advances === 0 &&
      paid === 0 &&
      carry === 0 &&
      !hasComment
    ) {
      continue;
    }
    desk.push({
      userId,
      payeeName: staff?.payeeName || staffDisplayName(user),
      periodYm: requestedYm,
      owners: collectStaffFirmOwners([
        userOwners.get(userId) ?? [],
        ...(staff?.assignmentOwnerTags ?? []),
      ]),
      accrued: partial ? scopedAccrued : liveAccrued,
      advances: advancesShown,
      carry: carryShown,
      paid: paidShown,
      toHand,
      hasComment,
      closed: Boolean(close?.closedAt),
    });
  }
  desk.sort((a, b) => a.payeeName.localeCompare(b.payeeName, "ru"));

  const userName = new Map(users.map((user) => [user.id, staffDisplayName(user)]));
  const ledger: LedgerRow[] = [
    ...history.map((row) => ({
      id: row.id,
      sourceKey: row.sourceKey,
      kind: (row.sourceKey.startsWith("compensation:")
        ? "COMPENSATION"
        : row.kind) as LedgerRow["kind"],
      periodYm: row.periodYm,
      payeeName: row.payeeName,
      userId: row.userId,
      amount: row.amount,
      paidAt: row.paidAt,
      paidByName: row.paidByName,
      detail: [row.quoteName, row.specialtyName].filter(Boolean).join(" · "),
    })),
    ...advancesRaw
      .filter((row) => !opts?.userId || row.userId === opts.userId)
      .filter((row) => {
        if (!view || !payoutViewRestricted(view)) return true;
        if (!view.staff) return false;
        return ownersInScope(userOwners.get(row.userId), view.owners);
      })
      .map((row) => ({
        id: row.id,
        sourceKey: `advance:${row.id}`,
        kind: (row.kind === "BONUS" || row.kind === "PENALTY"
          ? row.kind
          : "ADVANCE") as LedgerRow["kind"],
        periodYm: irkutskPeriodYm(row.issuedAt),
        payeeName: userName.get(row.userId) || "Сотрудник",
        userId: row.userId,
        amount: row.amount,
        paidAt: row.issuedAt.toISOString(),
        paidByName: null,
        detail:
          row.kind === "BONUS" ? "Премия" : row.kind === "PENALTY" ? "Штраф" : "Аванс",
      })),
  ];
  ledger.sort((a, b) => (b.paidAt || "").localeCompare(a.paidAt || ""));

  return {
    previousYm,
    deskYm: requestedYm,
    queue,
    staffQueue,
    freelancerQueue,
    expenseQueue,
    compensationQueue,
    desk,
    ledger,
    history,
    staffTotal: staffQueue.reduce((s, r) => s + r.amount, 0),
    freelancerTotal: freelancerQueue.reduce((s, r) => s + r.amount, 0),
    expenseTotal: expenseQueue.reduce((s, r) => s + r.amount, 0),
    compensationTotal: compensationQueue.reduce((s, r) => s + r.amount, 0),
    total: queue.reduce((s, r) => s + r.amount, 0),
    historyTotal: history.reduce((s, r) => s + r.amount, 0),
  };
}

export async function setPayoutsPaid(opts: {
  sourceKeys: string[];
  paid: boolean;
  actorId: string;
  now?: Date;
  /** Сколько реально выдали. Пишется в сумму оплаты, если галку ставят. */
  issuedAmount?: number;
}) {
  const now = opts.now ?? new Date();
  const board = await buildPayoutBoard({ now });
  const liveByKey = new Map(board.queue.map((row) => [row.sourceKey, row]));
  const historyByKey = new Map(
    board.history.map((row) => [row.sourceKey, row]),
  );
  const existingRows = await prisma.payout.findMany({
    where: { sourceKey: { in: opts.sourceKeys } },
  });
  const existingByKey = new Map(
    existingRows.map((row) => [row.sourceKey, row]),
  );

  const results: Array<{
    sourceKey: string;
    ok: boolean;
    id?: string;
    paid?: boolean;
    error?: string;
  }> = [];

  for (const sourceKey of opts.sourceKeys) {
    const existing = existingByKey.get(sourceKey);
    if (existing?.voided) {
      results.push({
        sourceKey,
        ok: false,
        error: "Оплата удалена",
      });
      continue;
    }
    const live = liveByKey.get(sourceKey);
    const historyRow = historyByKey.get(sourceKey);
    const template = live
      ? {
          kind: live.kind,
          periodYm: live.periodYm,
          userId: live.userId,
          assignmentId: live.assignmentId,
          quoteId: live.quoteId,
          payeeName: live.payeeName,
          amount: live.amount,
          breakdown: live.breakdown,
        }
      : historyRow
        ? {
            kind: historyRow.kind,
            periodYm: historyRow.periodYm,
            userId: historyRow.userId,
            assignmentId: historyRow.assignmentId,
            quoteId: historyRow.quoteId,
            payeeName: historyRow.payeeName,
            amount: historyRow.amount,
            breakdown: historyRow.breakdown,
          }
        : existing
          ? {
              kind: existing.kind as PayoutKindValue,
              periodYm: existing.periodYm,
              userId: existing.userId,
              assignmentId: existing.assignmentId,
              quoteId: existing.quoteId,
              payeeName: existing.payeeName,
              amount: existing.amount,
              breakdown: parseStaffBreakdown(existing.breakdown),
            }
          : null;

    if (!template) {
      const known =
        parseStaffMonthSourceKey(sourceKey) ||
        parseFreelancerSourceKey(sourceKey) ||
        parseExpenseSourceKey(sourceKey);
      results.push({
        sourceKey,
        ok: false,
        error: known ? "Начисление не найдено" : "Некорректный ключ выплаты",
      });
      continue;
    }

    const paidAt = opts.paid ? now : null;
    const paidById = opts.paid ? opts.actorId : null;
    const breakdown = template.breakdown ?? undefined;
    const issued =
      opts.paid && opts.issuedAmount != null && Number.isFinite(opts.issuedAmount)
        ? Math.max(0, opts.issuedAmount)
        : template.amount;
    const row = await prisma.payout.upsert({
      where: { sourceKey },
      create: {
        sourceKey,
        kind: template.kind,
        periodYm: template.periodYm,
        userId: template.userId,
        assignmentId: template.assignmentId,
        quoteId: template.quoteId,
        payeeName: template.payeeName,
        amount: issued,
        breakdown: breakdown ?? undefined,
        paid: opts.paid,
        paidAt,
        paidById,
      },
      update: {
        kind: template.kind,
        periodYm: template.periodYm,
        userId: template.userId,
        assignmentId: template.assignmentId,
        quoteId: template.quoteId,
        payeeName: template.payeeName,
        amount: opts.paid ? issued : existing?.amount ?? template.amount,
        breakdown: breakdown ?? undefined,
        paid: opts.paid,
        paidAt,
        paidById,
      },
    });
    results.push({
      sourceKey,
      ok: true,
      id: row.id,
      paid: row.paid,
    });
    if (
      opts.paid &&
      template.kind === "STAFF_MONTH" &&
      template.userId
    ) {
      await markMonthRentalsPaid({
        userId: template.userId,
        periodYm: template.periodYm,
        actorId: opts.actorId,
        now,
      });
    }
  }

  return results;
}

/** Зарплата за месяц закрывает аренду оборудования этого сотрудника за тот же месяц. */
async function markMonthRentalsPaid(opts: {
  userId: string;
  periodYm: string;
  actorId: string;
  now: Date;
}) {
  const [staffUser, expenses] = await Promise.all([
    prisma.user.findUnique({
      where: { id: opts.userId },
      select: {
        id: true,
        name: true,
        firstName: true,
        lastName: true,
        patronymic: true,
      },
    }),
    prisma.quoteExtraExpense.findMany({
      where: {
        payeeKind: "RENTAL",
        quote: { lifecycle: { in: [...STATS_LIFECYCLES] } },
      },
      include: {
        user: {
          select: {
            name: true,
            firstName: true,
            lastName: true,
            patronymic: true,
          },
        },
        quote: { select: { eventDate: true, date: true } },
      },
    }),
  ]);
  const staff = staffUser ? [staffUser] : [];
  for (const expense of expenses) {
    if (resolveRentalStaffId(expense, staff) !== opts.userId) continue;
    const eventDate = quoteEventDate(expense.quote);
    if (!eventDate || dateToYmParam(eventDate) !== opts.periodYm) continue;
    const parts = expenseCompanyParts({
      id: expense.id,
      amount: expense.amount,
      mode: expense.mode,
      owners: expense.owners,
      company: expense.company,
      amountShowMaster: expense.amountShowMaster,
      amountDiakom: expense.amountDiakom,
      amountNeEvent: expense.amountNeEvent,
    });
    for (const part of parts) {
      const existing = await prisma.payout.findUnique({
        where: { sourceKey: part.sourceKey },
      });
      if (existing?.voided || existing?.paid) continue;
      await prisma.payout.upsert({
        where: { sourceKey: part.sourceKey },
        create: {
          sourceKey: part.sourceKey,
          kind: "EVENT_EXPENSE",
          periodYm: opts.periodYm,
          userId: opts.userId,
          quoteId: expense.quoteId,
          payeeName: expense.name || "Аренда сотрудника",
          amount: part.amount,
          paid: true,
          paidAt: opts.now,
          paidById: opts.actorId,
        },
        update: {
          paid: true,
          paidAt: opts.now,
          paidById: opts.actorId,
          amount: part.amount,
        },
      });
    }
  }
}

/** Убрать выплату из истории навсегда: живое начисление в очередь не возвращается. */
export async function voidPayouts(opts: { sourceKeys: string[] }) {
  const results: Array<{
    sourceKey: string;
    ok: boolean;
    id?: string;
    error?: string;
  }> = [];
  const payoutKeys: string[] = [];

  for (const sourceKey of opts.sourceKeys) {
    if (!sourceKey.startsWith("advance:")) {
      payoutKeys.push(sourceKey);
      continue;
    }
    const id = sourceKey.slice("advance:".length);
    const advance = await prisma.timesheetAdvance.findUnique({ where: { id } });
    if (!advance) {
      results.push({ sourceKey, ok: false, error: "Аванс не найден" });
      continue;
    }
    await prisma.timesheetAdvance.delete({ where: { id } });
    await resyncAdvanceBuckets(advance.userId);
    results.push({ sourceKey, ok: true, id });
  }

  const rows = await prisma.payout.findMany({
    where: { sourceKey: { in: payoutKeys } },
  });
  const byKey = new Map(rows.map((row) => [row.sourceKey, row]));

  for (const sourceKey of payoutKeys) {
    const row = byKey.get(sourceKey);
    if (!row || !row.paid || row.voided) {
      results.push({
        sourceKey,
        ok: false,
        error: "Оплата не в истории",
      });
      continue;
    }
    await prisma.payout.update({
      where: { sourceKey },
      data: { voided: true },
    });
    if (row.userId && row.sourceKey.startsWith("compensation:")) {
      await addMonthPaid(row.userId, row.periodYm, -row.amount);
    } else if (row.userId && row.kind === "STAFF_MONTH") {
      const compensation = await compensationPaidSum(row.userId, row.periodYm);
      await setMonthPaid(row.userId, row.periodYm, compensation);
    }
    results.push({ sourceKey, ok: true, id: row.id });
  }

  return results;
}

/** Вернуть выплату из истории в свою очередь невыплаченных. */
export async function unpayPayouts(opts: { sourceKeys: string[] }) {
  const results: Array<{
    sourceKey: string;
    ok: boolean;
    id?: string;
    error?: string;
  }> = [];
  const payoutKeys: string[] = [];

  for (const sourceKey of opts.sourceKeys) {
    if (!sourceKey.startsWith("advance:")) {
      payoutKeys.push(sourceKey);
      continue;
    }
    const id = sourceKey.slice("advance:".length);
    const advance = await prisma.timesheetAdvance.findUnique({ where: { id } });
    if (!advance) {
      results.push({ sourceKey, ok: false, error: "Аванс не найден" });
      continue;
    }
    await prisma.timesheetAdvance.delete({ where: { id } });
    await resyncAdvanceBuckets(advance.userId);
    results.push({ sourceKey, ok: true, id });
  }

  const rows = await prisma.payout.findMany({
    where: { sourceKey: { in: payoutKeys } },
  });
  const byKey = new Map(rows.map((row) => [row.sourceKey, row]));

  for (const sourceKey of payoutKeys) {
    const row = byKey.get(sourceKey);
    if (!row || !row.paid || row.voided) {
      results.push({
        sourceKey,
        ok: false,
        error: "Оплата не в истории",
      });
      continue;
    }
    await prisma.payout.update({
      where: { sourceKey },
      data: { paid: false, paidAt: null, paidById: null, voided: false },
    });
    if (row.userId && row.sourceKey.startsWith("compensation:")) {
      await addMonthPaid(row.userId, row.periodYm, -row.amount);
    } else if (row.userId && row.kind === "STAFF_MONTH") {
      const compensation = await compensationPaidSum(row.userId, row.periodYm);
      await setMonthPaid(row.userId, row.periodYm, compensation);
    }
    results.push({ sourceKey, ok: true, id: row.id });
  }

  return results;
}

async function compensationPaidSum(userId: string, periodYm: string) {
  const rows = await prisma.payout.findMany({
    where: {
      userId,
      periodYm,
      paid: true,
      voided: false,
      sourceKey: { startsWith: "compensation:" },
    },
    select: { amount: true },
  });
  return rows.reduce((sum, row) => sum + row.amount, 0);
}

async function setMonthPaid(userId: string, periodYm: string, paidAmount: number) {
  const amount = Math.max(0, paidAmount);
  await prisma.timesheetMonthClose.upsert({
    where: { userId_periodYm: { userId, periodYm } },
    create: { userId, periodYm, paidAmount: amount },
    update: { paidAmount: amount },
  });
}

async function addMonthPaid(userId: string, periodYm: string, delta: number) {
  const existing = await prisma.timesheetMonthClose.findUnique({
    where: { userId_periodYm: { userId, periodYm } },
  });
  await setMonthPaid(userId, periodYm, (existing?.paidAmount ?? 0) + delta);
}

async function resyncAdvanceBuckets(userId: string) {
  const [rows, closes] = await Promise.all([
    prisma.timesheetAdvance.findMany({ where: { userId } }),
    prisma.timesheetMonthClose.findMany({
      where: { userId },
      select: { periodYm: true },
    }),
  ]);
  const buckets = new Map<
    string,
    { advance: number; bonus: number; penalty: number }
  >();
  for (const row of rows) {
    const periodYm = irkutskPeriodYm(row.issuedAt);
    const bucket = buckets.get(periodYm) ?? { advance: 0, bonus: 0, penalty: 0 };
    if (row.kind === "BONUS") bucket.bonus += row.amount;
    else if (row.kind === "PENALTY") bucket.penalty += row.amount;
    else bucket.advance += row.amount;
    buckets.set(periodYm, bucket);
  }
  const periods = new Set([
    ...buckets.keys(),
    ...closes.map((close) => close.periodYm),
  ]);
  for (const periodYm of periods) {
    const bucket = buckets.get(periodYm) ?? { advance: 0, bonus: 0, penalty: 0 };
    await prisma.timesheetMonthClose.upsert({
      where: { userId_periodYm: { userId, periodYm } },
      create: {
        userId,
        periodYm,
        advanceAmount: bucket.advance,
        bonusAmount: bucket.bonus,
        penaltyAmount: bucket.penalty,
      },
      update: {
        advanceAmount: bucket.advance,
        bonusAmount: bucket.bonus,
        penaltyAmount: bucket.penalty,
      },
    });
  }
}

export async function voidTimesheetAdvance(opts: { id: string; userId: string }) {
  const row = await prisma.timesheetAdvance.findFirst({
    where: { id: opts.id, userId: opts.userId },
  });
  if (!row) return { ok: false as const, error: "Запись не найдена" };
  const periodYm = irkutskPeriodYm(row.issuedAt);
  const closed = await prisma.timesheetMonthClose.findUnique({
    where: { userId_periodYm: { userId: opts.userId, periodYm } },
  });
  if (closed?.closedAt) {
    return { ok: false as const, error: "Месяц уже закрыт" };
  }
  await prisma.timesheetAdvance.delete({ where: { id: row.id } });
  await resyncAdvanceBuckets(row.userId);
  return { ok: true as const };
}

export async function issueStaffCash(opts: {
  userId: string;
  periodYm: string;
  amount: number;
  actorId: string;
}) {
  const amount = Math.max(0, Number(opts.amount) || 0);
  if (amount <= 0) return { ok: false as const, error: "Укажите сумму" };
  const user = await prisma.user.findUnique({
    where: { id: opts.userId },
    select: {
      id: true,
      name: true,
      firstName: true,
      lastName: true,
      patronymic: true,
    },
  });
  if (!user) return { ok: false as const, error: "Сотрудник не найден" };
  await addMonthPaid(opts.userId, opts.periodYm, amount);
  const paidRow = await prisma.timesheetMonthClose.findUnique({
    where: {
      userId_periodYm: { userId: opts.userId, periodYm: opts.periodYm },
    },
  });
  const compensation = await compensationPaidSum(opts.userId, opts.periodYm);
  const salaryPortion = Math.max(0, (paidRow?.paidAmount ?? 0) - compensation);
  if (salaryPortion > 0) {
    const now = new Date();
    const sourceKey = staffMonthSourceKey(opts.userId, opts.periodYm);
    await prisma.payout.upsert({
      where: { sourceKey },
      create: {
        sourceKey,
        kind: "STAFF_MONTH",
        periodYm: opts.periodYm,
        userId: opts.userId,
        payeeName: staffDisplayName(user),
        amount: salaryPortion,
        paid: true,
        paidAt: now,
        paidById: opts.actorId,
      },
      update: {
        amount: salaryPortion,
        paid: true,
        voided: false,
        paidAt: now,
        paidById: opts.actorId,
        payeeName: staffDisplayName(user),
      },
    });
  }
  await notifySalaryTelegram({
    userId: opts.userId,
    periodYm: opts.periodYm,
    issuedNow: amount,
    paidTotal: paidRow?.paidAmount ?? amount,
  });
  return { ok: true as const, paidAmount: paidRow?.paidAmount ?? amount };
}

export async function issueCompensation(opts: {
  expenseId: string;
  actorId: string;
}) {
  const expense = await prisma.quoteExtraExpense.findUnique({
    where: { id: opts.expenseId },
    include: {
      user: {
        select: { name: true, firstName: true, lastName: true, patronymic: true },
      },
      quote: { select: { eventDate: true, date: true, eventName: true } },
    },
  });
  if (!expense || expense.payeeKind !== "COMPENSATION") {
    return { ok: false as const, error: "Компенсация не найдена" };
  }
  const eventDate = quoteEventDate(expense.quote);
  if (!eventDate) return { ok: false as const, error: "Нет даты мероприятия" };
  const periodYm = dateToYmParam(eventDate);
  const sourceKey = compensationSourceKey(expense.id);
  const existing = await prisma.payout.findUnique({ where: { sourceKey } });
  if (existing?.paid && !existing.voided) {
    return { ok: false as const, error: "Уже выдано" };
  }
  const amount = Math.max(0, Number(expense.amount) || 0);
  if (amount <= 0) return { ok: false as const, error: "Сумма нулевая" };
  const now = new Date();
  const person = expense.user
    ? staffDisplayName(expense.user)
    : expense.name || "Компенсация";
  await prisma.payout.upsert({
    where: { sourceKey },
    create: {
      sourceKey,
      kind: "EVENT_EXPENSE",
      periodYm,
      userId: expense.userId,
      quoteId: expense.quoteId,
      payeeName: person,
      amount,
      paid: true,
      paidAt: now,
      paidById: opts.actorId,
    },
    update: {
      amount,
      paid: true,
      voided: false,
      paidAt: now,
      paidById: opts.actorId,
      userId: expense.userId,
      periodYm,
      payeeName: person,
    },
  });
  if (expense.userId) await addMonthPaid(expense.userId, periodYm, amount);
  return { ok: true as const };
}

export async function updateLedgerAmount(opts: {
  sourceKey: string;
  amount: number;
}) {
  const amount = Math.max(0, Number(opts.amount) || 0);
  if (opts.sourceKey.startsWith("advance:")) {
    const id = opts.sourceKey.slice("advance:".length);
    const row = await prisma.timesheetAdvance.findUnique({ where: { id } });
    if (!row) return { ok: false as const, error: "Аванс не найден" };
    if (amount <= 0) await prisma.timesheetAdvance.delete({ where: { id } });
    else {
      await prisma.timesheetAdvance.update({ where: { id }, data: { amount } });
    }
    await resyncAdvanceBuckets(row.userId);
    return { ok: true as const };
  }
  const payout = await prisma.payout.findUnique({
    where: { sourceKey: opts.sourceKey },
  });
  if (!payout || !payout.paid || payout.voided) {
    return { ok: false as const, error: "Оплата не в истории" };
  }
  const delta = amount - payout.amount;
  await prisma.payout.update({
    where: { sourceKey: opts.sourceKey },
    data: { amount },
  });
  if (payout.userId && payout.sourceKey.startsWith("compensation:")) {
    await addMonthPaid(payout.userId, payout.periodYm, delta);
  } else if (payout.userId && payout.kind === "STAFF_MONTH") {
    const compensation = await compensationPaidSum(payout.userId, payout.periodYm);
    await setMonthPaid(payout.userId, payout.periodYm, amount + compensation);
  }
  return { ok: true as const };
}
