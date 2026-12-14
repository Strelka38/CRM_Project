import { prisma } from "./db";
import type { StaffSessionView } from "./public-access-policy";

/** Сессия сотрудника для политики документов QR. Без id в базу не ходим. */
export async function staffSessionView(
  userId: string | null | undefined,
): Promise<StaffSessionView> {
  if (!userId) return { userId: null, active: false };
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { active: true },
  });
  return { userId, active: user?.active === true };
}
