import { normalizeOwners, type CatalogOwnerValue } from "@/lib/catalog-owner";
import { blockItemKind } from "@/lib/quote-defaults";
import {
  amountsFromOverride,
  emptyAmounts,
  ownersFromKitComponents,
  type LineCalcOverride,
  type LineOwnerInput,
} from "@/lib/quote-calculation";

type BlockLike = {
  id?: string;
  type: string;
  itemKind?: string | null;
  catalogItem?: {
    owners?: CatalogOwnerValue[] | null;
    itemKind?: string | null;
    costPrice?: number | null;
  } | null;
  kit?: {
    components: {
      catalogItem?: {
        owners?: CatalogOwnerValue[] | null;
        costPrice?: number | null;
      } | null;
    }[];
  } | null;
  [key: string]: unknown;
};

type OverrideLike = {
  blockId: string;
  mode: "SHARE" | "AMOUNT";
  ownersCustom: boolean;
  owners: CatalogOwnerValue[] | string[];
  amountShowMaster: number;
  amountDiakom: number;
  amountNeEvent: number;
  amountSub?: number | null;
  costOverride?: number | null;
  toSub?: boolean | null;
};

export type AllocationLike = {
  blockId: string;
  subcontractorId: string;
  amount: number;
};

export function ownersOnBudgetLine(
  catalogOwners: CatalogOwnerValue[] | null | undefined,
  override?: { ownersCustom?: boolean; owners?: CatalogOwnerValue[] | string[] } | null,
): CatalogOwnerValue[] {
  if (override?.ownersCustom) return normalizeOwners(override.owners as CatalogOwnerValue[]);
  return normalizeOwners(catalogOwners);
}

export { lineRecipientOwners } from "@/lib/calc-line-split";

export function catalogOwnersForBlock(b: BlockLike): CatalogOwnerValue[] {
  if (b.type === "ITEM" && b.catalogItem) {
    return (b.catalogItem.owners ?? []) as CatalogOwnerValue[];
  }
  if (b.type === "KIT_HEADER" && b.kit) {
    return ownersFromKitComponents(b.kit.components);
  }
  return [];
}

export function buildCalcLines(
  blocks: BlockLike[],
  overrides: OverrideLike[] = [],
  allocations: AllocationLike[] = [],
): LineOwnerInput[] {
  const byBlock = new Map(overrides.map((o) => [o.blockId, o]));
  const allocByBlock = new Map<string, AllocationLike[]>();
  for (const row of allocations) {
    const list = allocByBlock.get(row.blockId) ?? [];
    list.push(row);
    allocByBlock.set(row.blockId, list);
  }
  return blocks.map((b) => {
    const catalogOwners = catalogOwnersForBlock(b);
    const ov = b.id ? byBlock.get(b.id) : undefined;
    const lineAlloc = b.id ? allocByBlock.get(b.id) ?? [] : [];
    let override: LineCalcOverride | null = null;
    if (ov) {
      override = {
        mode: ov.mode,
        ownersCustom: ov.ownersCustom,
        owners: ov.owners as CatalogOwnerValue[],
        amounts: amountsFromOverride(ov),
        amountSub: Math.max(0, Number(ov.amountSub) || 0),
        costOverride:
          ov.costOverride == null ? null : Number(ov.costOverride),
        toSub: Boolean(ov.toSub),
        subAllocations: lineAlloc.map((row) => ({
          subcontractorId: row.subcontractorId,
          amount: Math.max(0, Number(row.amount) || 0),
        })),
      };
    } else if (lineAlloc.length > 0) {
      override = {
        ...defaultLineOverride(catalogOwners, 0),
        toSub: false,
        amountSub: 0,
        subAllocations: lineAlloc.map((row) => ({
          subcontractorId: row.subcontractorId,
          amount: Math.max(0, Number(row.amount) || 0),
        })),
      };
    }
    const unitCost =
      b.catalogItem?.costPrice == null
        ? null
        : Number(b.catalogItem.costPrice);
    return {
      block: {
        ...(b as LineOwnerInput["block"]),
        type: b.type as LineOwnerInput["block"]["type"],
        itemKind: blockItemKind(b),
      },
      catalogOwners,
      override,
      unitCost,
    };
  });
}

export function defaultLineOverride(
  catalogOwners: CatalogOwnerValue[],
  lineTotal: number,
): LineCalcOverride {
  const owners = catalogOwners;
  const amounts = emptyAmounts();
  if (owners.length > 0 && lineTotal > 0) {
    const part = Math.round(lineTotal / owners.length);
    let left = Math.round(lineTotal);
    owners.forEach((c, i) => {
      const v = i === owners.length - 1 ? left : part;
      amounts[c] = v;
      left -= v;
    });
  }
  return {
    mode: "SHARE",
    ownersCustom: false,
    owners,
    amounts,
    amountSub: 0,
    costOverride: null,
    toSub: false,
    subAllocations: [],
  };
}
