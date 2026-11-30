import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  PayoutEventsError,
  assignPayoutEventSlot,
  buildPayoutEventsLedger,
  createPayoutEventSlot,
  updatePayoutEventShift,
} from "@/lib/payouts-events-server";
import { rosterErrorStatus } from "@/lib/roster-server";
import { canManageAssignments } from "@/lib/roles";
import { requirePaymentsAccess } from "@/lib/session";
import { catalogOwnerZod } from "@/lib/zod-enums";

function failure(e: unknown, fallback: string) {
  if (e instanceof Response) return e;
  if (e instanceof z.ZodError) {
    return NextResponse.json({ error: e.flatten() }, { status: 400 });
  }
  if (e instanceof PayoutEventsError) {
    return NextResponse.json({ error: e.message }, { status: e.status });
  }
  if (e instanceof Error) {
    const { status, error } = rosterErrorStatus(e);
    return NextResponse.json({ error }, { status });
  }
  console.error(fallback, e);
  return NextResponse.json({ error: fallback }, { status: 500 });
}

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
    return failure(e, "Не удалось сохранить смену");
  }
}

const slotRefSchema = z.object({
  source: z.literal("quote"),
  quoteId: z.string().min(1),
  assignmentIds: z.array(z.string().min(1)).max(50),
  userId: z.string().min(1).nullable(),
  entryRole: z.enum(["vacant", "assignee"]),
  dayIndexStart: z.number().int().min(1).nullable(),
  dayIndexEnd: z.number().int().min(1).nullable(),
  eventDays: z.number().int().min(1),
  mountDuty: z.enum(["mount", "demount"]).nullable(),
});

const postSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("assign"),
    slot: slotRefSchema,
    person: z.object({
      kind: z.enum(["staff", "freelancer"]),
      id: z.string().min(1),
    }),
    forcePast: z.boolean().optional(),
  }),
  z.object({
    action: z.literal("slot"),
    quoteId: z.string().min(1),
    kind: z.enum(["EVENT", "MOUNT"]),
    specialtyId: z.string().min(1).nullable().optional(),
    dayIndex: z.number().int().min(1).nullable().optional(),
    duty: z.enum(["mount", "demount", "both"]).optional(),
    owners: z.array(catalogOwnerZod).max(3),
  }),
]);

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
    return failure(e, "Не удалось изменить слот");
  }
}
