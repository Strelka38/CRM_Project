import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(process.cwd(), "src");

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

const route = read("app/api/export-templates/route.ts");
const personal = read("lib/export/export-templates-personal.ts");
const settings = read("app/api/settings/route.ts");
const brand = read("app/api/brand/route.ts");
const share = read("app/api/quotes/[id]/share/route.ts");
const shareView = read("lib/quote-share-view.ts");
const kpApi = read("app/api/kp/[token]/route.ts");

assert.match(route, /session\.user\.id/);
assert.match(route, /requireManager/);
assert.equal(route.includes("EXPORT_TEMPLATES_KEY"), false);
assert.equal(/\buserId\b/.test(route) && route.includes("rec.userId"), false);
assert.equal(route.includes("rec.userId"), false);
assert.equal(route.includes("rec.ownerId"), false);
assert.equal(route.includes("kpDefaultTemplateId"), false);

assert.match(personal, /personalExportTemplatesKey/);
assert.match(personal, /\$transaction/);
assert.match(personal, /pg_advisory_xact_lock/);
assert.match(personal, /seedPersonalExportStore/);
assert.match(personal, /if \(row\)/);

assert.equal(settings.includes("exportTemplates.user"), false);
assert.equal(settings.includes("personalExportTemplatesKey"), false);
assert.equal(brand.includes("exportTemplates"), false);
assert.equal(brand.includes("personalExport"), false);

assert.match(share, /publishedByUserId: session\.user\.id/);
assert.match(share, /resolveExportTemplateId/);
assert.match(share, /store\.templates/);
assert.equal(share.includes("body.userId"), false);
assert.equal(share.includes("body.note"), false);
assert.match(shareView, /sharePublisherId/);
assert.match(shareView, /shareTemplateId/);
assert.match(shareView, /noteForPublishedTemplate/);
assert.match(shareView, /readPersonalExportStoreIfPresent/);
assert.match(shareView, /blocksForExport/);
assert.equal(shareView.includes("EXPORT_TEMPLATES_KEY"), false);
assert.equal(shareView.includes("defaultTemplateId"), false);
assert.equal(kpApi.includes("templates"), false);
assert.equal(kpApi.includes("publishedByUserId"), false);
assert.equal(kpApi.includes("templateId"), false);

const modal = read("components/ExportQuoteModal.tsx");
assert.match(modal, /Создать/);
assert.match(modal, /Редактировать/);
assert.match(modal, /Удалить/);
assert.match(modal, /useSession/);
assert.match(modal, /readQuoteExportPrefs\(quoteId, userId\)/);
assert.match(modal, /reconcileQuoteExportPrefs/);
assert.match(modal, /templatesReady/);
assert.match(modal, /formMode !== "idle"/);
assert.match(modal, /\.\.\.filters, templateId/);
assert.equal(modal.includes("/api/settings"), false);

const kpSettings = read("components/KpTemplatesSettings.tsx");
assert.match(kpSettings, /defaultTemplateId/);
assert.equal(kpSettings.includes("/api/settings"), false);
assert.equal(kpSettings.includes("kpDefaultTemplateId"), false);

console.log("export-templates-scope.test.ts ok");
