import {
  CATALOG_OWNERS,
  emptyOwnerAmounts,
  normalizeOwners,
  type CatalogOwnerValue,
} from "@/lib/catalog-owner";

type LineAmountSplit = Record<CatalogOwnerValue, number>;

export type LineRecipientSplit = {
  companies: LineAmountSplit;
  sub: number;
  unassigned: number;
};

function emptySplit(): LineRecipientSplit {
  return { companies: emptyOwnerAmounts(), sub: 0, unassigned: 0 };
}

/**
 * Фирмы-получатели строки. ownersCustom=true — только явный список,
 * даже пустой: каталог не подставляем.
 */
export function lineRecipientOwners(input: {
  ownersCustom?: boolean | null;
  owners?: CatalogOwnerValue[] | null;
  catalogOwners?: CatalogOwnerValue[] | null;
}): CatalogOwnerValue[] {
  if (input.ownersCustom) return normalizeOwners(input.owners);
  const owners = normalizeOwners(input.owners);
  if (owners.length > 0) return owners;
  return normalizeOwners(input.catalogOwners);
}

/** Получатели долевой строки: фирмы и, если включён, Суб. */
export function shareRecipientCount(
  owners: CatalogOwnerValue[],
  toSub: boolean,
): number {
  return normalizeOwners(owners).length + (toSub ? 1 : 0);
}

/** Скидка КП режет доход один раз: payable / subtotal. Расход не трогает. */
export function calcDiscountScale(subtotal: number, payable: number): number {
  const base = Math.max(0, Number(subtotal) || 0);
  if (base <= 0) return 1;
  return Math.max(0, Number(payable) || 0) / base;
}

export function discountedIncome(amount: number, scale: number): number {
  const ratio = Number.isFinite(scale) ? scale : 1;
  return Math.round(Math.max(0, Number(amount) || 0) * ratio);
}

/**
 * Раскладка суммы строки по фирмам и Суб.
 * Доли: поровну между выбранными фирмами и Суб.
 * Суммы: натуральные суммы фирм и отдельное поле Суб.; остаток не назначен.
 */
export function splitLineRecipients(input: {
  lineTotal: number;
  mode: "SHARE" | "AMOUNT";
  owners: CatalogOwnerValue[];
  amounts: LineAmountSplit;
  toSub?: boolean | null;
  amountSub?: number | null;
}): LineRecipientSplit {
  const lineTotal = Math.max(0, Number(input.lineTotal) || 0);
  const toSub = Boolean(input.toSub);
  const out = emptySplit();
  if (lineTotal <= 0) return out;

  if (input.mode === "AMOUNT") {
    let assigned = 0;
    for (const company of CATALOG_OWNERS.map((o) => o.value)) {
      const part = Math.max(0, Number(input.amounts[company]) || 0);
      out.companies[company] = part;
      assigned += part;
    }
    if (toSub) {
      out.sub = Math.max(0, Number(input.amountSub) || 0);
      assigned += out.sub;
    }
    out.unassigned = Math.max(0, lineTotal - assigned);
    return out;
  }

  const owners = normalizeOwners(input.owners);
  const count = owners.length + (toSub ? 1 : 0);
  if (count === 0) {
    out.unassigned = lineTotal;
    return out;
  }
  const part = lineTotal / count;
  for (const company of owners) {
    out.companies[company] = part;
  }
  if (toSub) out.sub = part;
  return out;
}

/** Целые суммы поровну; остаток рубля — последнему получателю, Суб. после фирм. */
export function seedRecipientAmounts(
  owners: CatalogOwnerValue[],
  lineTotal: number,
  toSub: boolean,
): { amounts: LineAmountSplit; amountSub: number } {
  const amounts = emptyOwnerAmounts();
  const list = normalizeOwners(owners);
  const total = Math.round(Math.max(0, Number(lineTotal) || 0));
  const count = list.length + (toSub ? 1 : 0);
  if (count === 0 || total <= 0) return { amounts, amountSub: 0 };
  const base = Math.floor(total / count);
  let left = total;
  list.forEach((company, index) => {
    const lastCompany = index === list.length - 1 && !toSub;
    const value = lastCompany ? left : base;
    amounts[company] = value;
    left -= value;
  });
  return { amounts, amountSub: toSub ? left : 0 };
}

/** Доход строки для колонки: без Суб. — вся сумма, с Суб. — доля Суб. */
export function lineDisplayIncome(input: {
  lineTotal: number;
  mode: "SHARE" | "AMOUNT";
  owners: CatalogOwnerValue[];
  amounts: LineAmountSplit;
  toSub?: boolean | null;
  amountSub?: number | null;
}): number {
  const split = splitLineRecipients(input);
  if (input.toSub) return split.sub;
  return Math.max(0, Number(input.lineTotal) || 0) - split.unassigned;
}
