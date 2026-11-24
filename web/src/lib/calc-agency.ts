import {
  CATALOG_OWNERS,
  normalizeOwners,
  type CatalogOwnerValue,
} from "@/lib/catalog-owner";

/** Базовый процент агентских менеджера проекта. */
export const DEFAULT_AGENCY_PERCENT = 5;

/** @deprecated используйте DEFAULT_AGENCY_PERCENT / 100 */
export const AGENCY_RATE = DEFAULT_AGENCY_PERCENT / 100;

export function normalizeAgencyPercent(
  value?: number | null,
): number {
  if (value == null || Number.isNaN(Number(value))) {
    return DEFAULT_AGENCY_PERCENT;
  }
  return Math.min(100, Math.max(0, Number(value)));
}

export type CompanyProfitRow = {
  company: CatalogOwnerValue;
  label: string;
  short: string;
  revenue: number;
  expenses: number;
  laborCost: number;
  montageCost: number;
  net: number;
  autoPercent?: number;
  percent?: number;
};

export type CompanyAgencyRow = CompanyProfitRow & {
  /** Выручка − расходы − ЗП − монтажные. База процента только для фирм менеджера. */
  agencyBase: number;
  /** Полная сумма агентских (всегда начисляется менеджеру) */
  agency: number;
  /** Списывается с фирмы в калькуляции (только если менеджер — сотрудник этой фирмы) */
  agencyCost: number;
  /** Агентские учтены в ЗП менеджера, но не в расходах фирмы */
  agencyToManagerOnly: boolean;
};

export type ManagerAgencySummary = {
  /** Доля 0–1 */
  rate: number;
  /** Процент 0–100 */
  percent: number;
  total: number;
  /** Сумма, списанная с фирм менеджера в калькуляции */
  deductedTotal: number;
  /** Сумма с чужих фирм — только в ЗП менеджера */
  incomeOnlyTotal: number;
  managerOwners: CatalogOwnerValue[];
  byCompany: Array<{
    company: CatalogOwnerValue;
    short: string;
    label: string;
    agency: number;
    deductedFromFirm: boolean;
  }>;
};

/**
 * Процент не задан или 0 — агентские 0.
 * Фирма менеджера: max(0, выручка − расходы − ЗП − монтажные) × %.
 * Чужая фирма: max(0, выручка) × %. Расходы чужой фирмы базу не уменьшают.
 * Списываются только агентские фирмы, к которой относится менеджер.
 * Агентские фирмы A не входят в базу и нетто фирмы B.
 */
function resolveAgencyPercent(value?: number | null): number {
  if (value == null || Number.isNaN(Number(value))) return 0;
  return Math.min(100, Math.max(0, Number(value)));
}

export function applyManagerAgency(
  breakdown: CompanyProfitRow[],
  managerOwners: CatalogOwnerValue[] | null | undefined,
  agencyPercent?: number | null,
): {
  breakdown: CompanyAgencyRow[];
  agency: ManagerAgencySummary;
  agencyDeductedTotal: number;
} {
  const owners = normalizeOwners(managerOwners);
  const ownerSet = new Set(owners);
  const percent = resolveAgencyPercent(agencyPercent);
  const rate = percent / 100;

  const enriched: CompanyAgencyRow[] = breakdown.map((row) => {
    const agencyBase = Math.round(
      row.revenue - row.expenses - row.laborCost - row.montageCost,
    );
    const belongs = ownerSet.has(row.company);
    const agency = Math.round(
      Math.max(0, belongs ? agencyBase : row.revenue) * rate,
    );
    const deductedFromFirm = belongs && agency > 0;
    const agencyCost = deductedFromFirm ? agency : 0;
    return {
      ...row,
      agencyBase,
      agency,
      agencyCost,
      agencyToManagerOnly: agency > 0 && !deductedFromFirm,
      net: Math.round(agencyBase - agencyCost),
    };
  });

  // Ensure all three firms appear in agency summary even if zero
  const byCompany = CATALOG_OWNERS.map((c) => {
    const row = enriched.find((r) => r.company === c.value);
    const agency = row?.agency ?? 0;
    const deductedFromFirm = ownerSet.has(c.value) && agency > 0;
    return {
      company: c.value,
      short: c.short,
      label: c.label,
      agency,
      deductedFromFirm,
    };
  });

  const total = byCompany.reduce((s, r) => s + r.agency, 0);
  const deductedTotal = byCompany
    .filter((r) => r.deductedFromFirm)
    .reduce((s, r) => s + r.agency, 0);
  const incomeOnlyTotal = total - deductedTotal;

  return {
    breakdown: enriched,
    agencyDeductedTotal: deductedTotal,
    agency: {
      rate,
      percent,
      total,
      deductedTotal,
      incomeOnlyTotal,
      managerOwners: owners,
      byCompany,
    },
  };
}
