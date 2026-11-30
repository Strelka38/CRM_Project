import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  assignPayoutEventSlot,
  buildPayoutEventsLedger,
  createPayoutEventSlot,
  updatePayoutEventShift,
} from "@/lib/payouts-events-server";
import { canManageAssignments } from "@/lib/roles";
import { requirePaymentsAccess } from "@/lib/session";
import { ledgerFailure, postSchema } from "@/lib/payouts-events-http";

export async function GET(req: NextRequest) {
  try {
    const session = await requirePaymentsAccess();
    const ledger = await buildPayoutEventsLedger({
      viewer: { id: session.user.id, role: session.user.role },
      ym: req.nextUrl.searchParams.get("ym") || "",
      canAssign: canManageAssignments(session.user.role, session.permissions),
    });
    return NextResponse.json(ledger);
  } catch (e) {
    if (e instanceof Response) return e;
    console.error("GET /api/payouts/events", e);
    return NextResponse.json(
      { error: "Не удалось загрузить мероприятия" },
      { status: 500 },
    );
  }
}

const money = z.number().min(0).max(100_000_000);

const patchSchema = z.object({
  assignmentId: z.string().min(1),
  rateOverride: money.nullable().optional(),
  payCoef: z.number().positive().max(20).nullable().optional(),
  bonus: money.optional(),
  montageAmount: money.optional(),
  demontageAmount: money.optional(),
  fuelAmount: money.optional(),
});

export async function PATCH(req: NextRequest) {
  try {
    const session = await requirePaymentsAccess();
    const { assignmentId, ...patch } = patchSchema.parse(await req.json());
    const pay = await updatePayoutEventShift({
      viewer: { id: session.user.id, role: session.user.role },
      assignmentId,
      patch,
    });
    return NextResponse.json({ ok: true, pay });
  } catch (e) {
    return ledgerFailure(e, "Не удалось сохранить смену");
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await requirePaymentsAccess();
    if (!canManageAssignments(session.user.role, session.permissions)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const viewer = { id: session.user.id, role: session.user.role };
    const body = postSchema.parse(await req.json());
    if (body.action === "assign") {
      await assignPayoutEventSlot({
        viewer,
        slot: body.slot,
        person: body.person,
        forcePast: Boolean(body.forcePast),
      });
      return NextResponse.json({ ok: true });
    }
    const created = await createPayoutEventSlot({
      viewer,
      quoteId: body.quoteId,
      kind: body.kind,
      specialtyId: body.specialtyId,
      dayIndex: body.dayIndex,
      duty: body.duty,
      owners: body.owners,
    });
    return NextResponse.json({ ok: true, id: created.id }, { status: 201 });
  } catch (e) {
    return ledgerFailure(e, "Не удалось изменить слот");
  }
}
