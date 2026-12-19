import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import ExcelJS from "exceljs";
import { STANDARD_PRINT_OPTIONS } from "./print-options";
import {
  blocksForExport,
  buildExportPreviewHtml,
  exportQuoteZonesExcel,
  exportQuoteZonesPdf,
  type ExportFilters,
  type ExportMeta,
  type PrintBrand,
} from "./quote-zones";
import type { QuoteBlockInput, ZoneInput } from "../quote-calc";
import { formatClientTotal } from "./estimate-layout";

const publicRoot = join(process.cwd(), "public");

function fileResponse(path: string, type: string) {
  return new Response(readFileSync(path), {
    status: 200,
    headers: { "content-type": type },
  });
}

if (typeof FileReader === "undefined") {
  class FileReaderPoly {
    result: string | null = null;
    onload: ((ev?: unknown) => void) | null = null;
    onerror: ((ev?: unknown) => void) | null = null;
    readAsDataURL(blob: Blob) {
      void blob.arrayBuffer().then(
        (buf) => {
          const b64 = Buffer.from(buf).toString("base64");
          this.result = `data:${blob.type || "application/octet-stream"};base64,${b64}`;
          this.onload?.();
        },
        (error) => this.onerror?.(error),
      );
    }
  }
  Object.defineProperty(globalThis, "FileReader", {
    value: FileReaderPoly,
    configurable: true,
  });
}

const originalFetch = globalThis.fetch;
globalThis.fetch = async (input: RequestInfo | URL) => {
  const url = String(input);
  const path = url.replace(/^https?:\/\/[^/]+/, "");
  if (path === "/api/brand" || url.endsWith("/api/brand")) {
    return Response.json({
      kpName: "Байкал Стейдж Групп",
      kpSite: "baikalstagegroup.ru",
      kpLogoUrl: "/brand/bsg-logo.png",
      kpLogoInvert: false,
    });
  }
  if (path.startsWith("/fonts/")) {
    return fileResponse(join(publicRoot, path), "font/ttf");
  }
  if (path === "/brand/bsg-logo.png") {
    return fileResponse(join(publicRoot, "brand/bsg-logo.png"), "image/png");
  }
  if (originalFetch) return originalFetch(input);
  return new Response("not found", { status: 404 });
};

const brand: PrintBrand = {
  name: "Байкал Стейдж Групп",
  site: "baikalstagegroup.ru",
  logo: null,
  logoRaw: null,
  logoUrl: "/brand/bsg-logo.png",
  invert: false,
};

const meta: ExportMeta = {
  proposalNumber: "КП-9",
  eventName: "Сумма в шапке",
  date: "2026-12-19",
  time: "",
  place: "Иркутск",
  client: "Заказчик",
  managerName: "Менеджер",
  cashless: false,
  durationDays: 1,
  discountPercent: 10,
  notes: [],
};

const zones: ZoneInput[] = [
  { id: "hall", name: "Зал", sortOrder: 0, active: true },
  { id: "foyer", name: "Фойе", sortOrder: 1, active: true },
  { id: "off", name: "Склад", sortOrder: 2, active: false },
];

const blocks: QuoteBlockInput[] = [
  {
    type: "ITEM",
    sortOrder: 0,
    name: "Пульт зала",
    qty: 1,
    unitPrice: 1000,
    zoneId: "hall",
    itemKind: "EQUIPMENT",
  },
  {
    type: "ITEM",
    sortOrder: 1,
    name: "Свет фойе",
    qty: 1,
    unitPrice: 500,
    zoneId: "foyer",
    itemKind: "SERVICE",
  },
  {
    type: "ITEM",
    sortOrder: 2,
    name: "Скрытый склад",
    qty: 1,
    unitPrice: 9000,
    zoneId: "off",
    itemKind: "EQUIPMENT",
  },
];

function filters(patch: Partial<ExportFilters> = {}): ExportFilters {
  return {
    includeSummary: false,
    allTabsOneSheet: true,
    showEquipmentPrice: true,
    showConsumablePrice: true,
    showServicePrice: true,
    zoneIds: ["hall", "foyer", "off"],
    ...patch,
  };
}

async function pdfText(blob: Blob) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const data = new Uint8Array(await blob.arrayBuffer());
  const doc = await pdfjs.getDocument({ data }).promise;
  let text = "";
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    text += content.items
      .map((item) => ("str" in item ? item.str : ""))
      .join(" ");
  }
  return text;
}

async function excelSheets(blob: Blob) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await blob.arrayBuffer());
  const sheets: Array<{ name: string; text: string }> = [];
  wb.eachSheet((sheet) => {
    const values: string[] = [];
    sheet.eachRow((row) => {
      row.eachCell((cell) => {
        if (cell.value != null) values.push(String(cell.value));
      });
    });
    sheets.push({ name: sheet.name, text: values.join("\n") });
  });
  return sheets;
}

function compact(text: string) {
  return text.replace(/\s+/g, " ");
}

function amountLabel(value: number) {
  return formatClientTotal(value, true);
}

async function main() {
  const payableBoth = 1350;
  const labelBoth = amountLabel(payableBoth);
  const htmlAmount = new RegExp(`${labelBoth.replace(/\s/g, "\\s")} ₽`);

  const noPrint = filters();
  const html = await buildExportPreviewHtml(meta, zones, blocks, noPrint, "", brand);
  assert.match(html, /Общая сумма:/);
  assert.match(html, htmlAmount);
  assert.equal(html.includes("Скрытый склад"), false);
  assert.match(html, /К ОПЛАТЕ/);

  const withPrint = filters({ print: { ...STANDARD_PRINT_OPTIONS } });
  const htmlPrint = await buildExportPreviewHtml(
    meta,
    zones,
    blocks,
    withPrint,
    "",
    brand,
  );
  assert.match(htmlPrint, /Общая сумма:/);
  assert.match(htmlPrint, htmlAmount);

  const oneSheet = filters({
    zoneIds: ["hall"],
    includeSummary: false,
  });
  const htmlOne = await buildExportPreviewHtml(meta, zones, [blocks[0]!], oneSheet, "", brand);
  assert.match(htmlOne, /Общая сумма:/);
  assert.match(compact(htmlOne), /900 ₽/);
  assert.equal(htmlOne.includes("Сводн"), false);

  const hidden = filters({ showKpGrandTotal: false, print: { ...STANDARD_PRINT_OPTIONS } });
  const htmlHidden = await buildExportPreviewHtml(meta, zones, blocks, hidden, "", brand);
  assert.equal(htmlHidden.includes("Общая сумма"), false);
  assert.match(htmlHidden, /К ОПЛАТЕ/);

  const noService = filters({ showServicePrice: false });
  const htmlPrice = await buildExportPreviewHtml(meta, zones, blocks, noService, "", brand);
  assert.match(compact(htmlPrice), /900 ₽/);
  assert.equal(htmlPrice.includes("Свет фойе"), false);
  assert.deepEqual(
    blocksForExport(blocks, { ...noService, zoneIds: ["hall", "foyer"] }).map(
      (item) => item.name,
    ),
    ["Пульт зала"],
  );

  const pdf = await exportQuoteZonesPdf(meta, zones, blocks, noPrint, {
    download: false,
  });
  const pdfPlain = compact(await pdfText(pdf.blob));
  assert.match(pdfPlain, /Общая сумма/);
  assert.match(pdfPlain, /1.?350/);
  assert.match(pdfPlain, /руб\./);
  assert.equal(pdfPlain.includes("₽"), false);
  assert.equal(pdfPlain.includes("Скрытый склад"), false);

  const pdfPrint = await exportQuoteZonesPdf(meta, zones, blocks, withPrint, {
    download: false,
  });
  const pdfPrintText = compact(await pdfText(pdfPrint.blob));
  assert.match(pdfPrintText, /Общая сумма/);
  assert.match(pdfPrintText, /руб\./);
  assert.equal(pdfPrintText.includes("₽"), false);

  const pdfOff = await exportQuoteZonesPdf(meta, zones, blocks, hidden, {
    download: false,
  });
  const pdfOffText = compact(await pdfText(pdfOff.blob));
  assert.equal(pdfOffText.includes("Общая сумма"), false);
  assert.match(pdfOffText, /К ОПЛАТЕ/);

  const xls = await exportQuoteZonesExcel(meta, zones, blocks, noPrint, {
    download: false,
  });
  const oneBook = await excelSheets(xls.blob);
  assert.equal(oneBook.length, 1);
  assert.match(oneBook[0]!.text, /Общая сумма:/);
  assert.match(oneBook[0]!.text, htmlAmount);
  assert.match(oneBook[0]!.text, /К ОПЛАТЕ:/);

  const split = await exportQuoteZonesExcel(
    meta,
    zones,
    blocks,
    filters({ allTabsOneSheet: false, print: { ...STANDARD_PRINT_OPTIONS } }),
    { download: false },
  );
  const splitSheets = await excelSheets(split.blob);
  assert.equal(splitSheets.length, 2);
  for (const sheet of splitSheets) {
    assert.match(sheet.text, /Общая сумма:/);
    assert.match(sheet.text, htmlAmount);
  }

  const xlsOff = await exportQuoteZonesExcel(meta, zones, blocks, hidden, {
    download: false,
  });
  const offSheets = await excelSheets(xlsOff.blob);
  assert.equal(offSheets.some((sheet) => sheet.text.includes("Общая сумма")), false);
  assert.equal(offSheets.some((sheet) => sheet.text.includes("К ОПЛАТЕ:")), true);

  const summary = filters({ includeSummary: true, zoneIds: ["hall", "foyer"] });
  const htmlSummary = await buildExportPreviewHtml(
    meta,
    zones,
    blocks,
    summary,
    "",
    brand,
  );
  const hits = htmlSummary.split("Общая сумма:").length - 1;
  assert.equal(hits, 1);
  assert.match(htmlSummary, htmlAmount);

  console.log("quote-kp-grand-total.test.ts ok");
}

void main();
