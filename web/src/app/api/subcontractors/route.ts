import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireCalculationsAccess } from "@/lib/session";

/** Справочник субподрядчиков: список и новая запись. */
export async function GET() {
  try {
    await requireCalculationsAccess();
    const rows = await prisma.subcontractor.findMany({
      where: { active: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    });
    return NextResponse.json(rows);
  } catch (e) {
    if (e instanceof Response) return e;
    return NextResponse.json({ error: "Не удалось загрузить" }, { status: 500 });
  }
}

const createSchema = z.object({
  name: z.string().trim().min(1).max(200),
});

export async function POST(req: NextRequest) {
  try {
    await requireCalculationsAccess();
    const body = createSchema.parse(await req.json());
    const row = await prisma.subcontractor.create({
      data: { name: body.name },
      select: { id: true, name: true },
    });
    return NextResponse.json(row, { status: 201 });
  } catch (e) {
    if (e instanceof Response) return e;
    if (e instanceof z.ZodError) {
      return NextResponse.json({ error: "Укажите название" }, { status: 400 });
    }
    return NextResponse.json({ error: "Не удалось сохранить" }, { status: 500 });
  }
}
