import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { normalizeSubcontractorName } from "@/lib/calc-subcontract";
import { withQuoteSchema } from "@/lib/ensure-schema";
import {
  requireSubcontractorDirectoryAccess,
  requireSubcontractorPickerAccess,
} from "@/lib/session";

const subcontractorSelect = {
  id: true,
  name: true,
  contact: true,
  phone: true,
  comment: true,
  active: true,
  createdAt: true,
  updatedAt: true,
  _count: { select: { allocations: true } },
} as const;

async function findByName(name: string) {
  return prisma.subcontractor.findFirst({
    where: { name: { equals: name, mode: "insensitive" } },
    select: { id: true },
  });
}

export async function GET(req: NextRequest) {
  try {
    await requireSubcontractorPickerAccess();
    const q = req.nextUrl.searchParams.get("q")?.trim();
    const activeOnly = req.nextUrl.searchParams.get("active") !== "0";
    const rows = await withQuoteSchema(() =>
      prisma.subcontractor.findMany({
        where: {
          ...(activeOnly ? { active: true } : {}),
          ...(q
            ? {
                OR: [
                  { name: { contains: q, mode: "insensitive" } },
                  { contact: { contains: q, mode: "insensitive" } },
                  { phone: { contains: q, mode: "insensitive" } },
                  { comment: { contains: q, mode: "insensitive" } },
                ],
              }
            : {}),
        },
        orderBy: { name: "asc" },
        select: subcontractorSelect,
        take: 500,
      }),
    );
    return NextResponse.json(
      rows.map((row) => ({
        ...row,
        used: row._count.allocations > 0,
        allocationCount: row._count.allocations,
      })),
    );
  } catch (e) {
    if (e instanceof Response) return e;
    console.error("GET /api/subcontractors", e);
    return NextResponse.json(
      { error: "Не удалось загрузить субподрядчиков" },
      { status: 500 },
    );
  }
}

const createSchema = z.object({
  name: z.string().min(1),
  contact: z.string().optional(),
  phone: z.string().optional(),
  comment: z.string().optional(),
  active: z.boolean().optional(),
});

export async function POST(req: NextRequest) {
  try {
    await requireSubcontractorDirectoryAccess();
    const body = createSchema.parse(await req.json());
    const name = normalizeSubcontractorName(body.name);
    if (!name) {
      return NextResponse.json({ error: "Укажите название" }, { status: 400 });
    }
    const duplicate = await withQuoteSchema(() => findByName(name));
    if (duplicate) {
      return NextResponse.json(
        { error: "Субподрядчик с таким названием уже есть" },
        { status: 409 },
      );
    }
    const created = await prisma.subcontractor.create({
      data: {
        name,
        contact: body.contact?.trim() || "",
        phone: body.phone?.trim() || "",
        comment: body.comment?.trim() || "",
        active: body.active ?? true,
      },
      select: subcontractorSelect,
    });
    return NextResponse.json(
      {
        ...created,
        used: created._count.allocations > 0,
        allocationCount: created._count.allocations,
      },
      { status: 201 },
    );
  } catch (e) {
    if (e instanceof Response) return e;
    if (e instanceof z.ZodError) {
      return NextResponse.json({ error: e.flatten() }, { status: 400 });
    }
    console.error("POST /api/subcontractors", e);
    return NextResponse.json(
      { error: "Не удалось создать субподрядчика" },
      { status: 500 },
    );
  }
}

export async function DELETE() {
  try {
    await requireSubcontractorDirectoryAccess();
    return NextResponse.json(
      { error: "Удаление недоступно: используйте архив" },
      { status: 405 },
    );
  } catch (e) {
    if (e instanceof Response) return e;
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
}
