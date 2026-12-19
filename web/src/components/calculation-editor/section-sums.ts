import { lineCost, lineIncome } from "./totals";
import type { LineAmountSplit } from "@/lib/quote-calculation";
import type { CatalogOwnerValue } from "@/lib/catalog-owner";

export type SectionSumBlock = {
  id: string;
  type: string;
  zoneId: string | null;
  zoneActive: boolean;
  lineTotal: number;
};

export type SectionSumLine = {
  lineTotal: number;
  mode: "SHARE" | "AMOUNT";
  owners: CatalogOwnerValue[];
  catalogOwners: CatalogOwnerValue[];
  amounts: LineAmountSplit;
  toSub?: boolean;
  amountSub?: number;
  subAllocations?: Array<{ subcontractorId: string; amount: number }>;
};

/** Сумма, доход и фактический субподряд позиций раздела — до следующего раздела. */
export function sectionSums(
  blocks: SectionSumBlock[],
  lineById: Map<string, SectionSumLine>,
  index: number,
): { client: number; income: number; cost: number } {
  const start = blocks[index];
  let client = 0;
  let income = 0;
  let cost = 0;
  if (!start) return { client, income, cost };

  for (let i = index + 1; i < blocks.length; i++) {
    const block = blocks[i];
    if (block.type === "SECTION") break;
    if (start.zoneId && block.zoneId && block.zoneId !== start.zoneId) break;
    if (!block.zoneActive) continue;
    if (block.type !== "ITEM" && block.type !== "KIT_HEADER") continue;

    const line = lineById.get(block.id);
    if (line) {
      client += line.lineTotal;
      income += lineIncome(line);
      cost += lineCost(line);
    } else {
      client += block.lineTotal;
      income += block.lineTotal;
    }
  }

  return { client, income, cost };
}
