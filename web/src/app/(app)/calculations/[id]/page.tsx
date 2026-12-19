import { CalculationEditor } from "@/components/CalculationEditor";
import type { CalcTabId } from "@/components/CalcTabs";
import { auth } from "@/lib/auth";
import { roleHasPermission } from "@/lib/permission-tree";
import { getRolePermissionOverrides } from "@/lib/role-permissions";

function initialCalcTab(tab: string | undefined): CalcTabId {
  if (tab === "staff" || tab === "stats" || tab === "estimate" || tab === "expenses")
    return tab;
  return "estimate";
}

export default async function CalculationDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const { id } = await params;
  const { tab } = await searchParams;
  const session = await auth();
  const overrides = await getRolePermissionOverrides();
  const canManageSubcontractorDirectory = roleHasPermission(
    session?.user?.role,
    "section.subcontractors",
    overrides,
  );
  return (
    <CalculationEditor
      quoteId={id}
      initialTab={tab ? initialCalcTab(tab) : undefined}
      canManageSubcontractorDirectory={canManageSubcontractorDirectory}
    />
  );
}
