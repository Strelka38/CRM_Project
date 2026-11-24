import assert from "node:assert/strict";
import { brandAssetDataUrl } from "../brand-file";
import {
  buildExportPreviewHtml,
  type ExportMeta,
  type PrintBrand,
} from "./quote-zones";

assert.equal(
  brandAssetDataUrl({ data: Buffer.from([1, 2, 3]), contentType: "image/png" }),
  "data:image/png;base64,AQID",
);

const meta: ExportMeta = {
  proposalNumber: "1",
  eventName: "Тест",
  date: "2026-11-04",
  time: "",
  place: "ИрНИТУ",
  client: "Заказчик",
  managerName: "Менеджер",
  cashless: false,
  durationDays: 1,
  discountPercent: 0,
  notes: [],
};

const filters = {
  includeSummary: false,
  allTabsOneSheet: true,
  showEquipmentPrice: true,
  showConsumablePrice: true,
  showServicePrice: true,
  zoneIds: ["z"],
};

const custom: PrintBrand = {
  name: "Байкал Стейдж Групп",
  site: "baikalstagegroup.ru",
  logo: null,
  logoRaw: "data:image/png;base64,QQ==",
  logoUrl: "/brand/bsg-logo.png",
  invert: false,
};

const zone = [{ id: "z", name: "Зал", sortOrder: 0, active: true }];

async function main() {
  const html = await buildExportPreviewHtml(
    meta,
    zone,
    [],
    filters,
    "https://crm.example",
    custom,
  );

  assert.match(html, /src="data:image\/png;base64,QQ=="/);
  assert.match(html, /filter:none/);
  assert.equal(html.includes("/brand/bsg-logo.png"), false);
  assert.equal(html.includes("https://crm.example"), false);

  const light: PrintBrand = { ...custom, invert: true };
  const inverted = await buildExportPreviewHtml(meta, zone, [], filters, "", light);
  assert.match(inverted, /src="data:image\/png;base64,QQ=="/);
  assert.equal(inverted.includes("filter:none"), false);

  console.log("preview-brand.test.ts ok");
}

void main();
