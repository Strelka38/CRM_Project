import { CalculationsView } from "@/components/CalculationsView";
import { readUserFinanceGrant } from "@/lib/finance-grant";
import { requireSession } from "@/lib/session";

export default async function CalculationsPage() {
  const session = await requireSession();
  const grant = await readUserFinanceGrant(session.user.id);
  return (
    <CalculationsView
      initialManagerId={grant?.canAccessCalculations ? "" : "mine"}
    />
  );
}
