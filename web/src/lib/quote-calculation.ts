import type { CatalogOwner, CalcLineMode } from "@prisma/client";
import {
  CATALOG_OWNERS,
  emptyOwnerAmounts,
  normalizeOwners,
  type CatalogOwnerValue,
} from "@/lib/catalog-owner";
import { splitLineRecipients } from "@/lib/calc-line-split";
import { assignedAllocationSum, type SubAllocation } from "@/lib/calc-subcontract";
import { DEFAULT_CASHLESS_PERCENT } from "@/lib/pricing";
import { sheetPricedBlock, type QuoteBlockInput } from "@/lib/quote-calc";
import {
  zoneDurationDays,
  type ZoneWorkingDays,
} from "@/lib/quote-assignment-days";

export type LineAmountSplit = Record<CatalogOwnerValue, number>;

export type CalcExpenseInput = {
  id?: string;
  name: string;
  amount: number;
  mode?: CalcLineMode | "SHARE" | "AMOUNT";
  /** @deprecated use owners */
  company?: CatalogOwnerValue | CatalogOwner | null;
  owners?: CatalogOwnerValue[] | CatalogOwner[];
  amounts?: LineAmountSplit;
  sortOrder?: number;
  /** Оплата фрилансера: в карточке фирмы отдельно от прочих расходов. */
  freelance?: boolean;
};

export type CalcShareInput = {
  company: CatalogOwnerValue | CatalogOwner;
  percent: number;
};

export type LineCalcOverride = {
  mode: CalcLineMode | "SHARE" | "AMOUNT";
  ownersCustom: boolean;
  owners: CatalogOwnerValue[];
  amounts: LineAmountSplit;
  /** Устаревшая ручная себестоимость. В расчёте калькуляции не используется. */
  costOverride?: number | null;
  /** Суб. — ещё один получатель строки, не фирма справочника. */
  toSub?: boolean;
  /** Сумма Суб. в режиме «Суммы». */
  amountSub?: number | null;
  subAllocations?: SubAllocation[];
};

export type LineOwnerInput = {
  block: QuoteBlockInput;
  /** Catalog / kit default owners. */
  catalogOwners: CatalogOwnerValue[];
  override?: LineCalcOverride | null;
  /** CatalogItem.costPrice. В калькуляции не участвует. */
  unitCost?: number | null;
};

export type CompanyBreakdown = {
  company: CatalogOwnerValue;
  label: string;
  short: string;
  /** Auto-computed share from item owners (0–100). */
  autoPercent: number;
  /** Effective share used for settlement (auto or custom). */
  percent: number;
  /** Доход фирмы: доля клиентской суммы строки. */
  revenue: number;
  /** Устарело: себестоимость в калькуляции не считается. Всегда 0. */
  cogs: number;
  /** Прочие расходы и оплаты фрилансеров вместе. Нетто минусует всю сумму. */
  expenses: number;
  /** Часть expenses — оплаты фрилансеров. */
  freelanceCost: number;
  net: number;
};

export type QuoteCalculationResult = {
  subtotal: number;
  discount: number;
  payable: number;
  /** Фактический субподряд: суммы, распределённые по подрядчикам. */
  cogsTotal: number;
  marginTotal: number;
  expensesTotal: number;
  netTotal: number;
  sharesCustom: boolean;
  companiesPresent: CatalogOwnerValue[];
  unassignedRevenue: number;
  /** Доход Суб. — рассчитанная доля строк, не выплаты. */
  subIncomeTotal: number;
  /** Факт выплат подрядчикам. Совпадает с cogsTotal. */
  subExpenseTotal: number;
  /** Доход Суб. − факт. В общем результате ровно один раз. */
  subRemainder: number;
  breakdown: CompanyBreakdown[];
  autoShares: CalcShareInput[];
};

export function emptyAmounts(): LineAmountSplit {
  return emptyOwnerAmounts();
}

export function amountsFromOverride(o: {
  amountShowMaster?: number | null;
  amountDiakom?: number | null;
  amountNeEvent?: number | null;
}): LineAmountSplit {
  return {
    SHOW_MASTER: Math.max(0, Number(o.amountShowMaster) || 0),
    DIAKOM: Math.max(0, Number(o.amountDiakom) || 0),
    NE_EVENT: Math.max(0, Number(o.amountNeEvent) || 0),
  };
}

export function amountSubFromOverride(o: {
  amountSub?: number | null;
}): number {
  return Math.max(0, Number(o.amountSub) || 0);
}

function companyMeta(company: CatalogOwnerValue) {
  return (
    CATALOG_OWNERS.find((o) => o.value === company) ?? {
      value: company,
      label: company,
      short: company,
    }
  );
}

/** Equal percents for a set of companies (sums to 100). */
export function equalShares(
  companies: CatalogOwnerValue[],
): CalcShareInput[] {
  const unique = CATALOG_OWNERS.map((o) => o.value).filter((v) =>
    companies.includes(v),
  );
  if (unique.length === 0) return [];
  const base = Math.floor(10000 / unique.length) / 100;
  const shares = unique.map((company) => ({ company, percent: base }));
  const sum = shares.reduce((s, x) => s + x.percent, 0);
  if (shares.length > 0) {
    shares[0] = {
      ...shares[0],
      percent: Math.round((shares[0].percent + (100 - sum)) * 100) / 100,
    };
  }
  return shares;
}

function effectiveOwners(line: LineOwnerInput): CatalogOwnerValue[] {
  if (line.override?.ownersCustom) {
    return normalizeOwners(line.override.owners);
  }
  return normalizeOwners(line.catalogOwners);
}

/**
 * Split each line's client amount by owners (equal) or fixed amounts.
 * Суб. — ещё один получатель: в долях делит сумму наравне с фирмами,
 * в суммах берёт отдельное поле. Долю Суб. не раздаём компаниям.
 * Каталожная себестоимость и passthrough в калькуляции не участвуют.
 * Client total matches the quote: cash or cashless, after the sheet kind discount.
 * Quote-level discount is applied proportionally to payable/subtotal.
 * Custom shares redistribute only SHARE-mode company revenue;
 * AMOUNT-mode lines and доля Суб. keep their allocations.
 * Фактические выплаты подрядчикам — расход один раз, не доля Суб.
 */
export function computeQuoteCalculation(input: {
  cashless?: boolean;
  cashlessPercent?: number;
  durationDays: number;
  discountPercent: number;
  lines: LineOwnerInput[];
  expenses: CalcExpenseInput[];
  sharesCustom: boolean;
  customShares?: CalcShareInput[];
  /** Если зона с отдельными датами — коэффициент дней берётся от неё. pricing — скидки листа. */
  zones?: Array<ZoneWorkingDays & { pricing?: unknown }> | null;
}): QuoteCalculationResult {
  const discountRate = Math.max(0, Number(input.discountPercent) || 0) / 100;

  let subtotal = 0;
  const shareAuto = new Map<CatalogOwnerValue, number>();
  const amountAuto = new Map<CatalogOwnerValue, number>();
  let unassignedRevenue = 0;
  let subIncomeRaw = 0;
  let subExpenseRaw = 0;

  function addMap(
    map: Map<CatalogOwnerValue, number>,
    company: CatalogOwnerValue,
    value: number,
  ) {
    if (value <= 0) return;
    map.set(company, (map.get(company) ?? 0) + value);
  }

  const prepared: Array<{ line: LineOwnerInput; lineTotal: number }> = [];
  for (const line of input.lines) {
    const { block } = line;
    if (block.type !== "ITEM" && block.type !== "KIT_HEADER") continue;
    const zone = input.zones?.find((z) => z.id === block.zoneId);
    const calc = sheetPricedBlock(
      { ...block, type: block.type === "KIT_HEADER" ? "ITEM" : block.type },
      Boolean(input.cashless),
      zoneDurationDays(block.zoneId, input.durationDays, input.zones),
      input.cashlessPercent ?? DEFAULT_CASHLESS_PERCENT,
      zone?.pricing,
    );
    const lineTotal = calc.lineTotal;
    if (lineTotal <= 0) continue;
    subtotal += lineTotal;
    prepared.push({ line, lineTotal });
  }

  const discount = subtotal * discountRate;
  const payable = Math.max(0, subtotal - discount);
  const scale = subtotal > 0 ? payable / subtotal : 0;

  for (const { line, lineTotal } of prepared) {
    // Скидка режет клиентскую сумму так же для фирм и для Суб.
    const client = lineTotal * scale;
    const ratio = lineTotal > 0 ? client / lineTotal : 0;
    const owners = effectiveOwners(line);
    const mode = line.override?.mode ?? "SHARE";
    const toSub = Boolean(line.override?.toSub);
    const split = splitLineRecipients({
      lineTotal,
      mode: mode === "AMOUNT" && line.override ? "AMOUNT" : "SHARE",
      owners,
      amounts: line.override?.amounts ?? emptyAmounts(),
      toSub,
      amountSub: line.override?.amountSub,
    });
    const bucket = mode === "AMOUNT" && line.override ? amountAuto : shareAuto;
    for (const company of CATALOG_OWNERS.map((o) => o.value)) {
      addMap(bucket, company, split.companies[company] * ratio);
    }
    subIncomeRaw += split.sub * ratio;
    unassignedRevenue += split.unassigned * ratio;
    if (toSub) {
      subExpenseRaw += assignedAllocationSum(line.override?.subAllocations);
    }
  }

  const subIncomeTotal = subIncomeRaw;
  const subExpenseTotal = subExpenseRaw;
  const subRemainder = subIncomeTotal - subExpenseTotal;
  const cogsTotal = subExpenseTotal;

  const autoRevenue = new Map<CatalogOwnerValue, number>();
  for (const company of CATALOG_OWNERS.map((o) => o.value)) {
    const total =
      (shareAuto.get(company) ?? 0) + (amountAuto.get(company) ?? 0);
    if (total > 0) autoRevenue.set(company, total);
  }

  const companiesPresent = CATALOG_OWNERS.map((o) => o.value).filter(
    (v) =>
      (autoRevenue.get(v) ?? 0) > 0.0001,
  );

  const autoShares = equalShares(companiesPresent);
  const autoTotal = [...autoRevenue.values()].reduce((s, v) => s + v, 0);

  let effectiveRevenue = new Map<CatalogOwnerValue, number>(autoRevenue);
  let sharesCustom = input.sharesCustom;

  if (sharesCustom && input.customShares && input.customShares.length > 0) {
    const custom = input.customShares
      .map((s) => ({
        company: s.company as CatalogOwnerValue,
        percent: Math.max(0, Number(s.percent) || 0),
      }))
      .filter((s) => CATALOG_OWNERS.some((o) => o.value === s.company));
    const percentSum = custom.reduce((s, x) => s + x.percent, 0);
    const sharePool = [...shareAuto.values()].reduce((s, v) => s + v, 0);
    effectiveRevenue = new Map(amountAuto);
    if (percentSum > 0 && sharePool > 0) {
      for (const s of custom) {
        effectiveRevenue.set(
          s.company,
          (effectiveRevenue.get(s.company) ?? 0) +
            (sharePool * s.percent) / percentSum,
        );
      }
    } else if (percentSum > 0 && sharePool <= 0) {
      // Only amount lines — keep them; don't wipe with empty custom pool
      effectiveRevenue = new Map(autoRevenue);
      sharesCustom = false;
    }
  } else {
    sharesCustom = false;
  }

  function expenseTotalOf(exp: CalcExpenseInput): number {
    if ((exp.mode ?? "SHARE") === "AMOUNT" && exp.amounts) {
      return (
        Math.max(0, Number(exp.amounts.SHOW_MASTER) || 0) +
        Math.max(0, Number(exp.amounts.DIAKOM) || 0) +
        Math.max(0, Number(exp.amounts.NE_EVENT) || 0)
      );
    }
    return Math.max(0, Number(exp.amount) || 0);
  }

  const expensesTotal = input.expenses.reduce(
    (s, e) => s + expenseTotalOf(e),
    0,
  );

  const expenseByCompany = new Map<CatalogOwnerValue, number>();
  const freelanceByCompany = new Map<CatalogOwnerValue, number>();

  function addExpense(
    company: CatalogOwnerValue,
    part: number,
    freelance: boolean,
  ) {
    if (part <= 0) return;
    expenseByCompany.set(company, (expenseByCompany.get(company) ?? 0) + part);
    if (freelance) {
      freelanceByCompany.set(
        company,
        (freelanceByCompany.get(company) ?? 0) + part,
      );
    }
  }
  const revenueForShare = [...effectiveRevenue.entries()].filter(
    ([, v]) => v > 0,
  );
  const revenueShareSum = revenueForShare.reduce((s, [, v]) => s + v, 0);

  for (const exp of input.expenses) {
    const mode = exp.mode ?? "SHARE";

    const freelance = Boolean(exp.freelance);

    if (mode === "AMOUNT" && exp.amounts) {
      for (const company of CATALOG_OWNERS.map((o) => o.value)) {
        const part = Math.max(0, Number(exp.amounts[company]) || 0);
        addExpense(company, part, freelance);
      }
      continue;
    }

    const amount = Math.max(0, Number(exp.amount) || 0);
    if (amount <= 0) continue;

    let owners = normalizeOwners(
      (exp.owners ?? []) as CatalogOwnerValue[],
    );
    // legacy single-company field
    if (owners.length === 0 && exp.company) {
      owners = normalizeOwners([exp.company as CatalogOwnerValue]);
    }

    if (owners.length > 0) {
      const part = amount / owners.length;
      for (const company of owners) {
        addExpense(company, part, freelance);
      }
      continue;
    }

    // empty owners → split by revenue shares
    if (revenueShareSum <= 0) continue;
    for (const [company, rev] of revenueForShare) {
      addExpense(company, (amount * rev) / revenueShareSum, freelance);
    }
  }

  const allCompanies = CATALOG_OWNERS.map((o) => o.value).filter(
    (v) =>
      (effectiveRevenue.get(v) ?? 0) > 0.0001 ||
      (expenseByCompany.get(v) ?? 0) > 0.0001 ||
      (autoRevenue.get(v) ?? 0) > 0.0001 ||
      (input.customShares ?? []).some((s) => s.company === v),
  );

  if (sharesCustom && input.customShares) {
    for (const s of input.customShares) {
      const c = s.company as CatalogOwnerValue;
      if (!allCompanies.includes(c)) allCompanies.push(c);
    }
  }

  const ordered = CATALOG_OWNERS.map((o) => o.value).filter((v) =>
    allCompanies.includes(v),
  );

  const breakdown: CompanyBreakdown[] = ordered.map((company) => {
    const meta = companyMeta(company);
    const revenue = effectiveRevenue.get(company) ?? 0;
    const cogs = 0;
    const expenses = expenseByCompany.get(company) ?? 0;
    const freelanceCost = freelanceByCompany.get(company) ?? 0;
    const autoRev = autoRevenue.get(company) ?? 0;
    const autoPercent =
      autoTotal > 0 ? Math.round((autoRev / autoTotal) * 10000) / 100 : 0;
    let percent = autoPercent;
    if (sharesCustom && input.customShares) {
      const custom = input.customShares.find((s) => s.company === company);
      percent = custom ? Math.max(0, Number(custom.percent) || 0) : 0;
    }
    return {
      company,
      label: meta.label,
      short: meta.short,
      autoPercent,
      percent,
      revenue: Math.round(revenue),
      cogs: Math.round(cogs),
      expenses: Math.round(expenses),
      freelanceCost: Math.round(freelanceCost),
      net: Math.round(revenue - expenses),
    };
  });

  const companyNet = breakdown.reduce((s, b) => s + b.net, 0);
  const marginTotal = breakdown.reduce((s, b) => s + b.revenue, 0);
  const roundedRemainder = Math.round(subRemainder);

  return {
    subtotal: Math.round(subtotal),
    discount: Math.round(discount),
    payable: Math.round(payable),
    cogsTotal: Math.round(cogsTotal),
    marginTotal: Math.round(marginTotal),
    expensesTotal: Math.round(expensesTotal),
    // Доход фирм уже без доли Суб. Разница Суб. входит один раз.
    netTotal: companyNet + roundedRemainder,
    sharesCustom,
    companiesPresent,
    unassignedRevenue: Math.round(unassignedRevenue),
    subIncomeTotal: Math.round(subIncomeTotal),
    subExpenseTotal: Math.round(subExpenseTotal),
    subRemainder: roundedRemainder,
    breakdown,
    autoShares,
  };
}

/** Себестоимость фирм больше не считается: после ЗП/агентских колонка остаётся нулевой. */
export function attachCogsToBreakdown<
  T extends { company: CatalogOwnerValue },
>(rows: T[], calc: QuoteCalculationResult): Array<T & { cogs: number }> {
  const byCo = new Map(calc.breakdown.map((b) => [b.company, b.cogs]));
  return rows.map((row) => ({
    ...row,
    cogs: byCo.get(row.company) ?? 0,
  }));
}

/** Resolve owners for a kit from its components (unique union). */
export function ownersFromKitComponents(
  components: { catalogItem?: { owners?: CatalogOwner[] | null } | null }[],
): CatalogOwnerValue[] {
  const set = new Set<CatalogOwnerValue>();
  for (const c of components) {
    for (const o of normalizeOwners(
      (c.catalogItem?.owners ?? []) as CatalogOwnerValue[],
    )) {
      set.add(o);
    }
  }
  return CATALOG_OWNERS.map((o) => o.value).filter((v) => set.has(v));
}
