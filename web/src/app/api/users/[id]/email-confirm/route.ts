import { NextRequest, NextResponse } from "next/server";
import { issueEmailConfirmation, requestOrigin } from "@/lib/email-confirm";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/session";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    await requireAdmin();
    const { id } = await params;
    const user = await prisma.user.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!user) {
      return NextResponse.json({ error: "Сотрудник не найден" }, { status: 404 });
    }
    const emailConfirm = await issueEmailConfirmation({
      userId: id,
      origin: requestOrigin(req),
    });
    if (emailConfirm.status === "unconfigured") {
      return NextResponse.json(
        { error: "Сначала укажите почту Google в настройках" },
        { status: 400 },
      );
    }
    if (emailConfirm.status === "failed") {
      return NextResponse.json({ error: emailConfirm.error }, { status: 400 });
    }
    return NextResponse.json({ ok: true, emailConfirm });
  } catch (e) {
    if (e instanceof Response) return e;
    return NextResponse.json({ error: "Не удалось отправить письмо" }, { status: 500 });
  }
}
