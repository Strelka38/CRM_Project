import { prisma } from "@/lib/db";
import type { CatalogOwnerValue } from "@/lib/catalog-owner";
import { isStatsLifecycle, ROSTER_LIFECYCLES } from "@/lib/lifecycle";
import {
  calcAssignmentPay,
  countedDemontageAmount,
  countedMontageAmount,
  countedFuelAmount,
  employeeShiftPay,
  payrollShiftBucket,
  quoteEventEndDay,
} from "@/lib/payroll";
import {
  formatPeriodLabel,
  formatYearMonthLabel,
  parseListPeriod,
  parseYearMonth,
  resolveListPeriodRange,
  toYearMonthParam,
} from "@/lib/period";
import {
  computeQuoteSettlement,
  quoteSettlementInclude,
} from "@/lib/quote-settlement";
import { staffDisplayName } from "@/lib/payouts";
import { irkutskDayKey } from "@/lib/timesheet-list";

/** Тот же отчёт, что отдаёт «Моя ЗП», для любого сотрудника. */
export async function buildPayrollReport(
  userId: string,
  query: { period: string | null; ym: string | null },
) {
  const period = parseListPeriod(query.period);
  const ymParam = query.ym;
  const ym = parseYearMonth(ymParam);
  const periodRange = resolveListPeriodRange(period, ymParam);

  const periodLabel =
    period === "all"
      ? "Все периоды"
      : period === "month"
        ? formatYearMonthLabel(ym)
        : formatPeriodLabel(period, periodRange!.from, periodRange!.to);

  const eventDateFilter = periodRange
    ? { eventDate: { gte: periodRange.from, lt: periodRange.to } }
    : {};

  const [assignments, userSpecs, user, ownedQuotes, expenseRows, freeExpenseRows] =
    await Promise.all([
      prisma.quoteAssignment.findMany({
        where: {
          userId,
          quote: {
            ...eventDateFilter,
            lifecycle: { in: [...ROSTER_LIFECYCLES] },
          },
        },
        include: {
          specialty: { select: { id: true, name: true } },
          quote: {
            select: {
              id: true,
              eventName: true,
              date: true,
              eventDate: true,
              durationDays: true,
              lifecycle: true,
              place: true,
              client: true,
            },
          },
        },
        orderBy: { quote: { eventDate: "desc" } },
      }),
      prisma.userSpecialty.findMany({ where: { userId } }),
      prisma.user.findUnique({
        where: { id: userId },
        select: {
          monthlySalary: true,
          role: true,
          owners: true,
          name: true,
          firstName: true,
          lastName: true,
          patronymic: true,
        },
      }),
      prisma.quote.findMany({
        where: {
          ownerId: userId,
          ...eventDateFilter,
          lifecycle: { in: [...ROSTER_LIFECYCLES] },
        },
        orderBy: [{ eventDate: "desc" }, { createdAt: "desc" }],
        include: quoteSettlementInclude,
      }),
      prisma.quoteExtraExpense.findMany({
        where: {
          userId,
          payeeKind: { in: ["RENTAL", "COMPENSATION"] },
          quote: {
            ...eventDateFilter,
            lifecycle: { in: [...ROSTER_LIFECYCLES] },
          },
        },
        include: {
          quote: {
            select: {
              id: true,
              eventName: true,
              date: true,
              eventDate: true,
              lifecycle: true,
              place: true,
              client: true,
            },
          },
        },
        orderBy: { quote: { eventDate: "desc" } },
      }),
      prisma.timesheetExpenseEntry.findMany({
        where: {
          userId,
          kind: "FREE",
          ...(periodRange
            ? { createdAt: { gte: periodRange.from, lt: periodRange.to } }
            : {}),
        },
        orderBy: { createdAt: "desc" },
      }),
    ]);

  const rateMap = new Map(
    userSpecs.map((s) => [
      s.specialtyId,
      { hourlyRate: s.hourlyRate, shiftRate: s.shiftRate },
    ]),
  );
  const monthlySalary = user?.monthlySalary ?? 0;

  const rows = assignments.map((a) => {
    const rates = rateMap.get(a.specialtyId) || {
      hourlyRate: 0,
      shiftRate: 0,
    };
    const bonus = Math.max(0, Number(a.bonus) || 0);
    const montageAmount = Math.max(0, Number(a.montageAmount) || 0);
    const demontageAmount = Math.max(0, Number(a.demontageAmount) || 0);
    const fuelAmount = Math.max(0, Number(a.fuelAmount) || 0);
    const pay = calcAssignmentPay({
      payMode: a.payMode,
      hours: a.hours,
      rateOverride: a.rateOverride,
      payCoef: a.payCoef,
      bonus,
      ...rates,
    });
    const duty = {
      kind: a.kind,
      onMount: a.onMount,
      onDemount: a.onDemount,
    };
    return {
      id: a.id,
      specialty: a.specialty,
      payMode: a.payMode,
      hours: a.hours,
      rateOverride: a.rateOverride,
      payCoef: a.payCoef ?? null,
      hourlyRate: rates.hourlyRate,
      shiftRate: rates.shiftRate,
      bonus,
      montageAmount,
      demontageAmount,
      fuelAmount,
      ...duty,
      employeeNote: a.employeeNote ?? "",
      pay,
      shiftPay: employeeShiftPay({ ...duty, pay, bonus }),
      quote: a.quote,
    };
  });

  const todayDay = irkutskDayKey(new Date());
  const shiftBucket = (quote: (typeof rows)[number]["quote"]) =>
    payrollShiftBucket(quote.lifecycle, quoteEventEndDay(quote), todayDay);
  const confirmed = rows.filter((r) => shiftBucket(r.quote) === "accrued");
  const pending = rows.filter((r) => shiftBucket(r.quote) === "expected");

  const confirmedAssignmentsTotal = confirmed.reduce((s, r) => s + r.shiftPay, 0);
  const pendingAssignmentsTotal = pending.reduce((s, r) => s + r.shiftPay, 0);
  const confirmedMontageTotal = confirmed.reduce(
    (s, r) => s + countedMontageAmount(r) + countedDemontageAmount(r),
    0,
  );
  const pendingMontageTotal = pending.reduce(
    (s, r) => s + countedMontageAmount(r) + countedDemontageAmount(r),
    0,
  );
  const confirmedFuelTotal = confirmed.reduce((s, r) => s + countedFuelAmount(r), 0);
  const pendingFuelTotal = pending.reduce((s, r) => s + countedFuelAmount(r), 0);

  const agencyRows = ownedQuotes.map((q) => {
    const settlement = computeQuoteSettlement({
      ...q,
      owner: {
        owners: q.owner.owners as CatalogOwnerValue[],
        agencyPercent: q.owner.agencyPercent,
      },
      extraExpenses: q.extraExpenses.map((e) => ({
        ...e,
        owners: e.owners as CatalogOwnerValue[],
      })),
    });
    return {
      id: q.id,
      quote: {
        id: q.id,
        eventName: q.eventName,
        date: q.date,
        eventDate: q.eventDate,
        lifecycle: q.lifecycle,
        client: q.client,
        place: q.place,
      },
      agencyTotal: settlement.agency.total,
      deductedTotal: settlement.agency.deductedTotal,
      incomeOnlyTotal: settlement.agency.incomeOnlyTotal,
      byCompany: settlement.agency.byCompany,
    };
  });

  const confirmedAgency = agencyRows.filter((r) => isStatsLifecycle(r.quote.lifecycle));
  const pendingAgency = agencyRows.filter((r) => r.quote.lifecycle === "CALCULATED");

  const confirmedAgencyTotal = confirmedAgency.reduce((s, r) => s + r.agencyTotal, 0);
  const pendingAgencyTotal = pendingAgency.reduce((s, r) => s + r.agencyTotal, 0);

  const freeDate = new Intl.DateTimeFormat("ru-RU", {
    timeZone: "Asia/Irkutsk",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
  const reimbursements = [
    ...expenseRows.map((e) => ({
      id: e.id,
      kind: e.payeeKind,
      detached: false,
      cancelled: false,
      cancelComment: "",
      label: e.payeeKind === "RENTAL" ? "аренда" : "компенсация расходов",
      amount: Math.max(0, Number(e.amount) || 0),
      name: e.name,
      quote: e.quote,
    })),
    ...freeExpenseRows.map((row) => ({
      id: row.id,
      kind: "COMPENSATION" as const,
      detached: true,
      cancelled: Boolean(row.cancelledAt),
      cancelComment: (row.cancelComment ?? "").trim(),
      label: "вне учёта",
      amount: Math.max(0, Number(row.amount) || 0),
      name: row.comment.trim() || "Расход",
      quote: {
        id: "",
        eventName: "Вне учёта",
        date: freeDate.format(row.createdAt),
        eventDate: row.createdAt,
        lifecycle: "CONFIRMED",
        place: "",
        client: "",
      },
    })),
  ].filter((e) => e.amount > 0);
  const payableReimbursements = reimbursements.filter((r) => !r.cancelled);
  const confirmedReimbursements = payableReimbursements.filter((r) =>
    isStatsLifecycle(r.quote.lifecycle),
  );
  const pendingReimbursements = payableReimbursements.filter(
    (r) => r.quote.lifecycle === "CALCULATED",
  );
  const confirmedRentalTotal = confirmedReimbursements
    .filter((r) => r.kind === "RENTAL")
    .reduce((s, r) => s + r.amount, 0);
  const confirmedCompensationTotal = confirmedReimbursements
    .filter((r) => r.kind === "COMPENSATION")
    .reduce((s, r) => s + r.amount, 0);
  const pendingRentalTotal = pendingReimbursements
    .filter((r) => r.kind === "RENTAL")
    .reduce((s, r) => s + r.amount, 0);
  const pendingCompensationTotal = pendingReimbursements
    .filter((r) => r.kind === "COMPENSATION")
    .reduce((s, r) => s + r.amount, 0);

  const confirmedTotal =
    confirmedAssignmentsTotal +
    confirmedMontageTotal +
    confirmedAgencyTotal +
    confirmedRentalTotal +
    confirmedCompensationTotal +
    confirmedFuelTotal;
  const pendingTotal =
    pendingAssignmentsTotal +
    pendingMontageTotal +
    pendingAgencyTotal +
    pendingRentalTotal +
    pendingCompensationTotal +
    pendingFuelTotal;

  return {
    period: {
      type: period,
      ym: toYearMonthParam(ym),
      label: periodLabel,
      from: periodRange?.from.toISOString() ?? null,
      to: periodRange?.to.toISOString() ?? null,
    },
    confirmed,
    pending,
    agencyConfirmed: confirmedAgency,
    agencyPending: pendingAgency,
    confirmedAssignmentsTotal,
    pendingAssignmentsTotal,
    confirmedMontageTotal,
    pendingMontageTotal,
    confirmedFuelTotal,
    pendingFuelTotal,
    confirmedAgencyTotal,
    pendingAgencyTotal,
    confirmedRentalTotal,
    confirmedCompensationTotal,
    pendingRentalTotal,
    pendingCompensationTotal,
    reimbursements: [
      ...confirmedReimbursements,
      ...reimbursements.filter(
        (r) => r.cancelled && isStatsLifecycle(r.quote.lifecycle),
      ),
    ],
    pendingReimbursements,
    confirmedTotal,
    pendingTotal,
    monthlySalary,
    estimatedSalary: confirmedTotal,
    employeeName: user ? staffDisplayName(user) : "",
    managerOwners: (user?.owners ?? []) as CatalogOwnerValue[],
  };
}
