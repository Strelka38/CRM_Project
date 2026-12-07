import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { ensureQuoteSchemaColumns } from "@/lib/ensure-schema";
import { ROSTER_LIFECYCLES } from "@/lib/lifecycle";
import { payrollGrandTotal } from "@/lib/payroll";
import { buildPayrollReport } from "@/lib/payroll-report";
import { issueStaffCash, voidTimesheetAdvance } from "@/lib/payouts-server";
import { notifySalaryTelegram } from "@/lib/telegram-notify";
import { formatYearMonthLabel, parseYearMonth, shiftYearMonth, toYearMonthParam } from "@/lib/period";
import {
  assertPayeeInViewerScope,
  ownersInScope,
  payoutViewFromGrant,
  payoutViewRestricted,
  readUserFinanceGrant,
} from "@/lib/finance-grant";
import type { CatalogOwnerValue } from "@/lib/catalog-owner";
import { requirePaymentsAccess } from "@/lib/session";
import { employeeRentalComment, employeeRentalExpenseName } from "@/lib/rental-expense";
import { stripMontageRequestSentence } from "@/lib/staff-note";

function ymOf(date: Date | null): string {
  if (!date) return "";
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

function irkutskYm(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Irkutsk",
    year: "numeric",
    month: "2-digit",
  }).format(date);
  return parts.slice(0, 7);
}

export async function GET(req: NextRequest) {
  try {
    const session = await requirePaymentsAccess();
    await ensureQuoteSchemaColumns();
    const userId = req.nextUrl.searchParams.get("userId") || "";
    if (!userId) {
      return NextResponse.json({ error: "Нет сотрудника" }, { status: 400 });
    }
    await assertPayeeInViewerScope(session.user.id, userId);
    const [user, assignments, expenses, closes, advances, taskEntries] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, name: true, firstName: true, lastName: true },
      }),
      prisma.quoteAssignment.findMany({
        where: {
          userId,
          quote: { lifecycle: { in: [...ROSTER_LIFECYCLES] } },
        },
        include: {
          specialty: { select: { name: true } },
          quote: {
            select: {
              id: true,
              proposalNumber: true,
              eventName: true,
              date: true,
              eventDate: true,
              lifecycle: true,
            },
          },
        },
        orderBy: { quote: { eventDate: "desc" } },
      }),
      prisma.quoteExtraExpense.findMany({
        where: { userId, payeeKind: { in: ["RENTAL", "COMPENSATION"] } },
      }),
      prisma.timesheetMonthClose.findMany({
        where: { userId },
        orderBy: { periodYm: "desc" },
      }),
      prisma.timesheetAdvance.findMany({
        where: { userId },
        orderBy: { issuedAt: "desc" },
        select: { id: true, kind: true, amount: true, issuedAt: true },
      }),
      prisma.calendarEntry.findMany({
        where: { kind: "TASK", assignees: { some: { userId } } },
        orderBy: { date: "desc" },
        select: {
          id: true,
          title: true,
          date: true,
          note: true,
          assignees: {
            where: { userId },
            select: {
              id: true,
              payoutAmount: true,
              payoutWish: true,
              rentalAmount: true,
              rentalComment: true,
              expenseAmount: true,
              employeeReport: true,
            },
          },
        },
      }),
    ]);
    if (!user) {
      return NextResponse.json({ error: "Сотрудник не найден" }, { status: 404 });
    }
    const events = assignments.map((a) => ({
      id: a.id,
      quoteId: a.quoteId,
      eventName: a.quote.eventName || `№${a.quote.proposalNumber}`,
      proposalNumber: a.quote.proposalNumber,
      date: a.quote.date,
      periodYm: ymOf(a.quote.eventDate),
      kind: a.kind,
      specialtyName: a.specialty.name,
      employeeReport: stripMontageRequestSentence(a.employeeReport ?? ""),
      employeeNote: stripMontageRequestSentence(a.employeeNote ?? ""),
      montageRequest: a.montageRequest,
      montageAmount: a.montageAmount,
      demontageAmount: a.demontageAmount,
      fuelAmount: a.fuelAmount,
      onMount: a.onMount,
      onDemount: a.onDemount,
      bonus: a.bonus,
      rateOverride: a.rateOverride,
      payCoef: a.payCoef ?? null,
      rental: expenses
        .filter((e) => e.quoteId === a.quoteId && e.payeeKind === "RENTAL")
        .reduce((s, e) => s + e.amount, 0),
      rentalComment:
        expenses
          .filter((e) => e.quoteId === a.quoteId && e.payeeKind === "RENTAL")
          .map((e) => employeeRentalComment(e.name))
          .find(Boolean) ?? "",
      expense: expenses
        .filter((e) => e.quoteId === a.quoteId && e.payeeKind === "COMPENSATION")
        .reduce((s, e) => s + e.amount, 0),
    }));
    const carryDebt =
      closes.find((c) => c.closedAt)?.debtAmount ?? 0;
    let series: Array<{
      ym: string;
      label: string;
      accrued: number;
      paid: number;
    }> | undefined;
    if (req.nextUrl.searchParams.get("series") === "1") {
      const anchor = parseYearMonth(
        req.nextUrl.searchParams.get("periodYm") || irkutskYm(new Date()),
      );
      const months = Array.from({ length: 6 }, (_, index) =>
        shiftYearMonth(anchor, index - 5),
      );
      series = await Promise.all(
        months.map(async (month) => {
          const ym = toYearMonthParam(month);
          const report = await buildPayrollReport(userId, { period: "month", ym });
          const close = closes.find((row) => row.periodYm === ym);
          return {
            ym,
            label: formatYearMonthLabel(month),
            accrued: payrollGrandTotal(report.monthlySalary, report.estimatedSalary),
            paid: (close?.paidAmount ?? 0) + (close?.advanceAmount ?? 0),
          };
        }),
      );
    }
    return NextResponse.json({
      user,
      events,
      closes,
      advances,
      tasks: taskEntries.flatMap((entry) => {
        const day = entry.date;
        const key = `${day.getUTCFullYear()}-${String(day.getUTCMonth() + 1).padStart(2, "0")}-${String(day.getUTCDate()).padStart(2, "0")}`;
        return entry.assignees.map((assignee) => ({
          id: entry.id,
          assigneeId: assignee.id,
          title: entry.title || "Задача",
          note: entry.note,
          date: key,
          payoutAmount: assignee.payoutAmount,
          payoutWish: assignee.payoutWish,
          rental: assignee.rentalAmount,
          rentalComment: assignee.rentalComment,
          expense: assignee.expenseAmount,
          employeeReport: assignee.employeeReport,
        }));
      }),
      carryDebt,
      series: series ?? [],
    });
  } catch (e) {
    if (e instanceof Response) return e;
    console.error("GET /api/payouts/timesheet", e);
    return NextResponse.json({ error: "Не удалось открыть табель" }, { status: 500 });
  }
}

/**
 * Аренда своего оборудования сотруднику.
 * Нет строки — создаём QuoteExtraExpense как табель (AMOUNT, без сумм по фирмам):
 * выплата сотруднику, не выручка и не расход сметы.
 * Ноль на уже существующей строке записывает 0, не удаляет её.
 * Несколько строк не склеиваем: без id правим первую по id.
 */
async function saveEmployeeRental(opts: {
  userId: string;
  quoteId: string;
  amount: number;
}) {
  const assignment = await prisma.quoteAssignment.findFirst({
    where: { userId: opts.userId, quoteId: opts.quoteId },
    select: { id: true },
  });
  if (!assignment) return { error: "Смена не найдена" as const };

  const expenseId = await prisma.$transaction(async (tx) => {
    const existing = await tx.quoteExtraExpense.findMany({
      where: {
        quoteId: opts.quoteId,
        userId: opts.userId,
        payeeKind: "RENTAL",
      },
      orderBy: { id: "asc" },
      select: { id: true },
    });
    const primary = existing[0];
    if (primary) {
      await tx.quoteExtraExpense.update({
        where: { id: primary.id },
        data: { amount: opts.amount },
      });
      return primary.id;
    }
    if (opts.amount <= 0) return null;
    const created = await tx.quoteExtraExpense.create({
      data: {
        quoteId: opts.quoteId,
        userId: opts.userId,
        payeeKind: "RENTAL",
        name: employeeRentalExpenseName(""),
        amount: opts.amount,
        mode: "AMOUNT",
      },
    });
    return created.id;
  });
  return { expenseId };
}

const paySchema = z.object({
  assignmentId: z.string().min(1),
  bonus: z.number().min(0).optional(),
  montageAmount: z.number().min(0).optional(),
  demontageAmount: z.number().min(0).optional(),
  fuelAmount: z.number().min(0).optional(),
  rateOverride: z.number().min(0).nullable().optional(),
  payCoef: z.number().positive().max(20).nullable().optional(),
});

const closeSchema = z.object({
  userId: z.string().min(1),
  periodYm: z.string().regex(/^\d{4}-\d{2}$/),
  paidAmount: z.number().min(0),
  close: z.boolean().optional(),
});

export async function PATCH(req: NextRequest) {
  try {
    const session = await requirePaymentsAccess();
    await ensureQuoteSchemaColumns();
    const body = await req.json();
    if (typeof body.managerNote === "string") {
      const parsed = z
        .object({
          userId: z.string().min(1),
          periodYm: z.string().regex(/^\d{4}-\d{2}$/),
          managerNote: z.string().max(2000),
        })
        .parse(body);
      await assertPayeeInViewerScope(session.user.id, parsed.userId);
      const row = await prisma.timesheetMonthClose.upsert({
        where: {
          userId_periodYm: { userId: parsed.userId, periodYm: parsed.periodYm },
        },
        create: {
          userId: parsed.userId,
          periodYm: parsed.periodYm,
          managerNote: parsed.managerNote,
        },
        update: { managerNote: parsed.managerNote },
      });
      return NextResponse.json({ ok: true, close: row });
    }
    if (typeof body.issuePayment === "number") {
      const parsed = z
        .object({
          userId: z.string().min(1),
          periodYm: z.string().regex(/^\d{4}-\d{2}$/),
          issuePayment: z.number().positive(),
        })
        .parse(body);
      await assertPayeeInViewerScope(session.user.id, parsed.userId);
      const result = await issueStaffCash({
        userId: parsed.userId,
        periodYm: parsed.periodYm,
        amount: parsed.issuePayment,
        actorId: session.user.id,
      });
      return NextResponse.json(result, { status: result.ok ? 200 : 400 });
    }
    if (body.closeOnly === true) {
      const parsed = z
        .object({
          userId: z.string().min(1),
          periodYm: z.string().regex(/^\d{4}-\d{2}$/),
          closeOnly: z.literal(true),
        })
        .parse(body);
      await assertPayeeInViewerScope(session.user.id, parsed.userId);
      const report = await buildPayrollReport(parsed.userId, {
        period: "month",
        ym: parsed.periodYm,
      });
      const importedSalary = payrollGrandTotal(
        report.monthlySalary,
        report.estimatedSalary,
      );
      const row = await prisma.timesheetMonthClose.upsert({
        where: {
          userId_periodYm: { userId: parsed.userId, periodYm: parsed.periodYm },
        },
        create: {
          userId: parsed.userId,
          periodYm: parsed.periodYm,
          importedSalary,
          closedAt: new Date(),
        },
        update: { importedSalary, closedAt: new Date() },
      });
      return NextResponse.json({ ok: true, close: row });
    }
    if (typeof body.voidFreeExpenseId === "string") {
      const parsed = z
        .object({
          userId: z.string().min(1),
          voidFreeExpenseId: z.string().min(1),
          cancelComment: z.string().trim().min(1).max(500),
        })
        .parse(body);
      await assertPayeeInViewerScope(session.user.id, parsed.userId);
      const row = await prisma.timesheetExpenseEntry.findFirst({
        where: {
          id: parsed.voidFreeExpenseId,
          userId: parsed.userId,
          kind: "FREE",
        },
      });
      if (!row) {
        return NextResponse.json({ error: "Расход не найден" }, { status: 404 });
      }
      if (row.cancelledAt) {
        return NextResponse.json({ error: "Расход уже отменён" }, { status: 400 });
      }
      const closed = await prisma.timesheetMonthClose.findUnique({
        where: {
          userId_periodYm: {
            userId: parsed.userId,
            periodYm: irkutskYm(row.createdAt),
          },
        },
      });
      if (closed?.closedAt) {
        return NextResponse.json({ error: "Месяц уже закрыт" }, { status: 400 });
      }
      await prisma.timesheetExpenseEntry.update({
        where: { id: row.id },
        data: {
          cancelledAt: new Date(),
          cancelComment: parsed.cancelComment,
        },
      });
      return NextResponse.json({ ok: true });
    }
    if (typeof body.voidAdvanceId === "string") {
      const parsed = z
        .object({
          userId: z.string().min(1),
          voidAdvanceId: z.string().min(1),
        })
        .parse(body);
      await assertPayeeInViewerScope(session.user.id, parsed.userId);
      const result = await voidTimesheetAdvance({
        id: parsed.voidAdvanceId,
        userId: parsed.userId,
      });
      return NextResponse.json(result, { status: result.ok ? 200 : 400 });
    }
    if (typeof body.issueAdvance === "number" || typeof body.issueKind === "string") {
      const parsed = z
        .object({
          userId: z.string().min(1),
          issueAdvance: z.number().positive().optional(),
          issueKind: z.enum(["ADVANCE", "BONUS", "PENALTY"]).optional(),
          amount: z.number().positive().optional(),
          periodYm: z.string().regex(/^\d{4}-\d{2}$/).optional(),
        })
        .parse(body);
      const kind = parsed.issueKind ?? "ADVANCE";
      const amount = parsed.amount ?? parsed.issueAdvance ?? 0;
      if (amount <= 0) {
        return NextResponse.json({ error: "Укажите сумму" }, { status: 400 });
      }
      await assertPayeeInViewerScope(session.user.id, parsed.userId);
      const now = new Date();
      const periodYm = parsed.periodYm || irkutskYm(now);
      const issuedAt =
        irkutskYm(now) === periodYm
          ? now
          : new Date(Date.UTC(
              Number(periodYm.slice(0, 4)),
              Number(periodYm.slice(5, 7)) - 1,
              15,
              6,
              0,
              0,
            ));
      const advance = await prisma.timesheetAdvance.create({
        data: {
          userId: parsed.userId,
          kind,
          amount,
          issuedAt,
        },
      });
      const bump =
        kind === "BONUS"
          ? { bonusAmount: amount }
          : kind === "PENALTY"
            ? { penaltyAmount: amount }
            : { advanceAmount: amount };
      const increment =
        kind === "BONUS"
          ? { bonusAmount: { increment: amount } }
          : kind === "PENALTY"
            ? { penaltyAmount: { increment: amount } }
            : { advanceAmount: { increment: amount } };
      await prisma.timesheetMonthClose.upsert({
        where: {
          userId_periodYm: { userId: parsed.userId, periodYm },
        },
        create: {
          userId: parsed.userId,
          periodYm,
          ...bump,
        },
        update: increment,
      });
      return NextResponse.json({ ok: true, advance });
    }
    if (typeof body.assigneeId === "string") {
      const parsed = z
        .object({
          assigneeId: z.string().min(1),
          payoutAmount: z.number().min(0),
        })
        .parse(body);
      const assignee = await prisma.calendarEntryAssignee.findUnique({
        where: { id: parsed.assigneeId },
        select: { userId: true },
      });
      if (assignee?.userId) {
        await assertPayeeInViewerScope(session.user.id, assignee.userId);
      }
      await prisma.calendarEntryAssignee.update({
        where: { id: parsed.assigneeId },
        data: { payoutAmount: parsed.payoutAmount },
      });
      return NextResponse.json({ ok: true });
    }
    if (typeof body.expenseId === "string") {
      const parsed = z
        .object({
          expenseId: z.string().min(1),
          amount: z.number().min(0),
        })
        .parse(body);
      const expense = await prisma.quoteExtraExpense.findFirst({
        where: { id: parsed.expenseId, payeeKind: "RENTAL" },
        select: { userId: true },
      });
      if (!expense?.userId) {
        return NextResponse.json({ error: "Аренда не найдена" }, { status: 404 });
      }
      await assertPayeeInViewerScope(session.user.id, expense.userId);
      await prisma.quoteExtraExpense.update({
        where: { id: parsed.expenseId },
        data: { amount: parsed.amount },
      });
      return NextResponse.json({ ok: true });
    }
    if (typeof body.rentalQuoteId === "string" && body.rentalQuoteId) {
      const parsed = z
        .object({
          userId: z.string().min(1),
          rentalQuoteId: z.string().min(1),
          amount: z.number().min(0),
        })
        .parse(body);
      await assertPayeeInViewerScope(session.user.id, parsed.userId);
      const saved = await saveEmployeeRental({
        userId: parsed.userId,
        quoteId: parsed.rentalQuoteId,
        amount: parsed.amount,
      });
      if ("error" in saved) {
        return NextResponse.json({ error: saved.error }, { status: 404 });
      }
      return NextResponse.json({ ok: true, expenseId: saved.expenseId });
    }
    if (body.assignmentId) {
      const parsed = paySchema.parse(body);
      const assignment = await prisma.quoteAssignment.findUnique({
        where: { id: parsed.assignmentId },
        select: { userId: true, owners: true },
      });
      if (assignment?.userId) {
        await assertPayeeInViewerScope(session.user.id, assignment.userId);
      } else if (assignment) {
        const grant = await readUserFinanceGrant(session.user.id);
        const view = grant ? payoutViewFromGrant(grant) : undefined;
        if (
          view &&
          payoutViewRestricted(view) &&
          !ownersInScope(assignment.owners as CatalogOwnerValue[], view.owners)
        ) {
          return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        }
      }
      await prisma.quoteAssignment.update({
        where: { id: parsed.assignmentId },
        data: {
          ...(parsed.bonus !== undefined ? { bonus: parsed.bonus } : {}),
          ...(parsed.montageAmount !== undefined
            ? { montageAmount: parsed.montageAmount }
            : {}),
          ...(parsed.demontageAmount !== undefined
            ? { demontageAmount: parsed.demontageAmount }
            : {}),
          ...(parsed.fuelAmount !== undefined
            ? { fuelAmount: parsed.fuelAmount }
            : {}),
          ...(parsed.payCoef !== undefined ? { payCoef: parsed.payCoef } : {}),
          ...(parsed.rateOverride !== undefined
            ? { rateOverride: parsed.rateOverride }
            : {}),
        },
      });
      return NextResponse.json({ ok: true });
    }
    const parsed = closeSchema.parse(body);
    await assertPayeeInViewerScope(session.user.id, parsed.userId);
    const existing = await prisma.timesheetMonthClose.findUnique({
      where: {
        userId_periodYm: { userId: parsed.userId, periodYm: parsed.periodYm },
      },
    });
    const report = await buildPayrollReport(parsed.userId, {
      period: "month",
      ym: parsed.periodYm,
    });
    const importedSalary = payrollGrandTotal(
      report.monthlySalary,
      report.estimatedSalary,
    );
    const closing = parsed.close !== false;
    const row = await prisma.timesheetMonthClose.upsert({
      where: {
        userId_periodYm: { userId: parsed.userId, periodYm: parsed.periodYm },
      },
      create: {
        userId: parsed.userId,
        periodYm: parsed.periodYm,
        paidAmount: parsed.paidAmount,
        importedSalary,
        advanceAmount: existing?.advanceAmount ?? 0,
        bonusAmount: existing?.bonusAmount ?? 0,
        penaltyAmount: existing?.penaltyAmount ?? 0,
        taskPayAmount: existing?.taskPayAmount ?? 0,
        closedAt: closing ? new Date() : null,
      },
      update: {
        paidAmount: parsed.paidAmount,
        importedSalary,
        closedAt: closing ? new Date() : null,
      },
    });
    if (closing) {
      await notifySalaryTelegram({
        userId: parsed.userId,
        periodYm: parsed.periodYm,
        issuedNow: parsed.paidAmount,
        paidTotal: row.paidAmount,
      });
    }
    return NextResponse.json({ ok: true, close: row });
  } catch (e) {
    if (e instanceof Response) return e;
    console.error("PATCH /api/payouts/timesheet", e);
    return NextResponse.json({ error: "Не удалось записать выплату" }, { status: 500 });
  }
}
