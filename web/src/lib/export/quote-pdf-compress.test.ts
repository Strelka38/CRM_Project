import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { deflateSync } from "node:zlib";
import {
  exportQuoteZonesPdf,
  type ExportFilters,
  type ExportMeta,
} from "./quote-zones";
import type { QuoteBlockInput, ZoneInput } from "../quote-calc";

const publicRoot = join(process.cwd(), "public");

function crc32(buf: Buffer) {
  let crc = 0xffffffff;
  for (const byte of buf) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer) {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(8 + data.length + 4);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), 8 + data.length);
  return out;
}

/** Крупный PNG без потери качества: 1600×1600 RGBA, как загруженный знак. */
function largeLogoPng(size = 1600) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    const row = y * (size * 4 + 1);
    raw[row] = 0;
    for (let x = 0; x < size; x++) {
      const i = row + 1 + x * 4;
      const on = (x - size / 2) ** 2 + (y - size / 2) ** 2 < (size / 3) ** 2;
      raw[i] = on ? 15 : 0;
      raw[i + 1] = on ? 23 : 0;
      raw[i + 2] = on ? 41 : 0;
      raw[i + 3] = on ? 255 : 0;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

const largeLogo = largeLogoPng();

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

let logoMode: "default" | "large" = "large";

globalThis.fetch = async (input: RequestInfo | URL) => {
  const url = String(input);
  const path = url.replace(/^https?:\/\/[^/]+/, "");
  if (path === "/api/brand" || url.endsWith("/api/brand")) {
    return Response.json({
      kpName: "Байкал Стейдж Групп",
      kpSite: "baikalstagegroup.ru",
      kpLogoUrl: logoMode === "large" ? "/brand/large-logo.png" : "/brand/bsg-logo.png",
      kpLogoInvert: false,
    });
  }
  if (path.startsWith("/fonts/")) {
    return fileResponse(join(publicRoot, path), "font/ttf");
  }
  if (path === "/brand/bsg-logo.png") {
    return fileResponse(join(publicRoot, "brand/bsg-logo.png"), "image/png");
  }
  if (path === "/brand/large-logo.png") {
    return new Response(largeLogo, {
      status: 200,
      headers: { "content-type": "image/png" },
    });
  }
  return new Response("not found", { status: 404 });
};

const zones: ZoneInput[] = [
  { id: "z1", name: "Зал", sortOrder: 0, active: true },
  { id: "z2", name: "Сцена", sortOrder: 1, active: true },
];

const blocks: QuoteBlockInput[] = [];
let sort = 0;
for (const zone of zones) {
  blocks.push({
    type: "SECTION",
    sortOrder: sort++,
    title: `Раздел ${zone.name}`,
    zoneId: zone.id,
  });
  for (let i = 1; i <= 48; i++) {
    blocks.push({
      type: "ITEM",
      sortOrder: sort++,
      name: `Позиция ${zone.name} ${i} — комплект оборудования для мероприятия`,
      qty: 2,
      unitPrice: 1500 + i,
      zoneId: zone.id,
      itemKind: i % 5 === 0 ? "SERVICE" : "EQUIPMENT",
    });
  }
}

const meta: ExportMeta = {
  proposalNumber: "КП-100",
  eventName: "Представительный документ экспорта",
  date: "2026-12-19",
  time: "18:00",
  place: "Иркутск",
  client: "Заказчик Тест",
  managerName: "Менеджер",
  cashless: true,
  cashlessPercent: 10,
  durationDays: 2,
  discountPercent: 0,
  notes: [],
  estimateDisclaimer: "Цены действительны 5 дней.",
};

const filters: ExportFilters = {
  includeSummary: true,
  allTabsOneSheet: true,
  showEquipmentPrice: true,
  showConsumablePrice: true,
  showServicePrice: true,
  zoneIds: ["z1", "z2"],
};

async function inspect(blob: Blob) {
  const buf = Buffer.from(await blob.arrayBuffer());
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise;
  let text = "";
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    text += content.items
      .map((item) => ("str" in item ? item.str : ""))
      .join(" ");
  }
  const raw = buf.toString("latin1");
  return {
    bytes: buf.length,
    pages: doc.numPages,
    text,
    flate: (raw.match(/\/FlateDecode/g) || []).length,
    fontFiles: (raw.match(/\/FontFile2/g) || []).length,
    images: (raw.match(/\/Subtype \/Image/g) || []).length,
  };
}

async function main() {
  logoMode = "large";
  const large = await exportQuoteZonesPdf(meta, zones, blocks, filters, {
    download: false,
  });
  const largeInfo = await inspect(large.blob);
  assert.equal(largeInfo.pages, 4);
  assert.ok(largeInfo.bytes <= 4 * 1024 * 1024, `PDF ${largeInfo.bytes} bytes`);
  assert.ok(largeInfo.flate > 0);
  assert.equal(largeInfo.fontFiles, 2);
  assert.ok(largeInfo.images >= 1);
  assert.match(largeInfo.text, /Представительный/);
  assert.match(largeInfo.text, /Позиция Зал 1/);
  assert.match(largeInfo.text, /ОПЛАТЕ/);

  logoMode = "default";
  const normal = await exportQuoteZonesPdf(meta, zones, blocks, filters, {
    download: false,
  });
  const normalInfo = await inspect(normal.blob);
  assert.equal(normalInfo.pages, 4);
  assert.ok(normalInfo.bytes <= 4 * 1024 * 1024);
  assert.match(normalInfo.text, /Представительный/);

  console.log(
    JSON.stringify({
      largeBytes: largeInfo.bytes,
      defaultBytes: normalInfo.bytes,
      pages: largeInfo.pages,
    }),
  );
  console.log("quote-pdf-compress.test.ts ok");
}

void main();
