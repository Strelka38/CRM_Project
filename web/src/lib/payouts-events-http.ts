import { NextResponse } from "next/server";
import { z } from "zod";
import { PayoutEventsError } from "@/lib/payouts-events-server";
import { rosterErrorStatus } from "@/lib/roster-server";
import { catalogOwnerZod } from "@/lib/zod-enums";

/** Ответ на ошибку реестра: валидация, свои ошибки, ошибки сроста. */
export function ledgerFailure(e: unknown, fallback: string) {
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


export const slotRefSchema = z.object({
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

export const postSchema = z.discriminatedUnion("action", [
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

