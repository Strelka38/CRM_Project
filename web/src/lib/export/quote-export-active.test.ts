import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import ExcelJS from "exceljs";
import {
  buildExportPreviewHtml,
  exportQuoteZonesExcel,
  exportQuoteZonesPdf,
  zonesForExport,
  type ExportFilters,
  type ExportMeta,
  type PrintBrand,
} from "./quote-zones";
import type { QuoteBlockInput, ZoneInput } from "../quote-calc";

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

const meta: ExportMeta = {
  proposalNumber: "КП-7",
  eventName: "Смета с выключенным листом",
  date: "2026-12-19",
  time: "",
  place: "Иркутск",
  client: "Заказчик",
  managerName: "Менеджер",
  cashless: false,
  durationDays: 1,
  discountPercent: 0,
  notes: [],
};

const zones: ZoneInput[] = [
  { id: "on", name: "АктивныйЗал", sortOrder: 0, active: true },
  { id: "off", name: "ВыключенныйСклад", sortOrder: 1, active: false },
  { id: "legacy", name: "СтарыйЛист", sortOrder: 2 },
];

const blocks: QuoteBlockInput[] = [
  {
    type: "ITEM",
    sortOrder: 0,
    name: "Пульт активного листа",
    qty: 1,
    unitPrice: 1000,
    zoneId: "on",
    itemKind: "EQUIPMENT",
  },
  {
    type: "ITEM",
    sortOrder: 1,
    name: "Пульт выключенного листа",
    qty: 2,
    unitPrice: 5000,
    zoneId: "off",
    itemKind: "EQUIPMENT",
  },
  {
    type: "ITEM",
    sortOrder: 2,
    name: "Пульт старого листа",
    qty: 1,
    unitPrice: 700,
    zoneId: "legacy",
    itemKind: "EQUIPMENT",
  },
];

const filters: ExportFilters = {
  includeSummary: true,
  allTabsOneSheet: true,
  showEquipmentPrice: true,
  showConsumablePrice: true,
  showServicePrice: true,
  zoneIds: ["on", "off", "legacy"],
};

const brand: PrintBrand = {
  name: "Байкал Стейдж Групп",
  site: "baikalstagegroup.ru",
  logo: null,
  logoRaw: null,
  logoUrl: "/brand/bsg-logo.png",
  invert: false,
};

assert.deepEqual(
  zonesForExport(zones, ["on", "off", "legacy"]).map((zone) => zone.id),
  ["on", "legacy"],
);
assert.deepEqual(
  zonesForExport(
    [
      { id: "off", name: "Выкл", sortOrder: 0, active: false },
      { id: "off2", name: "Тоже выкл", sortOrder: 1, active: false },
    ],
    ["off", "off2"],
  ),
  [],
);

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
  return { pages: doc.numPages, text };
}

async function excelText(blob: Blob) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await blob.arrayBuffer());
  const values: string[] = [];
  wb.eachSheet((sheet) => {
    sheet.eachRow((row) => {
      row.eachCell((cell) => {
        if (cell.value != null) values.push(String(cell.value));
      });
    });
  });
  return values.join("\n");
}

async function main() {
  const html = await buildExportPreviewHtml(meta, zones, blocks, filters, "", brand);
  assert.match(html, /АктивныйЗал/);
  assert.match(html, /Пульт активного листа/);
  assert.match(html, /СтарыйЛист/);
  assert.match(html, /Пульт старого листа/);
  assert.equal(html.includes("ВыключенныйСклад"), false);
  assert.equal(html.includes("Пульт выключенного листа"), false);

  const pdf = await exportQuoteZonesPdf(meta, zones, blocks, filters, {
    download: false,
  });
  const extracted = await pdfText(pdf.blob);
  assert.match(extracted.text, /АктивныйЗал/);
  assert.match(extracted.text, /Пульт активного листа/);
  assert.match(extracted.text, /СтарыйЛист/);
  assert.equal(extracted.text.includes("ВыключенныйСклад"), false);
  assert.equal(extracted.text.includes("Пульт выключенного листа"), false);

  const xls = await exportQuoteZonesExcel(meta, zones, blocks, filters, {
    download: false,
  });
  const sheet = await excelText(xls.blob);
  assert.match(sheet, /АктивныйЗал/);
  assert.match(sheet, /Пульт активного листа/);
  assert.match(sheet, /СтарыйЛист/);
  assert.equal(sheet.includes("ВыключенныйСклад"), false);
  assert.equal(sheet.includes("Пульт выключенного листа"), false);

  const noneActive = await buildExportPreviewHtml(
    meta,
    [
      { id: "off", name: "ВыключенныйСклад", sortOrder: 0, active: false },
      { id: "off2", name: "ВторойВыкл", sortOrder: 1, active: false },
    ],
    blocks,
    { ...filters, zoneIds: ["off", "off2"] },
    "",
    brand,
  );
  assert.equal(noneActive.includes("ВыключенныйСклад"), false);
  assert.equal(noneActive.includes("ВторойВыкл"), false);
  assert.equal(noneActive.includes("Пульт выключенного листа"), false);

  console.log("quote-export-active.test.ts ok");
}

void main();
