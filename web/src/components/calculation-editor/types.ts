import type { CatalogOwnerValue, CATALOG_OWNERS } from "@/lib/catalog-owner";
import type { FirmMoney } from "@/lib/calc-labor";
import type { SubAllocation } from "@/lib/calc-subcontract";
import type { LineAmountSplit } from "@/lib/quote-calculation";

export type ShareRow = { company: CatalogOwnerValue; percent: number };

export type ExpensePayee = "NONE" | "RENTAL" | "COMPENSATION";

export type SplitMode = "SHARE" | "AMOUNT";

export type ExpenseRow = {
  id?: string;
  /** Стабильный ключ новой строки, пока сервер не выдал id. */
  clientKey?: string;
  name: string;
  amount: number;
  mode: SplitMode;
  company: CatalogOwnerValue | null;
  owners: CatalogOwnerValue[];
  amounts: LineAmountSplit;
  payeeKind: ExpensePayee;
  userId: string | null;
  sortOrder: number;
};

export type LineRow = {
  id: string;
  name: string;
  type: string;
  itemKind?: string | null;
  lineTotal: number;
  clientTotal?: number;
  costTotal: number;
  margin: number;
  costSource?: string;
  costOverride: number | null;
  regularCostTotal?: number;
  toSub?: boolean;
  amountSub?: number;
  subIncome?: number;
  subAllocations?: SubAllocation[];
  catalogOwners: CatalogOwnerValue[];
  owners: CatalogOwnerValue[];
  ownersCustom: boolean;
  mode: SplitMode;
  amounts: LineAmountSplit;
  hasOverride: boolean;
};

export type EstimateBlock = {
  id: string;
  type: string;
  zoneId: string | null;
  zoneName: string;
  zoneActive: boolean;
  name: string;
  title: string | null;
  qty: number | null;
  unitPrice: number | null;
  dayMode: string | null;
  dayCoef: number;
  lineTotal: number;
  isKit: boolean;
};

export type AssignmentRow = {
  id: string;
  userId: string;
  userName: string;
  specialtyId: string;
  specialtyName: string;
  kind?: "EVENT" | "MOUNT";
  onMount?: boolean | null;
  onDemount?: boolean | null;
  payMode: "SHIFT" | "HOURLY";
  hours: number | null;
  owners: CatalogOwnerValue[];
  isFreelancer?: boolean;
  basePay: number;
  /** Ставка специальности без override. */
  defaultBase: number;
  /** Своя база на это мероприятие. Пусто — берётся defaultBase. */
  rateOverride: number | null;
  /** Коэффициент смены; null — 1. */
  payCoef?: number | null;
  bonus: number;
  montageAmount: number;
  demontageAmount?: number;
  employeeNote?: string;
  employeeReport?: string;
  montageRequest?: number;
  rentalAmount?: number;
  rentalComment?: string;
  pay: number;
};

export type AgencyInfo = {
  rate: number;
  percent?: number;
  total: number;
  deductedTotal: number;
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

export type CompanyBreakdownRow = {
  company: CatalogOwnerValue;
  label: string;
  short: string;
  autoPercent: number;
  percent: number;
  revenue: number;
  cogs?: number;
  expenses: number;
  freelanceCost?: number;
  laborCost?: number;
  montageCost?: number;
  agency?: number;
  agencyCost?: number;
  agencyToManagerOnly?: boolean;
  net: number;
};

export type AutoExpense = {
  name: string;
  amount: number;
  owners: CatalogOwnerValue[];
};

export type CalculationTotals = {
  subtotal: number;
  discount: number;
  payable: number;
  expensesTotal: number;
  cogsTotal?: number;
  marginTotal?: number;
  subIncomeTotal?: number;
  subExpenseTotal?: number;
  subRemainder?: number;
  laborTotal?: number;
  montageTotal?: number;
  montageBudget?: number;
  montageActual?: number;
  montageOverage?: number;
  montageSplit?: {
    budget: FirmMoney;
    actual: FirmMoney;
    overage: FirmMoney;
  };
  shiftSplit?: {
    budget: FirmMoney;
    actual: FirmMoney;
    overage: FirmMoney;
  };
  agencyTotal?: number;
  agencyDeductedTotal?: number;
  netTotal: number;
  sharesCustom: boolean;
  unassignedRevenue: number;
  autoShares: ShareRow[];
  agency?: AgencyInfo;
  breakdown: CompanyBreakdownRow[];
};

export type CalculationPayload = {
  id: string;
  /** Ревизия overrides. Следующий PATCH отправляет её как baseCalculationRevision. */
  baseCalculationRevision: number;
  proposalNumber: string;
  eventName: string;
  date: string;
  client: string;
  lifecycle: string;
  paid: boolean;
  owner: { id: string; name: string; owners?: CatalogOwnerValue[] };
  agency?: AgencyInfo;
  sharesCustom: boolean;
  shares: ShareRow[];
  expenses: Array<
    Omit<ExpenseRow, "mode" | "owners" | "amounts"> & {
      mode?: SplitMode;
      owners?: CatalogOwnerValue[];
      amounts?: LineAmountSplit;
    }
  >;
  companies: typeof CATALOG_OWNERS;
  estimateBlocks?: EstimateBlock[];
  lineDetails: LineRow[];
  autoExpenses?: AutoExpense[];
  assignments?: AssignmentRow[];
  calculation: CalculationTotals;
};

/** Редактируемые срезы калькуляции, которые раскладываются из ответа API. */
export type CalculationDraft = {
  sharesCustom: boolean;
  shares: ShareRow[];
  expenses: ExpenseRow[];
  lines: LineRow[];
  assignments: AssignmentRow[];
  estimateBlocks: EstimateBlock[];
};

/** Изменённые блоки для частичного сохранения. Пусто — полное сохранение. */
export type CalculationPatch = {
  sharesCustom?: boolean;
  shares?: ShareRow[];
  expenses?: ExpenseRow[];
  lines?: LineRow[];
  assignments?: AssignmentRow[];
};

export type StaffPerson = { id: string; name: string; email: string };

export type SubcontractorOption = {
  id: string;
  name: string;
  contact?: string;
  phone?: string;
  comment?: string;
  active: boolean;
};

export type CalcCsvKind = "lines" | "staff" | "stats";
