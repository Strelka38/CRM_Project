import { redirect } from "next/navigation";
import { PayoutsView } from "@/components/PayoutsView";
import { readUserFinanceGrant } from "@/lib/finance-grant";
import { prisma } from "@/lib/db";
import { isAdmin } from "@/lib/roles";
import { requireSession } from "@/lib/session";

export default async function PayoutsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; ym?: string; user?: string }>;
}) {
  const session = await requireSession();
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { canAccessPayments: true, role: true },
  });
  if (!user?.canAccessPayments) redirect("/calendar");
  const grant = await readUserFinanceGrant(session.user.id);
  const query = await searchParams;
  return (
    <PayoutsView
      canDeleteHistory={isAdmin(user.role)}
      allowedOwners={grant?.owners ?? []}
      initialTab={query.tab}
      initialYm={query.ym}
      initialUserId={query.user}
    />
  );
}
