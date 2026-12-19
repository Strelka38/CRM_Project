import { CalculationEditor } from "@/components/CalculationEditor";
import type { CalcTabId } from "@/components/CalcTabs";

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
  return (
    <CalculationEditor
      quoteId={id}
      initialTab={tab ? initialCalcTab(tab) : undefined}
    />
  );
}
