import ExcelJS from "exceljs";
import { OWNER_SHORT, type CatalogOwnerValue } from "@/lib/catalog-owner";
import { safeFilename } from "@/lib/format";
import {
  buildSummarySheets,
  FIRM_COLUMN_ORDER,
  type SummaryEvent,
  type SummarySheetModel,
} from "./calc-summary";

const FONT: Partial<ExcelJS.Font> = {
  name: "Aptos Narrow",
  size: 12,
  family: 2,
  charset: 204,
};

const THIN: ExcelJS.BorderStyle = "thin";
const BORDER: Partial<ExcelJS.Borders> = {
  top: { style: THIN },
  left: { style: THIN },
  bottom: { style: THIN },
  right: { style: THIN },
};
const MONEY_FMT = "#,##0";
const DATE_FMT = "dd.mm.yyyy";

/** A название, B дата, C менеджер, дальше сразу NE / ДК / ШМ. */
const FIRM_COL: Record<CatalogOwnerValue, number> = {
  NE_EVENT: 4,
  DIAKOM: 5,
  SHOW_MASTER: 6,
};

const AGENCY_HEADER: Record<CatalogOwnerValue, string> = {
  NE_EVENT: "Агентские НЕЕ",
  DIAKOM: "Агентские ДК",
  SHOW_MASTER: "Агентские ШМ",
};

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function paint(
  cell: ExcelJS.Cell,
  opts: {
    value?: ExcelJS.CellValue;
    bold?: boolean;
    align?: ExcelJS.Alignment["horizontal"];
    valign?: ExcelJS.Alignment["vertical"];
    wrap?: boolean;
    numFmt?: string;
    italic?: boolean;
  } = {},
) {
  cell.font = { ...FONT, bold: Boolean(opts.bold), italic: Boolean(opts.italic) };
  cell.alignment = {
    horizontal: opts.align ?? "left",
    vertical: opts.valign ?? "top",
    wrapText: Boolean(opts.wrap),
  };
  cell.border = BORDER;
  if (opts.value !== undefined) cell.value = opts.value;
  if (opts.numFmt) cell.numFmt = opts.numFmt;
}

function moneyCell(
  cell: ExcelJS.Cell,
  value: number | ExcelJS.CellFormulaValue,
  bold = false,
) {
  paint(cell, { value, align: "right", numFmt: MONEY_FMT, bold });
}

type EventLayout = {
  people: Array<{ key: string; name: string; col: number }>;
  /** Один столбик «Расходы», если расход не разложен по именам. */
  expenses: number | null;
  named: Array<{ key: string; name: string; col: number }>;
  subs: Array<{ key: string; name: string; col: number }>;
  cogs: number | null;
  agency: Record<CatalogOwnerValue, number>;
};

/** Сотрудники только этого мероприятия, в том же порядке, что и в сводке. */
function peopleOnEvent(
  model: SummarySheetModel,
  row: SummarySheetModel["rows"][number],
) {
  return model.personColumns.filter(
    (person) => (row.personAmounts[person.key] ?? 0) !== 0,
  );
}

function layoutForEvent(
  people: Array<{ key: string; name: string }>,
  row: SummarySheetModel["rows"][number],
): EventLayout {
  const placed: EventLayout["people"] = [];
  let col = 7;
  for (const person of people) placed.push({ ...person, col: col++ });
  const named = row.split
    ? row.named.map((item) => ({ ...item, col: col++ }))
    : [];
  const subs = row.split ? row.subs.map((item) => ({ ...item, col: col++ })) : [];
  const cogs = row.split ? col++ : null;
  const expenses = row.split ? null : col++;
  const agency = {} as Record<CatalogOwnerValue, number>;
  for (const company of FIRM_COLUMN_ORDER) agency[company] = col++;
  return { people: placed, expenses, named, subs, cogs, agency };
}

function writeSheet(wb: ExcelJS.Workbook, model: SummarySheetModel) {
  const ws = wb.addWorksheet(model.sheetName, {
    views: [
      {
        state: "frozen",
        xSplit: 3,
        ySplit: 1,
        topLeftCell: "D2",
        showGridLines: true,
        zoomScale: 85,
      },
    ],
  });
  const widen = (col: number, width: number) => {
    const current = Number(ws.getColumn(col).width ?? 0);
    if (width > current) ws.getColumn(col).width = width;
  };
  widen(1, 44);
  widen(2, 14);
  widen(3, 24);
  for (const company of FIRM_COLUMN_ORDER) widen(FIRM_COL[company], 14);

  paint(ws.getCell(1, 1), {
    value: `Сводная таблица доходность (${model.titleFirm})`,
    bold: true,
  });
  paint(ws.getCell(1, 2), { value: "от", align: "right" });
  paint(ws.getCell(1, 3), {
    value: model.from ?? undefined,
    numFmt: DATE_FMT,
    align: "center",
  });
  paint(ws.getCell(1, 4), { value: "до", align: "right" });
  paint(ws.getCell(1, 5), {
    value: model.to ?? undefined,
    numFmt: DATE_FMT,
    align: "center",
  });

  const writeHeader = (excelRow: number, layout: EventLayout) => {
    ws.getRow(excelRow).height = 32;
    paint(ws.getCell(excelRow, 1), {
      value: "Название мероприятия (аренда)",
      bold: true,
      wrap: true,
    });
    paint(ws.getCell(excelRow, 2), {
      value: "дата",
      bold: true,
      align: "center",
    });
    paint(ws.getCell(excelRow, 3), { value: "Менеджер", bold: true });
    for (const company of FIRM_COLUMN_ORDER) {
      paint(ws.getCell(excelRow, FIRM_COL[company]), {
        value: OWNER_SHORT[company],
        bold: true,
        align: "center",
      });
    }
    for (const person of layout.people) {
      widen(person.col, Math.min(22, Math.max(14, person.name.length + 2)));
      paint(ws.getCell(excelRow, person.col), {
        value: person.name,
        bold: true,
        wrap: true,
      });
    }
    for (const item of [...layout.named, ...layout.subs]) {
      widen(item.col, Math.min(28, Math.max(14, item.name.length + 2)));
      paint(ws.getCell(excelRow, item.col), {
        value: item.name,
        bold: true,
        wrap: true,
      });
    }
    if (layout.cogs != null) {
      widen(layout.cogs, 14);
      paint(ws.getCell(excelRow, layout.cogs), {
        value: "Закуп",
        bold: true,
        wrap: true,
      });
    }
    if (layout.expenses != null) {
      widen(layout.expenses, 14);
      paint(ws.getCell(excelRow, layout.expenses), {
        value: "Расходы",
        bold: true,
        wrap: true,
      });
    }
    for (const company of FIRM_COLUMN_ORDER) {
      widen(layout.agency[company], 16);
      paint(ws.getCell(excelRow, layout.agency[company]), {
        value: AGENCY_HEADER[company],
        bold: true,
        wrap: true,
      });
    }
  };

  const writeData = (
    excelRow: number,
    layout: EventLayout,
    row: SummarySheetModel["rows"][number],
  ) => {
    paint(ws.getCell(excelRow, 1), { value: row.title, wrap: true });
    paint(ws.getCell(excelRow, 2), {
      value: row.date ?? undefined,
      numFmt: DATE_FMT,
      align: "center",
    });
    paint(ws.getCell(excelRow, 3), { value: row.managerName, wrap: true });
    for (const company of FIRM_COLUMN_ORDER) {
      moneyCell(
        ws.getCell(excelRow, FIRM_COL[company]),
        row.firmRevenue[company] || 0,
      );
    }
    for (const person of layout.people) {
      moneyCell(
        ws.getCell(excelRow, person.col),
        row.personAmounts[person.key] || 0,
      );
    }
    for (const item of layout.named) {
      const found = row.named.find((entry) => entry.key === item.key);
      moneyCell(ws.getCell(excelRow, item.col), found?.amount || 0);
    }
    for (const item of layout.subs) {
      const found = row.subs.find((entry) => entry.key === item.key);
      moneyCell(ws.getCell(excelRow, item.col), found?.amount || 0);
    }
    if (layout.cogs != null) moneyCell(ws.getCell(excelRow, layout.cogs), row.cogs || 0);
    if (layout.expenses != null) {
      moneyCell(ws.getCell(excelRow, layout.expenses), row.expenses || 0);
    }
    for (const company of FIRM_COLUMN_ORDER) {
      moneyCell(
        ws.getCell(excelRow, layout.agency[company]),
        row.agency[company] || 0,
      );
    }
  };

  let excelRow = 2;
  for (const row of model.rows) {
    const layout = layoutForEvent(peopleOnEvent(model, row), row);
    writeHeader(excelRow, layout);
    writeData(excelRow + 1, layout, row);
    excelRow += 3;
  }
}


export async function buildCalcSummaryWorkbook(events: SummaryEvent[]) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "BaikalStage CRM";
  wb.created = new Date();
  for (const sheet of buildSummarySheets(events)) {
    writeSheet(wb, sheet);
  }
  return wb;
}

export async function exportCalcSummaryExcel(events: SummaryEvent[]) {
  const wb = await buildCalcSummaryWorkbook(events);
  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const stamp = new Date().toISOString().slice(0, 10);
  downloadBlob(blob, `${safeFilename(["сводная-калькуляции", stamp])}.xlsx`);
}
