import {
  normalizeOwners,
  type CatalogOwnerValue,
} from "@/lib/catalog-owner";
import { prisma } from "@/lib/db";
import { ensureQuoteSchemaColumns } from "@/lib/ensure-schema";
import { isCalculationLifecycle } from "@/lib/lifecycle";
import type { StaffMonthBreakdown } from "@/lib/payouts";

/** Что суперадмин выдал человеку в «Оплатах» и «Калькуляциях». */
export type UserFinanceGrant = {
  canAccessPayments: boolean;
  canAccessCalculations: boolean;
  /** Пусто — все фирмы. */
  owners: CatalogOwnerValue[];
  /** Смены сотрудников: оклад, смены, монтаж, аренда. */
  staff: boolean;
  /** Агентские менеджеров. */
  managers: boolean;
};

export type PayoutViewScope = {
  owners: CatalogOwnerValue[];
  staff: boolean;
  managers: boolean;
};

export function payoutViewFromGrant(grant: UserFinanceGrant): PayoutViewScope {
  return {
    owners: grant.owners,
    staff: grant.staff,
    managers: grant.managers,
  };
}

/** Есть сужение: фирмы или выключенный вид оплаты. */
export function payoutViewRestricted(view: PayoutViewScope | null | undefined): boolean {
  if (!view) return false;
  return view.owners.length > 0 || !view.staff || !view.managers;
}

/** Пустой список фирм — без ограничения. */
export function ownersInScope(
  owners: CatalogOwnerValue[] | null | undefined,
  scope: CatalogOwnerValue[],
): boolean {
  if (scope.length === 0) return true;
  return normalizeOwners(owners).some((owner) => scope.includes(owner));
}

/**
 * Сумма строки ЗП под фильтр админа.
 * Только менеджеры — агентские. Только смены — всё, кроме агентских.
 */
export function scopedStaffAccrued(opts: {
  liveAccrued: number;
  agency: number;
  view?: PayoutViewScope | null;
}): number {
  const view = opts.view;
  const live = Math.max(0, opts.liveAccrued);
  const agency = Math.max(0, opts.agency);
  if (!view || (view.staff && view.managers)) return live;
  if (!view.staff && !view.managers) return 0;
  if (!view.staff) return Math.min(live, agency);
  return Math.max(0, live - agency);
}

export function payeeVisible(
  payee: { owners: CatalogOwnerValue[] | null | undefined; role: string },
  view: PayoutViewScope,
): boolean {
  if (!view.staff && !view.managers) return false;
  if (!ownersInScope(payee.owners, view.owners)) return false;
  const manager = payee.role === "MANAGER" || payee.role === "ADMIN";
  if (!view.staff && !manager) return false;
  return true;
}

type ScopedLive = {
  kind: string;
  userId: string | null;
  amount: number;
  owners?: CatalogOwnerValue[];
  breakdown: StaffMonthBreakdown | null;
  expenseClass?: "compensation" | "vendor";
  sourceKey: string;
};

/** Очередь оплат с учётом фирм и вида (смены / менеджеры). null — строку скрыть. */
export function scopeLiveRow<T extends ScopedLive>(
  row: T,
  view: PayoutViewScope,
  userOwners?: CatalogOwnerValue[],
): T | null {
  const owners = row.owners?.length ? row.owners : userOwners;
  if (row.kind === "STAFF_MONTH") {
    if (!ownersInScope(owners, view.owners)) return null;
    if (!view.staff && !view.managers) return null;
    const agency = row.breakdown?.agency ?? 0;
    if (!view.staff && agency <= 0) return null;
    const amount = scopedStaffAccrued({
      liveAccrued: row.amount,
      agency,
      view,
    });
    if (amount <= 0) return null;
    return { ...row, amount };
  }
  if (row.expenseClass === "compensation" && !view.staff) return null;
  if (!ownersInScope(owners, view.owners)) return null;
  return row;
}

export async function readUserFinanceGrant(
  userId: string,
): Promise<UserFinanceGrant | null> {
  await ensureQuoteSchemaColumns();
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      canAccessPayments: true,
      canAccessCalculations: true,
      financeScopeOwners: true,
      payScopeStaff: true,
      payScopeManagers: true,
    },
  });
  if (!user) return null;
  return {
    canAccessPayments: user.canAccessPayments,
    canAccessCalculations: user.canAccessCalculations,
    owners: normalizeOwners(user.financeScopeOwners as CatalogOwnerValue[]),
    staff: user.payScopeStaff,
    managers: user.payScopeManagers,
  };
}

export async function assertPayeeInViewerScope(viewerId: string, payeeId: string) {
  const grant = await readUserFinanceGrant(viewerId);
  if (!grant?.canAccessPayments) return;
  const view = payoutViewFromGrant(grant);
  if (!payoutViewRestricted(view)) return;
  const payee = await prisma.user.findUnique({
    where: { id: payeeId },
    select: { owners: true, role: true },
  });
  if (
    !payee ||
    !payeeVisible(
      { owners: payee.owners as CatalogOwnerValue[], role: payee.role },
      view,
    )
  ) {
    throw new Response(JSON.stringify({ error: "Forbidden" }), {
      status: 403,
      headers: { "Content-Type": "application/json" },
    });
  }
}

function calculationDenied(status: 403 | 404, error: string): never {
  throw new Response(JSON.stringify({ error }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function assertCalculationInScope(
  quoteId: string,
  firmScope: CatalogOwnerValue[] | null,
) {
  const scoped = Boolean(firmScope && firmScope.length);
  const quote = await prisma.quote.findUnique({
    where: { id: quoteId },
    select: { lifecycle: true, owner: { select: { owners: true } } },
  });
  if (!quote) {
    if (scoped) calculationDenied(403, "Forbidden");
    return;
  }
  const owners = (quote.owner.owners ?? []) as CatalogOwnerValue[];
  if (firmScope && firmScope.length && !ownersInScope(owners, firmScope)) {
    calculationDenied(403, "Forbidden");
  }
  if (!isCalculationLifecycle(quote.lifecycle)) {
    calculationDenied(404, "Not found");
  }
}
