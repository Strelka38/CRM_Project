import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { parseEventDate } from "@/lib/dates";
import {
  payoutViewFromGrant,
  payoutViewRestricted,
  readUserFinanceGrant,
  ownersInScope,
} from "@/lib/finance-grant";
import { formatYearMonthLabel, parseYearMonth } from "@/lib/period";
import { staffDisplayName, staffMonthSourceKey } from "@/lib/payouts";
import type { CatalogOwnerValue } from "@/lib/catalog-owner";
import {
  buildPayoutBoard,
  ensurePayoutsSchemaOnce,
  issueCompensation,
  setPayoutsPaid,
  updateLedgerAmount,
  unpayPayouts,
  voidPayouts,
} from "@/lib/payouts-server";
import { isAdmin } from "@/lib/roles";
import { requirePaymentsAccess } from "@/lib/session";

function visiblePayoutKeys(
  board: Awaited<ReturnType<typeof buildPayoutBoard>>,
): Set<string> {
  const keys = new Set<string>();
  for (const row of board.queue) keys.add(row.sourceKey);
  for (const row of board.history) keys.add(row.sourceKey);
  for (const row of board.ledger) keys.add(row.sourceKey);
  for (const row of board.compensationQueue) keys.add(row.sourceKey);
  for (const row of board.desk) {
    keys.add(staffMonthSourceKey(row.userId, row.periodYm));
  }
  return keys;
}

export async function GET(req: NextRequest) {
  try {
    const session = await requirePaymentsAccess();
    await ensurePayoutsSchemaOnce();
    const grant = await readUserFinanceGrant(session.user.id);
    const view = grant ? payoutViewFromGrant(grant) : undefined;
    const userId = req.nextUrl.searchParams.get("userId") || "";
    const ym = req.nextUrl.searchParams.get("ym") || "";
    const [board, eventQuotes] = await Promise.all([
      buildPayoutBoard({
        userId: userId || undefined,
        ym: ym || undefined,
        view,
      }),
      prisma.quote.findMany({
        where: { lifecycle: { in: ["CONFIRMED", "COMPLETED"] } },
        orderBy: [{ eventDate: "desc" }, { updatedAt: "desc" }],
        select: {
          id: true,
          proposalNumber: true,
          eventName: true,
          client: true,
          date: true,
          eventDate: true,
          lifecycle: true,
          paid: true,
          invoiceSent: true,
          paymentComment: true,
          owner: {
            select: {
              name: true,
              firstName: true,
              lastName: true,
              patronymic: true,
              owners: true,
            },
          },
        },
      }),
    ]);
    const shown = parseYearMonth(board.deskYm);
    return NextResponse.json({
      previousYm: board.previousYm,
      previousLabel: formatYearMonthLabel(parseYearMonth(board.previousYm)),
      ym: board.deskYm,
      label: formatYearMonthLabel(shown),
      desk: board.desk,
      compensation: board.compensationQueue,
      compensationTotal: board.compensationTotal,
      ledger: board.ledger,
      queue: {
        staff: board.staffQueue,
        freelancers: board.freelancerQueue,
        expenses: board.expenseQueue,
        staffTotal: board.staffTotal,
        freelancerTotal: board.freelancerTotal,
        expenseTotal: board.expenseTotal,
        total: board.total,
      },
      history: board.history,
      historyTotal: board.historyTotal,
      events: eventQuotes.filter((quote) =>
        ownersInScope(quote.owner.owners as CatalogOwnerValue[], view?.owners ?? []),
      ).map((quote) => ({
        id: quote.id,
        proposalNumber: quote.proposalNumber,
        eventName: quote.eventName,
        client: quote.client,
        date: quote.date,
        eventDate: (quote.eventDate ?? parseEventDate(quote.date))?.toISOString() ?? null,
        lifecycle: quote.lifecycle,
        paid: quote.paid,
        invoiceSent: quote.invoiceSent,
        paymentComment: quote.paymentComment,
        managerName: staffDisplayName(quote.owner),
      })),
    });
  } catch (e) {
    if (e instanceof Response) return e;
    console.error("GET /api/payouts", e);
    return NextResponse.json(
      { error: "Не удалось загрузить оплаты" },
      { status: 500 },
    );
  }
}

const patchSchema = z
  .object({
    sourceKeys: z.array(z.string().min(1)).max(200).optional(),
    paid: z.boolean().optional(),
    issuedAmount: z.number().min(0).optional(),
    amount: z.number().min(0).optional(),
    compensationId: z.string().min(1).optional(),
    void: z.literal(true).optional(),
    unpay: z.literal(true).optional(),
  })
  .refine(
    (body) =>
      Boolean(body.compensationId) ||
      (body.amount != null && body.sourceKeys?.length === 1) ||
      (body.void === true && (body.sourceKeys?.length ?? 0) > 0) ||
      (body.unpay === true && (body.sourceKeys?.length ?? 0) > 0) ||
      (typeof body.paid === "boolean" && (body.sourceKeys?.length ?? 0) > 0),
    { message: "Нет полей" },
  );

export async function PATCH(req: NextRequest) {
  try {
    const session = await requirePaymentsAccess();
    await ensurePayoutsSchemaOnce();
    const body = patchSchema.parse(await req.json());
    const grant = await readUserFinanceGrant(session.user.id);
    const view = grant ? payoutViewFromGrant(grant) : undefined;
    if (view && payoutViewRestricted(view)) {
      const board = await buildPayoutBoard({ view });
      const allowed = visiblePayoutKeys(board);
      const keys = body.sourceKeys ?? [];
      const compensationKey = body.compensationId
        ? `compensation:${body.compensationId}`
        : "";
      if (
        (compensationKey && !allowed.has(compensationKey)) ||
        keys.some((key) => !allowed.has(key))
      ) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    }
    if (body.compensationId) {
      const result = await issueCompensation({
        expenseId: body.compensationId,
        actorId: session.user.id,
      });
      return NextResponse.json(result, { status: result.ok ? 200 : 400 });
    }
    if (body.amount != null && body.sourceKeys?.length === 1) {
      const result = await updateLedgerAmount({
        sourceKey: body.sourceKeys[0],
        amount: body.amount,
      });
      return NextResponse.json(result, { status: result.ok ? 200 : 400 });
    }
    if (body.void) {
      if (!isAdmin(session.user.role)) {
        return NextResponse.json(
          { error: "Удалять оплаты может только администратор" },
          { status: 403 },
        );
      }
      const results = await voidPayouts({ sourceKeys: body.sourceKeys ?? [] });
      const failed = results.filter((r) => !r.ok);
      return NextResponse.json({
        ok: failed.length === 0,
        results,
        error: failed[0]?.error,
      });
    }
    if (body.unpay) {
      if (!isAdmin(session.user.role)) {
        return NextResponse.json(
          { error: "Отменять оплаты может только администратор" },
          { status: 403 },
        );
      }
      const results = await unpayPayouts({ sourceKeys: body.sourceKeys ?? [] });
      const failed = results.filter((r) => !r.ok);
      return NextResponse.json({
        ok: failed.length === 0,
        results,
        error: failed[0]?.error,
      });
    }
    const results = await setPayoutsPaid({
      sourceKeys: body.sourceKeys ?? [],
      paid: body.paid === true,
      actorId: session.user.id,
      issuedAmount: body.issuedAmount,
    });
    const failed = results.filter((r) => !r.ok);
    return NextResponse.json({
      ok: failed.length === 0,
      results,
      error: failed[0]?.error,
    });
  } catch (e) {
    if (e instanceof Response) return e;
    if (e instanceof z.ZodError) {
      return NextResponse.json({ error: e.flatten() }, { status: 400 });
    }
    console.error("PATCH /api/payouts", e);
    return NextResponse.json(
      { error: "Не удалось сохранить оплаты" },
      { status: 500 },
    );
  }
}
