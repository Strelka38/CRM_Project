import { employeeEventPay } from "@/lib/payroll";

/** Срезы и строки графика «Моя ЗП». Те же цвета и состав, что на странице зарплаты. */

export type PayrollChartSlice = {
  key: string;
  name: string;
  value: number;
  fill: string;
  css: string;
};

export type PayrollChartEvent = {
  id: string;
  name: string;
  amount: number;
  kind: "confirmed" | "pending" | "agency";
};

type ShiftRow = {
  id: string;
  pay: number;
  bonus?: number | null;
  montageAmount?: number | null;
  demontageAmount?: number | null;
  fuelAmount?: number | null;
  kind?: string | null;
  onMount?: boolean | null;
  onDemount?: boolean | null;
  quote: { eventName: string };
};

type AgencyRow = {
  id: string;
  agencyTotal: number;
  quote: { eventName: string };
};

export type PayrollChartInput = {
  monthlySalary: number;
  confirmedAssignmentsTotal?: number;
  confirmedMontageTotal?: number;
  confirmedAgencyTotal?: number;
  confirmedRentalTotal?: number;
  confirmedCompensationTotal?: number;
  confirmedFuelTotal?: number;
  confirmed: ShiftRow[];
  pending: ShiftRow[];
  agencyConfirmed?: AgencyRow[];
  agencyPending?: AgencyRow[];
};

/** Цвета срезов «Моя ЗП». И полоска, и график берут одну и ту же переменную. */
export const PAYROLL_SLICE_COLOR = {
  salary: "var(--muted)",
  shifts: "var(--accent)",
  montage: "var(--lifecycle-completed)",
  agency: "var(--lifecycle-confirmed)",
  rental: "var(--warning)",
  compensation: "var(--success)",
  fuel: "var(--accent-deep)",
  pending: "var(--lifecycle-calculated)",
} as const;

export function payrollChartModel(data: PayrollChartInput): {
  slices: PayrollChartSlice[];
  eventRows: PayrollChartEvent[];
} {
  const slices: PayrollChartSlice[] = [
    {
      key: "salary",
      name: "Оклад",
      value: data.monthlySalary,
      fill: PAYROLL_SLICE_COLOR.salary,
      css: PAYROLL_SLICE_COLOR.salary,
    },
    {
      key: "shifts",
      name: "Смены",
      value: data.confirmedAssignmentsTotal ?? 0,
      fill: PAYROLL_SLICE_COLOR.shifts,
      css: PAYROLL_SLICE_COLOR.shifts,
    },
    {
      key: "montage",
      name: "Монтаж",
      value: data.confirmedMontageTotal ?? 0,
      fill: PAYROLL_SLICE_COLOR.montage,
      css: PAYROLL_SLICE_COLOR.montage,
    },
    {
      key: "agency",
      name: "Агентские",
      value: data.confirmedAgencyTotal ?? 0,
      fill: PAYROLL_SLICE_COLOR.agency,
      css: PAYROLL_SLICE_COLOR.agency,
    },
    {
      key: "rental",
      name: "Аренда",
      value: data.confirmedRentalTotal ?? 0,
      fill: PAYROLL_SLICE_COLOR.rental,
      css: PAYROLL_SLICE_COLOR.rental,
    },
    {
      key: "compensation",
      name: "Компенсация",
      value: data.confirmedCompensationTotal ?? 0,
      fill: PAYROLL_SLICE_COLOR.compensation,
      css: PAYROLL_SLICE_COLOR.compensation,
    },
    {
      key: "fuel",
      name: "ГСМ",
      value: data.confirmedFuelTotal ?? 0,
      fill: PAYROLL_SLICE_COLOR.fuel,
      css: PAYROLL_SLICE_COLOR.fuel,
    },
  ].filter((slice) => slice.value > 0);

  const eventRows: PayrollChartEvent[] = [
    ...data.confirmed.map((row) => ({
      id: row.id,
      name: row.quote.eventName || "Без названия",
      amount: employeeEventPay(row),
      kind: "confirmed" as const,
    })),
    ...data.pending.map((row) => ({
      id: row.id,
      name: row.quote.eventName || "Без названия",
      amount: employeeEventPay(row),
      kind: "pending" as const,
    })),
    ...(data.agencyConfirmed ?? [])
      .filter((row) => row.agencyTotal > 0)
      .map((row) => ({
        id: `ag-${row.id}`,
        name: row.quote.eventName || "Без названия",
        amount: row.agencyTotal,
        kind: "agency" as const,
      })),
    ...(data.agencyPending ?? [])
      .filter((row) => row.agencyTotal > 0)
      .map((row) => ({
        id: `agp-${row.id}`,
        name: row.quote.eventName || "Без названия",
        amount: row.agencyTotal,
        kind: "pending" as const,
      })),
  ];

  return { slices, eventRows };
}
