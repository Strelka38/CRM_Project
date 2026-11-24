import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/session";
import { recordTimesheetOpen } from "@/lib/user-activity";

const bodySchema = z.object({
  kind: z.literal("TIMESHEET_OPEN"),
});

export async function POST(req: NextRequest) {
  try {
    const session = await requireSession();
    bodySchema.parse(await req.json());
    await recordTimesheetOpen(session.user.id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof Response) return error;
    console.error("POST /api/me/activity", error);
    return NextResponse.json(
      { error: "Не удалось записать активность" },
      { status: 500 },
    );
  }
}
