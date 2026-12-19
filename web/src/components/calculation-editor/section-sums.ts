import { lineCost } from "./totals";

export type SectionSumBlock = {
  id: string;
  type: string;
  zoneId: string | null;
  zoneActive: boolean;
  lineTotal: number;
};

export type SectionSumLine = {
  lineTotal: number;
  costTotal: number;
  costOverride: number | null;
  regularCostTotal?: number;
  toSub?: boolean;
  subAllocations?: Array<{ subcontractorId: string; amount: number }>;
};

/** Клиент и закуп позиций раздела — до следующего раздела. */
export function sectionSums(
  blocks: SectionSumBlock[],
  lineById: Map<string, SectionSumLine>,
  index: number,
): { client: number; cost: number } {
  const start = blocks[index];
  let client = 0;
  let cost = 0;
  if (!start) return { client, cost };

  for (let i = index + 1; i < blocks.length; i++) {
    const block = blocks[i];
    if (block.type === "SECTION") break;
    if (start.zoneId && block.zoneId && block.zoneId !== start.zoneId) break;
    if (!block.zoneActive) continue;
    if (block.type !== "ITEM" && block.type !== "KIT_HEADER") continue;

    const line = lineById.get(block.id);
    if (line) {
      client += line.lineTotal;
      cost += lineCost(line);
    } else {
      client += block.lineTotal;
    }
  }

  return { client, cost };
}
