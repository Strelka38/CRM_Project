import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  normalizeOwners,
  type CatalogOwnerValue,
} from "@/lib/catalog-owner";
import { prisma } from "@/lib/db";
import { requireSuperAdmin } from "@/lib/session";
import { catalogOwnerZod } from "@/lib/zod-enums";

export async function GET() {
  try {
    await requireSuperAdmin();
    const users = await prisma.user.findMany({
      orderBy: [{ active: "desc" }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        active: true,
        canAccessPayments: true,
        canAccessCalculations: true,
        financeScopeOwners: true,
        payScopeStaff: true,
        payScopeManagers: true,
      },
    });
    return NextResponse.json({
      users: users.map((user) => ({
        ...user,
        financeScopeOwners: normalizeOwners(
          user.financeScopeOwners as CatalogOwnerValue[],
        ),
      })),
    });
  } catch (e) {
    if (e instanceof Response) return e;
    console.error("GET /api/settings/personal-access", e);
    return NextResponse.json(
      { error: "Не удалось загрузить доступы" },
      { status: 500 },
    );
  }
}

const patchSchema = z.object({
  userId: z.string().min(1),
  canAccessPayments: z.boolean(),
  canAccessCalculations: z.boolean(),
  financeScopeOwners: z.array(catalogOwnerZod).max(3),
  payScopeStaff: z.boolean(),
  payScopeManagers: z.boolean(),
});

export async function PATCH(req: NextRequest) {
  try {
    await requireSuperAdmin();
    const body = patchSchema.parse(await req.json());
    const existing = await prisma.user.findUnique({
      where: { id: body.userId },
      select: { id: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "Сотрудник не найден" }, { status: 404 });
    }
    const user = await prisma.user.update({
      where: { id: body.userId },
      data: {
        canAccessPayments: body.canAccessPayments,
        canAccessCalculations: body.canAccessCalculations,
        financeScopeOwners: normalizeOwners(body.financeScopeOwners),
        payScopeStaff: body.payScopeStaff,
        payScopeManagers: body.payScopeManagers,
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        active: true,
        canAccessPayments: true,
        canAccessCalculations: true,
        financeScopeOwners: true,
        payScopeStaff: true,
        payScopeManagers: true,
      },
    });
    return NextResponse.json({
      user: {
        ...user,
        financeScopeOwners: normalizeOwners(
          user.financeScopeOwners as CatalogOwnerValue[],
        ),
      },
    });
  } catch (e) {
    if (e instanceof Response) return e;
    if (e instanceof z.ZodError) {
      return NextResponse.json({ error: "Проверьте поля доступа" }, { status: 400 });
    }
    console.error("PATCH /api/settings/personal-access", e);
    return NextResponse.json({ error: "Не удалось сохранить" }, { status: 500 });
  }
}
