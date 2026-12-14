import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { ROSTER_LIFECYCLES } from "@/lib/lifecycle";
import { isManager, isQuoteOwnerRole } from "@/lib/roles";
import { requireSession } from "@/lib/session";
import { ensureQuoteSchemaColumns } from "@/lib/ensure-schema";
import {
  employeeCompensationComment,
  employeeCompensationExpenseName,
  employeeRentalComment,
  employeeRentalExpenseName,
} from "@/lib/rental-expense";
import { stripMontageRequestSentence } from "@/lib/staff-note";
import { calendarDayLabel, calendarDayYm } from "@/lib/task-timesheet";
import { briefChanged, briefFingerprint } from "@/lib/brief-seen";
import { recordTimesheetRead } from "@/lib/user-activity";
import { timesheetItemTitle } from "@/lib/user-activity-status";
import { irkutskDayKey, visibleFreeExpenses } from "@/lib/timesheet-list";
import { parseEventDate } from "@/lib/dates";

function ymOf(date: Date | null): string {
  if (!date) return "";
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

function compensationRows(
  expenses: { quoteId: string; payeeKind: string; amount: number; name: string }[],
  quoteId: string,
) {
  return expenses.filter((e) => e.quoteId === quoteId && e.payeeKind === "COMPENSATION");
}

type MoneyKind = "EXPENSE" | "RENTAL" | "FREE";

type MoneyLine = {
  id: string;
  amount: number;
  comment: string;
  createdAt: Date;
  kind: string;
};

function moneyKind(kind: string): MoneyKind {
  return kind === "RENTAL" ? "RENTAL" : "EXPENSE";
}

function dayKeyOf(date: Date | null | undefined, fallback = ""): string {
  if (date instanceof Date && !Number.isNaN(date.getTime())) return irkutskDayKey(date);
  const parsed = parseEventDate(fallback);
  if (parsed) return irkutskDayKey(parsed);
  const short = fallback.trim().match(/^(\d{1,2})[./](\d{1,2})$/);
  if (!short) return "";
  const year = Number(irkutskDayKey(new Date()).slice(0, 4));
  const month = Number(short[2]);
  const day = Number(short[1]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return "";
  return irkutskDayKey(new Date(Date.UTC(year, month - 1, day, 4)));
}

async function moneyLines(
  userId: string,
  quoteId: string,
  taskAssigneeId: string,
  kind: MoneyKind,
  legacyAmount = 0,
  legacyComment = "",
): Promise<MoneyLine[]> {
  const where = { userId, quoteId, taskAssigneeId, kind };
  let rows = await prisma.timesheetExpenseEntry.findMany({
    where,
    orderBy: { createdAt: "asc" },
  });
  if (rows.length === 0 && legacyAmount > 0) {
    await prisma.timesheetExpenseEntry.create({
      data: {
        userId,
        quoteId,
        taskAssigneeId,
        kind,
        amount: legacyAmount,
        comment: legacyComment.trim().slice(0, 500),
      },
    });
    rows = await prisma.timesheetExpenseEntry.findMany({
      where,
      orderBy: { createdAt: "asc" },
    });
  }
  return rows.map((row) => ({
    id: row.id,
    amount: row.amount,
    comment: row.comment,
    createdAt: row.createdAt,
    kind: row.kind,
  }));
}

function linesPayload(kind: MoneyKind, rows: MoneyLine[]) {
  const lines = rows.map((row) => ({
    id: row.id,
    amount: row.amount,
    comment: row.comment,
    createdAt: row.createdAt.toISOString(),
  }));
  const amount = rows.reduce((sum, row) => sum + row.amount, 0);
  const comment = rows.map((row) => row.comment).filter(Boolean).join("; ");
  if (kind === "RENTAL") {
    return { rental: amount, rentalComment: comment, rentals: lines };
  }
  return { expense: amount, expenseComment: comment, expenses: lines };
}

async function syncQuoteMoney(quoteId: string, userId: string, kind: MoneyKind) {
  const rows = await moneyLines(userId, quoteId, "", kind);
  const comment = rows.map((row) => row.comment).filter(Boolean).join("; ");
  await upsertPayeeExpense({
    quoteId,
    userId,
    kind: kind === "RENTAL" ? "RENTAL" : "COMPENSATION",
    amount: rows.reduce((sum, row) => sum + row.amount, 0),
    name: kind === "RENTAL" ? "Аренда сотрудника" : "Расход сотрудника",
    comment,
  });
}

async function syncTaskMoney(taskAssigneeId: string, userId: string, kind: MoneyKind) {
  const rows = await moneyLines(userId, "", taskAssigneeId, kind);
  const comment = rows
    .map((row) => row.comment)
    .filter(Boolean)
    .join("; ")
    .slice(0, 500);
  const amount = rows.reduce((sum, row) => sum + row.amount, 0);
  await prisma.calendarEntryAssignee.update({
    where: { id: taskAssigneeId },
    data:
      kind === "RENTAL"
        ? { rentalAmount: amount, rentalComment: comment }
        : { expenseAmount: amount, expenseComment: comment },
  });
}

async function addMoneyLine(
  userId: string,
  quoteId: string,
  taskAssigneeId: string,
  kind: MoneyKind,
  amount: number,
  comment: string,
) {
  const text = comment.trim().slice(0, 500);
  if (!text) {
    return NextResponse.json(
      { error: kind === "RENTAL" ? "Укажите, что сдаёте" : "Укажите, на что расход" },
      { status: 400 },
    );
  }
  if (amount <= 0) {
    return NextResponse.json({ error: "Укажите сумму" }, { status: 400 });
  }
  await prisma.timesheetExpenseEntry.create({
    data: { userId, quoteId, taskAssigneeId, kind, amount, comment: text },
  });
  return null;
}

async function deleteMoneyLine(userId: string, id: string) {
  const row = await prisma.timesheetExpenseEntry.findFirst({
    where: { id, userId },
  });
  if (!row) {
    return { error: NextResponse.json({ error: "Строка не найдена" }, { status: 404 }) };
  }
  await prisma.timesheetExpenseEntry.delete({ where: { id: row.id } });
  return { row };
}

async function syncMoneyTarget(
  userId: string,
  row: { quoteId: string; taskAssigneeId: string; kind: string },
) {
  const kind = moneyKind(row.kind);
  if (row.taskAssigneeId) await syncTaskMoney(row.taskAssigneeId, userId, kind);
  else if (row.quoteId) await syncQuoteMoney(row.quoteId, userId, kind);
}

/** Quotes this user manages: ownerId, or the same manager name the quotes list searches. */
function managedQuotesWhere(user: {
  id: string;
  name: string | null;
  role: string;
}): Prisma.QuoteWhereInput {
  const name = user.name?.trim() ?? "";
  const or: Prisma.QuoteWhereInput[] = [{ ownerId: user.id }];
  if (name && isQuoteOwnerRole(user.role)) {
    or.push({ managerName: name }, { owner: { name } });
  }
  return {
    lifecycle: { in: [...ROSTER_LIFECYCLES] },
    OR: or,
  };
}

async function upsertPayeeExpense(opts: {
  quoteId: string;
  userId: string;
  kind: "RENTAL" | "COMPENSATION";
  amount: number;
  name: string;
  /** Undefined keeps the comment already stored in name. */
  comment?: string;
}) {
  const existing = await prisma.quoteExtraExpense.findFirst({
    where: { quoteId: opts.quoteId, userId: opts.userId, payeeKind: opts.kind },
  });
  if (opts.amount <= 0) {
    if (existing) await prisma.quoteExtraExpense.delete({ where: { id: existing.id } });
    return;
  }
  const storedComment =
    opts.comment !== undefined
      ? opts.comment
      : opts.kind === "RENTAL"
        ? employeeRentalComment(existing?.name)
        : employeeCompensationComment(existing?.name);
  const name =
    opts.kind === "RENTAL"
      ? employeeRentalExpenseName(storedComment)
      : employeeCompensationExpenseName(storedComment);
  if (existing) {
    await prisma.quoteExtraExpense.update({
      where: { id: existing.id },
      data: { amount: opts.amount, name },
    });
    return;
  }
  await prisma.quoteExtraExpense.create({
    data: {
      quoteId: opts.quoteId,
      userId: opts.userId,
      payeeKind: opts.kind,
      name,
      amount: opts.amount,
      mode: "AMOUNT",
    },
  });
}

export async function GET() {
  try {
    const session = await requireSession();
    await ensureQuoteSchemaColumns();
    const userId = session.user.id;
    const [assignments, expenses, closes, taskEntries, ownedQuotes, ownerNotes] =
      await Promise.all([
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
              place: true,
              client: true,
              time: true,
              brief: true,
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
      prisma.calendarEntry.findMany({
        where: { kind: "TASK", assignees: { some: { userId } } },
        orderBy: { date: "desc" },
        select: {
          id: true,
          title: true,
          date: true,
          note: true,
          createdAt: true,
          assignees: {
            where: { userId },
            select: {
              id: true,
              rentalAmount: true,
              rentalComment: true,
              expenseAmount: true,
              expenseComment: true,
              employeeReport: true,
              payoutWish: true,
              timesheetSeenAt: true,
              briefSeenHash: true,
            },
          },
        },
      }),
      prisma.quote.findMany({
        where: managedQuotesWhere(session.user),
        select: {
          id: true,
          proposalNumber: true,
          eventName: true,
          date: true,
          eventDate: true,
          place: true,
          client: true,
          time: true,
          brief: true,
          createdAt: true,
        },
        orderBy: { eventDate: "desc" },
      }),
      prisma.$queryRaw<Array<{ quoteId: string; note: string; briefSeenHash: string }>>`
        SELECT "quoteId", "note", "briefSeenHash"
        FROM "QuoteOwnerTimesheet"
        WHERE "userId" = ${userId}
      `,
    ]);

    const closed = new Set(
      closes.filter((c) => c.closedAt).map((c) => c.periodYm),
    );
    const shiftEvents = await Promise.all(assignments.map(async (a) => {
      const rentalRows = expenses.filter(
        (e) => e.quoteId === a.quoteId && e.payeeKind === "RENTAL",
      );
      const rental = rentalRows.reduce((s, e) => s + e.amount, 0);
      const rentalComment =
        rentalRows.map((e) => employeeRentalComment(e.name)).find(Boolean) ?? "";
      const expenseRows = compensationRows(expenses, a.quoteId);
      const expense = expenseRows.reduce((s, e) => s + e.amount, 0);
      const expenseComment =
        expenseRows.map((e) => employeeCompensationComment(e.name)).find(Boolean) ?? "";
      const [rentalLines, expenseLinesForQuote] = await Promise.all([
        moneyLines(userId, a.quoteId, "", "RENTAL", rental, rentalComment),
        moneyLines(userId, a.quoteId, "", "EXPENSE", expense, expenseComment),
      ]);
      const periodYm = ymOf(a.quote.eventDate);
      return {
        id: a.id,
        quoteId: a.quoteId,
        eventName: a.quote.eventName || `№${a.quote.proposalNumber}`,
        proposalNumber: a.quote.proposalNumber,
        date: a.quote.date,
        eventDate: a.quote.eventDate,
        dayKey: dayKeyOf(a.quote.eventDate, a.quote.date),
        createdAt: a.createdAt.toISOString(),
        place: a.quote.place,
        client: a.quote.client,
        time: a.quote.time,
        brief: a.quote.brief,
        briefChanged: briefChanged(a.briefSeenHash, a.quote.brief ?? ""),
        kind: a.kind,
        specialtyName: a.specialty.name,
        employeeNote: stripMontageRequestSentence(a.employeeNote ?? ""),
        employeeReport: stripMontageRequestSentence(a.employeeReport ?? ""),
        montageRequest: a.montageRequest,
        montageAmount: a.montageAmount,
        bonus: a.bonus,
        seen: Boolean(a.timesheetSeenAt),
        ...linesPayload("RENTAL", rentalLines),
        ...linesPayload("EXPENSE", expenseLinesForQuote),
        periodYm,
        locked: periodYm ? closed.has(periodYm) : false,
      };
    }));
    const noteByQuote = new Map(ownerNotes.map((row) => [row.quoteId, row.note]));
    const briefSeenByQuote = new Map(ownerNotes.map((row) => [row.quoteId, row.briefSeenHash]));
    // Смена на своём мероприятии остаётся в «Смене», карточка ведущего — в «Веду».
    const managedEvents = await Promise.all(ownedQuotes
      .map(async (quote) => {
        const periodYm = ymOf(quote.eventDate);
        const rentalRows = expenses.filter(
          (e) => e.quoteId === quote.id && e.payeeKind === "RENTAL",
        );
        const legacyExpense = compensationRows(expenses, quote.id).reduce((s, e) => s + e.amount, 0);
        const legacyComment =
          compensationRows(expenses, quote.id)
            .map((e) => employeeCompensationComment(e.name))
            .find(Boolean) ?? "";
        const legacyRental = rentalRows.reduce((s, e) => s + e.amount, 0);
        const legacyRentalComment =
          rentalRows.map((e) => employeeRentalComment(e.name)).find(Boolean) ?? "";
        const [rentalLines, expenseLinesForQuote] = await Promise.all([
          moneyLines(userId, quote.id, "", "RENTAL", legacyRental, legacyRentalComment),
          moneyLines(userId, quote.id, "", "EXPENSE", legacyExpense, legacyComment),
        ]);
        return {
          id: quote.id,
          quoteId: quote.id,
          eventName: quote.eventName || `№${quote.proposalNumber}`,
          proposalNumber: quote.proposalNumber,
          date: quote.date,
          eventDate: quote.eventDate,
          dayKey: dayKeyOf(quote.eventDate, quote.date),
          createdAt: quote.createdAt.toISOString(),
          place: quote.place,
          client: quote.client,
          time: quote.time,
          brief: quote.brief,
          briefChanged: briefChanged(briefSeenByQuote.get(quote.id) ?? "", quote.brief ?? ""),
          kind: "OWNED",
          specialtyName: "",
          employeeNote: "",
          employeeReport: noteByQuote.get(quote.id) ?? "",
          montageRequest: 0,
          montageAmount: 0,
          bonus: 0,
          seen: true,
          ...linesPayload("RENTAL", rentalLines),
          ...linesPayload("EXPENSE", expenseLinesForQuote),
          periodYm,
          locked: periodYm ? closed.has(periodYm) : false,
        };
      }));
    const events = [...shiftEvents, ...managedEvents];

    const tasks = (
      await Promise.all(
        taskEntries.flatMap((entry) => {
      const periodYm = calendarDayYm(entry.date);
      return entry.assignees.map(async (assignee) => {
        const [rentalLines, expenseLinesForTask] = await Promise.all([
          moneyLines(
            userId,
            "",
            assignee.id,
            "RENTAL",
            assignee.rentalAmount,
            assignee.rentalComment,
          ),
          moneyLines(
            userId,
            "",
            assignee.id,
            "EXPENSE",
            assignee.expenseAmount,
            assignee.expenseComment,
          ),
        ]);
        return {
        id: assignee.id,
        quoteId: "",
        eventName: entry.title.trim() || "Задача",
        proposalNumber: "",
        date: calendarDayLabel(entry.date),
        dayKey: dayKeyOf(entry.date),
        createdAt: entry.createdAt.toISOString(),
        place: "",
        client: "",
        time: "",
        brief: entry.note,
        briefChanged: briefChanged(assignee.briefSeenHash, entry.note ?? ""),
        kind: "TASK",
        specialtyName: "",
        employeeNote: "",
        employeeReport: assignee.employeeReport,
        montageRequest: 0,
        payoutWish: assignee.payoutWish,
        seen: Boolean(assignee.timesheetSeenAt),
        ...linesPayload("RENTAL", rentalLines),
        ...linesPayload("EXPENSE", expenseLinesForTask),
        periodYm,
        locked: periodYm ? closed.has(periodYm) : false,
      };
      });
        }),
      )
    ).flat();

    const unseen = [...events, ...tasks].filter((e) => !e.seen && !e.locked).length;
    const carry = closes.find((c) => c.closedAt)?.debtAmount ?? 0;
    const freeExpenses = visibleFreeExpenses(
      (
        await prisma.timesheetExpenseEntry.findMany({
          where: { userId, kind: "FREE" },
          orderBy: { createdAt: "desc" },
        })
      ).map((row) => ({
        id: row.id,
        amount: row.amount,
        comment: row.comment,
        createdAt: row.createdAt.toISOString(),
        periodYm: irkutskDayKey(row.createdAt).slice(0, 7),
        cancelledAt: row.cancelledAt?.toISOString() ?? null,
        cancelComment: row.cancelComment,
      })),
      closed,
    );
    return NextResponse.json({
      events,
      tasks,
      unseen,
      carryDebt: carry,
      closes,
      freeExpenses,
      canLead: isManager(session.user.role),
    });
  } catch (e) {
    if (e instanceof Response) return e;
    console.error("GET /api/me/timesheet", e);
    return NextResponse.json({ error: "Не удалось открыть табель" }, { status: 500 });
  }
}

async function monthIsClosed(userId: string, date: Date) {
  const periodYm = irkutskDayKey(date).slice(0, 7);
  const closed = await prisma.timesheetMonthClose.findUnique({
    where: { userId_periodYm: { userId, periodYm } },
  });
  return Boolean(closed?.closedAt);
}

function freeExpenseDate(dayKey: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dayKey)) return null;
  const [year, month, day] = dayKey.split("-").map(Number);
  if (!year || !month || !day) return null;
  const date = new Date(Date.UTC(year, month - 1, day, 4, 0, 0));
  return irkutskDayKey(date) === dayKey ? date : null;
}

/** Свободный расход не привязан ни к смене, ни к задаче, ни к смете. */
async function addFreeExpense(
  userId: string,
  amount: number,
  comment: string,
  dayKey: string,
) {
  const text = comment.trim().slice(0, 500);
  if (!text) {
    return NextResponse.json({ error: "Укажите, на что расход" }, { status: 400 });
  }
  if (amount <= 0) {
    return NextResponse.json({ error: "Укажите сумму" }, { status: 400 });
  }
  const createdAt = freeExpenseDate(dayKey);
  if (!createdAt) {
    return NextResponse.json({ error: "Укажите дату" }, { status: 400 });
  }
  if (await monthIsClosed(userId, createdAt)) {
    return NextResponse.json({ error: "Табель за этот месяц уже закрыт" }, { status: 409 });
  }
  await prisma.timesheetExpenseEntry.create({
    data: { userId, kind: "FREE", amount, comment: text, createdAt },
  });
  return null;
}

async function applyMoneyOps(
  userId: string,
  quoteId: string,
  taskAssigneeId: string,
  body: {
    expenseAdd?: { amount: number; comment: string };
    expenseDeleteId?: string;
    rentalAdd?: { amount: number; comment: string };
    rentalDeleteId?: string;
    expense?: number;
    expenseComment?: string;
    rental?: number;
    rentalComment?: string;
  },
): Promise<NextResponse | null> {
  if (body.expenseAdd) {
    const rejected = await addMoneyLine(
      userId,
      quoteId,
      taskAssigneeId,
      "EXPENSE",
      body.expenseAdd.amount,
      body.expenseAdd.comment,
    );
    if (rejected) return rejected;
    if (taskAssigneeId) await syncTaskMoney(taskAssigneeId, userId, "EXPENSE");
    else await syncQuoteMoney(quoteId, userId, "EXPENSE");
  } else if (body.expenseDeleteId) {
    const result = await deleteMoneyLine(userId, body.expenseDeleteId);
    if ("error" in result && result.error) return result.error;
    if ("row" in result) await syncMoneyTarget(userId, result.row);
  } else if (taskAssigneeId && (body.expense !== undefined || body.expenseComment !== undefined)) {
    await prisma.calendarEntryAssignee.update({
      where: { id: taskAssigneeId },
      data: {
        ...(body.expense !== undefined ? { expenseAmount: body.expense } : {}),
        ...(body.expenseComment !== undefined
          ? { expenseComment: body.expenseComment.trim().slice(0, 500) }
          : {}),
      },
    });
  } else if (!taskAssigneeId && body.expense !== undefined) {
    await upsertPayeeExpense({
      quoteId,
      userId,
      kind: "COMPENSATION",
      amount: body.expense,
      name: "Расход сотрудника",
      ...(body.expenseComment !== undefined ? { comment: body.expenseComment } : {}),
    });
  }

  if (body.rentalAdd) {
    const rejected = await addMoneyLine(
      userId,
      quoteId,
      taskAssigneeId,
      "RENTAL",
      body.rentalAdd.amount,
      body.rentalAdd.comment,
    );
    if (rejected) return rejected;
    if (taskAssigneeId) await syncTaskMoney(taskAssigneeId, userId, "RENTAL");
    else await syncQuoteMoney(quoteId, userId, "RENTAL");
  } else if (body.rentalDeleteId) {
    const result = await deleteMoneyLine(userId, body.rentalDeleteId);
    if ("error" in result && result.error) return result.error;
    if ("row" in result) await syncMoneyTarget(userId, result.row);
  } else if (!taskAssigneeId && body.rental !== undefined) {
    await upsertPayeeExpense({
      quoteId,
      userId,
      kind: "RENTAL",
      amount: body.rental,
      name: "Аренда сотрудника",
      ...(body.rentalComment !== undefined ? { comment: body.rentalComment } : {}),
    });
  }
  return null;
}

function sheetWriteLocked(body: {
  employeeReport?: string;
  montageRequest?: number;
  payoutWish?: number;
  expense?: number;
  expenseComment?: string;
  expenseAdd?: unknown;
  expenseDeleteId?: string;
  rental?: number;
  rentalComment?: string;
  rentalAdd?: unknown;
  rentalDeleteId?: string;
}) {
  return (
    body.employeeReport !== undefined ||
    body.montageRequest !== undefined ||
    body.payoutWish !== undefined ||
    body.expense !== undefined ||
    body.expenseComment !== undefined ||
    body.expenseAdd !== undefined ||
    body.expenseDeleteId !== undefined ||
    body.rental !== undefined ||
    body.rentalComment !== undefined ||
    body.rentalAdd !== undefined ||
    body.rentalDeleteId !== undefined
  );
}

const patchSchema = z
  .object({
    assignmentId: z.string().min(1).optional(),
    taskAssigneeId: z.string().min(1).optional(),
    quoteId: z.string().min(1).optional(),
    seen: z.boolean().optional(),
    employeeReport: z.string().max(2000).optional(),
    montageRequest: z.number().min(0).max(10_000_000).optional(),
    payoutWish: z.number().min(0).max(10_000_000).optional(),
    rental: z.number().min(0).max(10_000_000).optional(),
    rentalComment: z.string().max(2000).optional(),
    expense: z.number().min(0).max(10_000_000).optional(),
    expenseComment: z.string().max(2000).optional(),
    expenseAdd: z
      .object({
        amount: z.number().min(0).max(10_000_000),
        comment: z.string().max(500),
      })
      .optional(),
    expenseDeleteId: z.string().min(1).optional(),
    rentalAdd: z
      .object({
        amount: z.number().min(0).max(10_000_000),
        comment: z.string().max(500),
      })
      .optional(),
    rentalDeleteId: z.string().min(1).optional(),
    freeExpenseAdd: z
      .object({
        amount: z.number().min(0).max(10_000_000),
        comment: z.string().max(500),
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      })
      .optional(),
    freeExpenseDeleteId: z.string().min(1).optional(),
    briefSeen: z.boolean().optional(),
  })
  .refine(
    (body) =>
      !body.freeExpenseAdd && !body.freeExpenseDeleteId
        ? [body.assignmentId, body.taskAssigneeId, body.quoteId].filter(Boolean)
            .length === 1
        : [body.assignmentId, body.taskAssigneeId, body.quoteId].filter(Boolean)
            .length === 0,
    { message: "Нужна смена, задача или мероприятие" },
  );

export async function PATCH(req: NextRequest) {
  try {
    const session = await requireSession();
    await ensureQuoteSchemaColumns();
    const body = patchSchema.parse(await req.json());
    if (body.freeExpenseAdd || body.freeExpenseDeleteId) {
      if (body.freeExpenseAdd) {
        const rejected = await addFreeExpense(
          session.user.id,
          body.freeExpenseAdd.amount,
          body.freeExpenseAdd.comment,
          body.freeExpenseAdd.date,
        );
        if (rejected) return rejected;
      }
      if (body.freeExpenseDeleteId) {
        const row = await prisma.timesheetExpenseEntry.findFirst({
          where: { id: body.freeExpenseDeleteId, userId: session.user.id, kind: "FREE" },
        });
        if (!row) {
          return NextResponse.json({ error: "Строка не найдена" }, { status: 404 });
        }
        await prisma.timesheetExpenseEntry.delete({ where: { id: row.id } });
      }
      return NextResponse.json({ ok: true });
    }
    if (body.taskAssigneeId) {
      const assignee = await prisma.calendarEntryAssignee.findFirst({
        where: {
          id: body.taskAssigneeId,
          userId: session.user.id,
          entry: { kind: "TASK" },
        },
        include: { entry: { select: { date: true, note: true, title: true } } },
      });
      if (!assignee) {
        return NextResponse.json({ error: "Задача не найдена" }, { status: 404 });
      }
      const periodYm = calendarDayYm(assignee.entry.date);
      if (periodYm && sheetWriteLocked(body)) {
        const closed = await prisma.timesheetMonthClose.findUnique({
          where: { userId_periodYm: { userId: session.user.id, periodYm } },
        });
        if (closed?.closedAt) {
          return NextResponse.json(
            { error: "Табель за этот месяц уже закрыт" },
            { status: 409 },
          );
        }
      }
      await prisma.calendarEntryAssignee.update({
        where: { id: assignee.id },
        data: {
          ...(body.seen ? { timesheetSeenAt: new Date() } : {}),
          ...(body.briefSeen
            ? { briefSeenHash: briefFingerprint(assignee.entry.note ?? "") }
            : {}),
          ...(body.employeeReport !== undefined
            ? { employeeReport: body.employeeReport.trim().slice(0, 2000) }
            : {}),
          ...(body.payoutWish !== undefined ? { payoutWish: body.payoutWish } : {}),
          ...(body.rental !== undefined && !body.rentalAdd
            ? { rentalAmount: body.rental }
            : {}),
          ...(body.rentalComment !== undefined && !body.rentalAdd
            ? { rentalComment: body.rentalComment.trim().slice(0, 500) }
            : {}),
        },
      });
      await recordTimesheetRead({
        userId: session.user.id,
        title: assignee.entry.title.trim() || "Задача",
        wasUnseen: !assignee.timesheetSeenAt,
        previousHash: assignee.briefSeenHash ?? "",
        brief: assignee.entry.note ?? "",
        markedSeen: Boolean(body.seen),
        markedBrief: Boolean(body.briefSeen),
      });
      const rejected = await applyMoneyOps(session.user.id, "", assignee.id, body);
      if (rejected) return rejected;
      return NextResponse.json({ ok: true });
    }
    if (body.quoteId) {
      const quote = await prisma.quote.findFirst({
        where: {
          id: body.quoteId,
          ...managedQuotesWhere(session.user),
        },
        select: {
          id: true,
          eventDate: true,
          brief: true,
          eventName: true,
          proposalNumber: true,
        },
      });
      if (!quote) {
        return NextResponse.json({ error: "Мероприятие не найдено" }, { status: 404 });
      }
      const periodYm = ymOf(quote.eventDate);
      if (periodYm && sheetWriteLocked(body)) {
        const closed = await prisma.timesheetMonthClose.findUnique({
          where: { userId_periodYm: { userId: session.user.id, periodYm } },
        });
        if (closed?.closedAt) {
          return NextResponse.json(
            { error: "Табель за этот месяц уже закрыт" },
            { status: 409 },
          );
        }
      }
      if (body.employeeReport !== undefined) {
        const note = body.employeeReport.trim().slice(0, 2000);
        await prisma.$executeRaw`
          INSERT INTO "QuoteOwnerTimesheet" ("quoteId", "userId", "note", "createdAt", "updatedAt")
          VALUES (${quote.id}, ${session.user.id}, ${note}, NOW(), NOW())
          ON CONFLICT ("quoteId", "userId")
          DO UPDATE SET "note" = EXCLUDED."note", "updatedAt" = NOW()
        `;
      }
      const previousBrief = body.briefSeen
        ? await prisma.quoteOwnerTimesheet.findUnique({
            where: {
              quoteId_userId: { quoteId: quote.id, userId: session.user.id },
            },
            select: { briefSeenHash: true },
          })
        : null;
      if (body.briefSeen) {
        const hash = briefFingerprint(quote.brief ?? "");
        await prisma.$executeRaw`
          INSERT INTO "QuoteOwnerTimesheet" ("quoteId", "userId", "note", "briefSeenHash", "createdAt", "updatedAt")
          VALUES (${quote.id}, ${session.user.id}, '', ${hash}, NOW(), NOW())
          ON CONFLICT ("quoteId", "userId")
          DO UPDATE SET "briefSeenHash" = EXCLUDED."briefSeenHash", "updatedAt" = NOW()
        `;
        await recordTimesheetRead({
          userId: session.user.id,
          title: timesheetItemTitle(quote.eventName, quote.proposalNumber),
          wasUnseen: false,
          previousHash: previousBrief?.briefSeenHash ?? "",
          brief: quote.brief ?? "",
          markedSeen: false,
          markedBrief: true,
        });
      }
      const rejected = await applyMoneyOps(session.user.id, quote.id, "", body);
      if (rejected) return rejected;
      return NextResponse.json({ ok: true });
    }
    if (!body.assignmentId) {
      return NextResponse.json({ error: "Смена не найдена" }, { status: 404 });
    }
    const row = await prisma.quoteAssignment.findFirst({
      where: { id: body.assignmentId, userId: session.user.id },
      include: {
        quote: {
          select: {
            eventDate: true,
            brief: true,
            eventName: true,
            proposalNumber: true,
          },
        },
      },
    });
    if (!row) {
      return NextResponse.json({ error: "Смена не найдена" }, { status: 404 });
    }
    const periodYm = ymOf(row.quote.eventDate);
    if (periodYm && sheetWriteLocked(body)) {
      const closed = await prisma.timesheetMonthClose.findUnique({
        where: { userId_periodYm: { userId: session.user.id, periodYm } },
      });
      if (closed?.closedAt) {
        return NextResponse.json(
          { error: "Табель за этот месяц уже закрыт" },
          { status: 409 },
        );
      }
    }
    await prisma.quoteAssignment.update({
      where: { id: row.id },
      data: {
        ...(body.seen ? { timesheetSeenAt: new Date() } : {}),
        ...(body.briefSeen
          ? { briefSeenHash: briefFingerprint(row.quote.brief ?? "") }
          : {}),
        ...(body.employeeReport !== undefined
          ? {
              employeeReport: stripMontageRequestSentence(body.employeeReport)
                .trim()
                .slice(0, 2000),
            }
          : {}),
        ...(body.montageRequest !== undefined
          ? { montageRequest: body.montageRequest }
          : {}),
      },
    });
    await recordTimesheetRead({
      userId: session.user.id,
      title: timesheetItemTitle(row.quote.eventName, row.quote.proposalNumber),
      wasUnseen: !row.timesheetSeenAt,
      previousHash: row.briefSeenHash ?? "",
      brief: row.quote.brief ?? "",
      markedSeen: Boolean(body.seen),
      markedBrief: Boolean(body.briefSeen),
    });
    const rejected = await applyMoneyOps(session.user.id, row.quoteId, "", body);
    if (rejected) return rejected;
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof Response) return e;
    console.error("PATCH /api/me/timesheet", e);
    return NextResponse.json({ error: "Не удалось сохранить табель" }, { status: 500 });
  }
}
