import { prisma } from "@/lib/db";
import { ensureQuoteSchemaColumns } from "@/lib/ensure-schema";

/** Личные доступы: оплаты и калькуляции. Не любая роль «админ». */
export async function isSuperAdmin(userId: string): Promise<boolean> {
  await ensureQuoteSchemaColumns();
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { superAdmin: true, role: true, active: true },
  });
  return Boolean(user?.superAdmin && user.role === "ADMIN" && user.active);
}
