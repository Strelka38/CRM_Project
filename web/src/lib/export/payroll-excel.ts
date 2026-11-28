import ExcelJS from "exceljs";
import { bothMountDuties, coversBothDuties, employeeEventPay } from "@/lib/payroll";

type QuoteBit = {
  eventName: string;
  date: string;
  client?: string;
};

type ShiftRow = {
  specialty: { name: string };
  payMode: string;
  hours: number | null;
  bonus?: number;
  montageAmount?: number;
  demontageAmount?: number;
  fuelAmount?: number;
  kind?: string | null;
  onMount?: boolean | null;
  onDemount?: boolean | null;
  employeeNote?: string;
  pay: number;
  quote: QuoteBit;
};

type AgencyRow = {
  agencyTotal: number;
  quote: QuoteBit;
  byCompany: Array<{ short: string }>;
};

type ReimbRow = {
  label: string;
  amount: number;
  name: string;
  cancelled?: boolean;
  quote: QuoteBit;
};

export type PayrollReport = {
  employeeName?: string;
  period: { label: string };
  monthlySalary: number;
  confirmed: ShiftRow[];
  pending: ShiftRow[];
  agencyConfirmed?: AgencyRow[];
  agencyPending?: AgencyRow[];
  reimbursements?: ReimbRow[];
  pendingReimbursements?: ReimbRow[];
  confirmedAssignmentsTotal?: number;
  confirmedMontageTotal?: number;
  confirmedAgencyTotal?: number;
  confirmedRentalTotal?: number;
  confirmedCompensationTotal?: number;
  confirmedFuelTotal?: number;
  pendingTotal?: number;
  estimatedSalary?: number;
};

const FONT = "Calibri";
const INK = "FF1A1D24";
const MUTED = "FF6B7280";
const ACCENT = "FF009EE3";
const LINE = "FFE3E6EC";
const HEAD = "FFF5F6F8";

function money(n: number) {
  return Math.round(n);
}

function displayDate(raw: string) {
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw.trim());
  if (!iso) return raw;
  return `${iso[3]}.${iso[2]}.${iso[1]}`;
}

function eventTitle(name: string | undefined) {
  const title = (name || "").trim();
  return title || "Без названия";
}

function payDetail(r: ShiftRow) {
  const base =
    r.payMode === "HOURLY" ? `${r.hours ?? 0} ч` : "смена";
  const split = bothMountDuties(r);
  const extra = [
    !split && (r.bonus ?? 0) > 0 ? `премия ${money(r.bonus!)}` : "",
    (r.montageAmount ?? 0) > 0 ? `монтаж ${money(r.montageAmount!)}` : "",
    coversBothDuties(r) && (r.demontageAmount ?? 0) > 0
      ? `демонтаж ${money(r.demontageAmount!)}`
      : "",
    (r.fuelAmount ?? 0) > 0 ? `ГСМ ${money(r.fuelAmount!)}` : "",
  ]
    .filter(Boolean)
    .join(", ");
  return extra ? `${base}, ${extra}` : base;
}

const COLS = 7;
const MONEY = "#,##0";

function textFont(size: number, color: string, bold = false): Partial<ExcelJS.Font> {
  return { name: FONT, size, bold, color: { argb: color } };
}

function fill(argb: string): ExcelJS.Fill {
  return { type: "pattern", pattern: "solid", fgColor: { argb } };
}

export async function buildPayrollWorkbook(data: PayrollReport) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "CRM";
  const ws = wb.addWorksheet("Зарплата", {
    views: [{ showGridLines: false }],
    pageSetup: {
      paperSize: 9,
      orientation: "landscape",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      horizontalCentered: true,
      margins: {
        left: 0.5,
        right: 0.5,
        top: 0.6,
        bottom: 0.5,
        header: 0.2,
        footer: 0.2,
      },
    },
  });
  ws.columns = Array.from({ length: COLS }, () => ({ width: 24 }));

  const grand = (data.monthlySalary ?? 0) + (data.estimatedSalary ?? 0);

  ws.mergeCells("A1:D1");
  ws.getCell("A1").value = "Зарплата";
  ws.getCell("A1").font = textFont(22, INK);
  ws.getCell("A1").alignment = { vertical: "middle" };
  ws.mergeCells("E1:G1");
  ws.getCell("E1").value = money(grand);
  ws.getCell("E1").font = textFont(22, ACCENT);
  ws.getCell("E1").numFmt = MONEY;
  ws.getCell("E1").alignment = { horizontal: "right", vertical: "middle" };
  ws.getRow(1).height = 32;

  ws.mergeCells("A2:D2");
  ws.getCell("A2").value = data.employeeName || "";
  ws.getCell("A2").font = textFont(12, MUTED);
  ws.getCell("A2").alignment = { vertical: "middle" };
  ws.mergeCells("E2:G2");
  ws.getCell("E2").value = data.period.label;
  ws.getCell("E2").font = textFont(12, MUTED);
  ws.getCell("E2").alignment = { horizontal: "right", vertical: "middle" };
  ws.getRow(2).height = 18;

  const kpis: Array<[string, number]> = [
    ["Оклад", data.monthlySalary ?? 0],
    ["Смены", data.confirmedAssignmentsTotal ?? 0],
    ["Монтаж", data.confirmedMontageTotal ?? 0],
    ["Агентские", data.confirmedAgencyTotal ?? 0],
    ["Аренда", data.confirmedRentalTotal ?? 0],
    ["Компенсация", data.confirmedCompensationTotal ?? 0],
    ["ГСМ", data.confirmedFuelTotal ?? 0],
  ];
  kpis.forEach(([label, value], i) => {
    const col = i + 1;
    const labelCell = ws.getCell(4, col);
    const valueCell = ws.getCell(5, col);
    labelCell.value = label;
    labelCell.font = textFont(9, MUTED);
    labelCell.fill = fill(HEAD);
    labelCell.alignment = { vertical: "middle", horizontal: "center" };
    valueCell.value = money(value);
    valueCell.numFmt = MONEY;
    valueCell.font = textFont(16, value === 0 ? MUTED : INK);
    valueCell.fill = fill(HEAD);
    valueCell.alignment = { vertical: "middle", horizontal: "center" };
    valueCell.border = { bottom: { style: "thin", color: { argb: LINE } } };
  });
  ws.getRow(4).height = 16;
  ws.getRow(5).height = 26;

  let row = 7;

  function writeTable(
    title: string,
    headers: string[],
    lines: Array<{ cells: Array<string | number>; pending?: boolean }>,
  ) {
    if (lines.length === 0) return;
    ws.mergeCells(row, 1, row, COLS);
    for (let col = 1; col <= COLS; col++) {
      const cell = ws.getCell(row, col);
      if (col === 1) cell.value = title;
      cell.font = textFont(13, INK);
      cell.alignment = { vertical: "middle" };
      cell.border = { bottom: { style: "thin", color: { argb: "FFD5D9E0" } } };
    }
    ws.getRow(row).height = 26;
    row += 1;

    headers.forEach((header, i) => {
      const cell = ws.getCell(row, i + 1);
      cell.value = header;
      cell.font = textFont(9, MUTED);
      cell.fill = fill(HEAD);
      cell.alignment = {
        vertical: "middle",
        horizontal: i === 4 ? "right" : "left",
        indent: i >= 4 ? 1 : 0,
      };
      cell.border = { bottom: { style: "thin", color: { argb: LINE } } };
    });
    ws.getRow(row).height = 18;
    row += 1;

    for (const line of lines) {
      line.cells.forEach((value, i) => {
        const cell = ws.getCell(row, i + 1);
        cell.value = value;
        const numeric = typeof value === "number";
        const quiet = line.pending || (numeric && value === 0);
        cell.font = textFont(11, quiet ? MUTED : INK);
        cell.alignment = {
          vertical: "middle",
          horizontal: i === 4 ? "right" : "left",
          indent: i >= 4 ? 1 : 0,
          wrapText: i !== 4,
        };
        if (numeric) cell.numFmt = MONEY;
        cell.border = { bottom: { style: "thin", color: { argb: LINE } } };
      });
      const wide = line.cells.some(
        (value) => typeof value === "string" && value.length > 26,
      );
      ws.getRow(row).height = wide ? 36 : 22;
      row += 1;
    }
    row += 1;
  }

  const shiftHeaders = ["Мероприятие", "Дата", "Должность", "Расчёт", "Сумма", "Комментарий"];
  writeTable(
    "Смены",
    shiftHeaders,
    data.confirmed.map((r) => ({
      cells: [
        eventTitle(r.quote.eventName),
        displayDate(r.quote.date || ""),
        r.specialty.name,
        payDetail(r),
        money(employeeEventPay(r)),
        r.employeeNote || "",
      ],
    })),
  );
  writeTable(
    "Аренда и компенсации",
    ["Мероприятие", "Дата", "Вид", "Наименование", "Сумма", ""],
    (data.reimbursements ?? [])
      .filter((r) => !r.cancelled)
      .map((r) => ({
      cells: [
        eventTitle(r.quote.eventName),
        displayDate(r.quote.date || ""),
        r.label,
        r.name,
        money(r.amount),
        "",
      ],
    })),
  );
  writeTable(
    "Агентские",
    ["Мероприятие", "Дата", "Вид", "Фирмы", "Сумма", ""],
    (data.agencyConfirmed ?? []).map((r) => ({
      cells: [
        eventTitle(r.quote.eventName),
        displayDate(r.quote.date || ""),
        "агентские",
        r.byCompany.map((c) => c.short).join(", "),
        money(r.agencyTotal),
        "",
      ],
    })),
  );

  const pendingLines = [
    ...data.pending.map((r) => ({
      pending: true,
      cells: [
        eventTitle(r.quote.eventName),
        displayDate(r.quote.date || ""),
        r.specialty.name,
        payDetail(r),
        money(employeeEventPay(r)),
        r.employeeNote || "",
      ],
    })),
    ...(data.pendingReimbursements ?? []).map((r) => ({
      pending: true,
      cells: [
        eventTitle(r.quote.eventName),
        displayDate(r.quote.date || ""),
        r.label,
        r.name,
        money(r.amount),
        "",
      ],
    })),
    ...(data.agencyPending ?? []).map((r) => ({
      pending: true,
      cells: [
        eventTitle(r.quote.eventName),
        displayDate(r.quote.date || ""),
        "агентские",
        r.byCompany.map((c) => c.short).join(", "),
        money(r.agencyTotal),
        "",
      ],
    })),
  ];
  writeTable("Ожидается", shiftHeaders, pendingLines);

  ws.pageSetup.printArea = `A1:F${Math.max(row - 1, 5)}`;
  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}
