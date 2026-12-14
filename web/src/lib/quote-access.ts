import { prisma } from "@/lib/db";
import { quoteDetailReadable } from "@/lib/quote-access-policy";
import { canSeeAllEvents, type RolePermissionOverrides } from "@/lib/roles";

export async function getAccessibleQuote(
  id: string,
  userId: string,
  role: string,
  overrides?: RolePermissionOverrides,
) {
  const quote = await prisma.quote.findUnique({
    where: { id },
    include: {
      zones: { orderBy: { sortOrder: "asc" } },
      blocks: {
        orderBy: { sortOrder: "asc" },
        include: {
          catalogItem: { select: { id: true, itemKind: true } },
        },
      },
      owner: { select: { id: true, name: true, email: true } },
      clientRef: {
        select: {
          id: true,
          companyName: true,
          contactName: true,
          phone: true,
          email: true,
          inn: true,
          legalAddress: true,
          legalDetails: true,
        },
      },
    },
  });
  if (!quote) return null;
  let assigned = false;
  if (!canSeeAllEvents(role, overrides)) {
    const row = await prisma.quoteAssignment.findFirst({
      where: { quoteId: id, userId },
      select: { id: true },
    });
    assigned = Boolean(row);
  }
  if (!quoteDetailReadable(role, { exists: true, assigned }, overrides)) {
    return null;
  }
  return quote;
}

/**
 * Карточка проекта, спецификация, вложения, чат.
 * Не путать с обзорной сеткой календаря: туда смета попадает отдельным списком.
 */
export async function canAccessQuote(
  id: string,
  userId: string,
  role: string,
  overrides?: RolePermissionOverrides,
): Promise<boolean> {
  const seeAll = canSeeAllEvents(role, overrides);
  const quote = await prisma.quote.findFirst({
    where: {
      id,
      ...(seeAll ? {} : { assignments: { some: { userId } } }),
    },
    select: { id: true },
  });
  return quoteDetailReadable(
    role,
    { exists: Boolean(quote), assigned: !seeAll && Boolean(quote) },
    overrides,
  );
}

/** Ensure quote has at least one zone; return it. */
export async function ensureDefaultZone(quoteId: string) {
  const existing = await prisma.quoteZone.findFirst({
    where: { quoteId },
    orderBy: { sortOrder: "asc" },
  });
  if (existing) return existing;
  return prisma.quoteZone.create({
    data: { quoteId, name: "Основное", sortOrder: 0 },
  });
}
