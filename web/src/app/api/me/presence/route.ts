import { NextResponse } from "next/server";
import { requireSession } from "@/lib/session";
import { touchPresence } from "@/lib/user-activity";

export async function POST() {
  try {
    const session = await requireSession();
    await touchPresence(session.user.id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof Response) return error;
    console.error("POST /api/me/presence", error);
    return NextResponse.json(
      { error: "Не удалось отметить присутствие" },
      { status: 500 },
    );
  }
}
