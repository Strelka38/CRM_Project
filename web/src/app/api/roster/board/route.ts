import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  ROSTER_SCOPE,
  assignPayoutEventSlot,
  buildPayoutEventsLedger,
  createPayoutEventSlot,
} from "@/lib/payouts-events-server";
import { ledgerFailure, postSchema, slotRefSchema } from "@/lib/payouts-events-http";
import { applyRosterUnassign } from "@/lib/roster-server";
import { requireAssignmentManager } from "@/lib/session";

/** Срост сеткой: мероприятия × дни, люди в слотах, без сумм. */
export async function GET(req: NextRequest) {
  try {
    const session = await requireAssignmentManager();
    const board = await buildPayoutEventsLedger({
      viewer: { id: session.user.id, role: session.user.role },
      ym: req.nextUrl.searchParams.get("ym") || "",
      canAssign: true,
      mode: "roster",
    });
    return NextResponse.json(board);
  } catch (e) {
    return ledgerFailure(e, "Не удалось загрузить срост");
  }
}

const rosterPostSchema = z.union([
  postSchema,
  z.object({
    action: z.literal("unassign"),
    slot: slotRefSchema,
    forcePast: z.boolean().optional(),
  }),
]);

export async function POST(req: NextRequest) {
  try {
    const session = await requireAssignmentManager();
    const viewer = { id: session.user.id, role: session.user.role };
    const body = rosterPostSchema.parse(await req.json());
    if (body.action === "unassign") {
      await applyRosterUnassign(body.slot, Boolean(body.forcePast));
      return NextResponse.json({ ok: true });
    }
    if (body.action === "assign") {
      await assignPayoutEventSlot({
        viewer,
        slot: body.slot,
        person: body.person,
        forcePast: Boolean(body.forcePast),
        scope: ROSTER_SCOPE,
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
      scope: ROSTER_SCOPE,
    });
    return NextResponse.json({ ok: true, id: created.id }, { status: 201 });
  } catch (e) {
    return ledgerFailure(e, "Не удалось изменить срост");
  }
}
