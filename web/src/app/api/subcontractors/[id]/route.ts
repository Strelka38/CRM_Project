import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { normalizeSubcontractorName } from "@/lib/calc-subcontract";
import { withQuoteSchema } from "@/lib/ensure-schema";
import { requireSubcontractorDirectoryAccess } from "@/lib/session";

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

function blankToUndef(value: unknown) {
  if (typeof value !== "string") return value;
  const t = value.trim();
  return t.length > 0 ? t : undefined;
}

const patchSchema = z.object({
  name: z.preprocess(blankToUndef, z.string().min(1).optional()),
  contact: z.string().optional(),
  phone: z.string().optional(),
  comment: z.string().optional(),
  active: z.boolean().optional(),
});

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    await requireSubcontractorDirectoryAccess();
    const { id } = await params;
    const row = await withQuoteSchema(() =>
      prisma.subcontractor.findUnique({
        where: { id },
        select: subcontractorSelect,
      }),
    );
    if (!row) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    return NextResponse.json({
      ...row,
      used: row._count.allocations > 0,
      allocationCount: row._count.allocations,
    });
  } catch (e) {
    if (e instanceof Response) return e;
    console.error("GET /api/subcontractors/[id]", e);
    return NextResponse.json(
      { error: "Не удалось загрузить субподрядчика" },
      { status: 500 },
    );
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    await requireSubcontractorDirectoryAccess();
    const { id } = await params;
    const body = patchSchema.parse(await req.json());
    const existing = await withQuoteSchema(() =>
      prisma.subcontractor.findUnique({
        where: { id },
        select: { id: true, name: true },
      }),
    );
    if (!existing) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const data: {
      name?: string;
      contact?: string;
      phone?: string;
      comment?: string;
      active?: boolean;
    } = {};
    if (body.name !== undefined) {
      const name = normalizeSubcontractorName(body.name);
      if (!name) {
        return NextResponse.json({ error: "Укажите название" }, { status: 400 });
      }
      const duplicate = await prisma.subcontractor.findFirst({
        where: {
          name: { equals: name, mode: "insensitive" },
          NOT: { id },
        },
        select: { id: true },
      });
      if (duplicate) {
        return NextResponse.json(
          { error: "Субподрядчик с таким названием уже есть" },
          { status: 409 },
        );
      }
      data.name = name;
    }
    if (body.contact !== undefined) data.contact = body.contact.trim();
    if (body.phone !== undefined) data.phone = body.phone.trim();
    if (body.comment !== undefined) data.comment = body.comment.trim();
    if (body.active !== undefined) data.active = body.active;

    const updated = await prisma.subcontractor.update({
      where: { id },
      data,
      select: subcontractorSelect,
    });
    return NextResponse.json({
      ...updated,
      used: updated._count.allocations > 0,
      allocationCount: updated._count.allocations,
    });
  } catch (e) {
    if (e instanceof Response) return e;
    if (e instanceof z.ZodError) {
      return NextResponse.json({ error: e.flatten() }, { status: 400 });
    }
    console.error("PATCH /api/subcontractors/[id]", e);
    return NextResponse.json(
      { error: "Не удалось сохранить субподрядчика" },
      { status: 500 },
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    await requireSubcontractorDirectoryAccess();
    const { id } = await params;
    const existing = await withQuoteSchema(() =>
      prisma.subcontractor.findUnique({
        where: { id },
        select: {
          id: true,
          _count: { select: { allocations: true } },
        },
      }),
    );
    if (!existing) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    if (existing._count.allocations > 0) {
      return NextResponse.json(
        { error: "Субподрядчик используется в калькуляциях — можно только архивировать" },
        { status: 409 },
      );
    }
    return NextResponse.json(
      { error: "Удаление недоступно: используйте архив" },
      { status: 405 },
    );
  } catch (e) {
    if (e instanceof Response) return e;
    console.error("DELETE /api/subcontractors/[id]", e);
    return NextResponse.json(
      { error: "Не удалось изменить субподрядчика" },
      { status: 500 },
    );
  }
}
