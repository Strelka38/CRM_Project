import { NextResponse } from "next/server";
import { roleHasPermission } from "@/lib/permission-tree";
import { requireSession } from "@/lib/session";
import { loadUserActivityBoard } from "@/lib/user-activity";

export async function GET() {
  try {
    const session = await requireSession();
    if (
      !roleHasPermission(session.user.role, "section.users", session.permissions)
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    return NextResponse.json(await loadUserActivityBoard());
  } catch (error) {
    if (error instanceof Response) return error;
    console.error("GET /api/users/activity", error);
    return NextResponse.json(
      { error: "Не удалось загрузить активность" },
      { status: 500 },
    );
  }
}
