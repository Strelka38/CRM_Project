import assert from "node:assert/strict";
import { STANDARD_PRINT_OPTIONS } from "./print-options";
import { STANDARD_TEMPLATE_ID } from "./export-templates";
import {
  defaultZoneOn,
  mergeZoneOn,
  parseQuoteExportPrefs,
  quoteExportPrefsKey,
  readQuoteExportPrefs,
  reconcileQuoteExportPrefs,
  standardQuoteExportPrefs,
  writeQuoteExportPrefs,
} from "./export-prefs";
import {
  parseExportTemplateSettings,
  signatureForTemplate,
  type ExportTemplate,
} from "./export-templates";

const memory = new Map<string, string>();
const localStorage = {
  getItem(key: string) {
    return memory.has(key) ? memory.get(key)! : null;
  },
  setItem(key: string, value: string) {
    memory.set(key, value);
  },
  removeItem(key: string) {
    memory.delete(key);
  },
};

Object.defineProperty(globalThis, "window", {
  value: { localStorage },
  configurable: true,
});
Object.defineProperty(globalThis, "localStorage", {
  value: localStorage,
  configurable: true,
});

assert.equal(quoteExportPrefsKey(" q1 "), "export.quote.q1");
assert.equal(quoteExportPrefsKey("q1", "mgr-a"), "export.quote.mgr-a.q1");
assert.notEqual(
  quoteExportPrefsKey("same-quote", "mgr-a"),
  quoteExportPrefsKey("same-quote", "mgr-b"),
);

const zonesA = [
  { id: "a1", active: true },
  { id: "a2", active: false },
];
const zonesB = [{ id: "b1", active: true }];

assert.deepEqual(defaultZoneOn(zonesA), { a1: true, a2: false });
assert.deepEqual(mergeZoneOn(zonesA, { a1: false, leftover: true }), {
  a1: false,
  a2: false,
});
assert.deepEqual(mergeZoneOn(zonesB, { a1: false }), { b1: true });

const parsed = parseQuoteExportPrefs({
  templateId: "tpl",
  includeSummary: true,
  showClient: true,
  print: { showClient: true, showLinePrice: false },
  zoneOn: { a1: false, bad: "no" },
});
assert.equal(parsed?.templateId, "tpl");
assert.equal(parsed?.includeSummary, true);
assert.equal(parsed?.print.showClient, true);
assert.equal(parsed?.print.showLinePrice, false);
assert.equal(parsed?.print.showFormedAt, STANDARD_PRINT_OPTIONS.showFormedAt);
assert.equal(parsed?.showKpGrandTotal, true);
assert.equal(parsed?.templateSig, "");
assert.deepEqual(parsed?.zoneOn, { a1: false });
assert.equal(
  parseQuoteExportPrefs({ templateId: "tpl", showKpGrandTotal: false })
    ?.showKpGrandTotal,
  false,
);
assert.equal(parseQuoteExportPrefs(null), null);

writeQuoteExportPrefs("quote-a", {
  ...standardQuoteExportPrefs(zonesA),
  templateId: STANDARD_TEMPLATE_ID,
  includeSummary: true,
  print: { ...STANDARD_PRINT_OPTIONS, showClient: true },
  zoneOn: { a1: false, a2: false },
});
writeQuoteExportPrefs("quote-b", {
  ...standardQuoteExportPrefs(zonesB),
  showEquipmentPrice: false,
  zoneOn: { b1: true },
});

const restoredA = readQuoteExportPrefs("quote-a");
const restoredB = readQuoteExportPrefs("quote-b");
assert.equal(restoredA?.includeSummary, true);
assert.equal(restoredA?.print.showClient, true);
assert.deepEqual(restoredA?.zoneOn, { a1: false, a2: false });
assert.equal(restoredB?.showEquipmentPrice, false);
assert.deepEqual(restoredB?.zoneOn, { b1: true });
assert.equal(readQuoteExportPrefs("quote-c"), null);

writeQuoteExportPrefs("quote-a", {
  ...standardQuoteExportPrefs(zonesA),
  includeSummary: false,
  print: { ...STANDARD_PRINT_OPTIONS },
  zoneOn: defaultZoneOn(zonesA),
});
assert.equal(readQuoteExportPrefs("quote-a")?.includeSummary, false);
assert.equal(readQuoteExportPrefs("quote-a")?.print.showClient, false);
assert.equal(readQuoteExportPrefs("quote-b")?.showEquipmentPrice, false);

writeQuoteExportPrefs(
  "same-quote",
  {
    ...standardQuoteExportPrefs(zonesA),
    includeSummary: true,
    showKpGrandTotal: false,
  },
  "mgr-a",
);
writeQuoteExportPrefs(
  "same-quote",
  {
    ...standardQuoteExportPrefs(zonesA),
    includeSummary: false,
    showKpGrandTotal: true,
  },
  "mgr-b",
);
assert.equal(readQuoteExportPrefs("same-quote", "mgr-a")?.includeSummary, true);
assert.equal(readQuoteExportPrefs("same-quote", "mgr-a")?.showKpGrandTotal, false);
assert.equal(readQuoteExportPrefs("same-quote", "mgr-b")?.includeSummary, false);
assert.equal(readQuoteExportPrefs("same-quote", "mgr-b")?.showKpGrandTotal, true);
assert.equal(readQuoteExportPrefs("same-quote"), null);

const personal: ExportTemplate = {
  id: "tpl-live",
  name: "Личный",
  comment: "",
  note: "Своё",
  settings: {
    ...parseExportTemplateSettings(null),
    showKpGrandTotal: true,
  },
};
const liveSig = signatureForTemplate(personal.id, [personal]);
const storedLive = {
  ...standardQuoteExportPrefs(zonesA),
  templateId: personal.id,
  showKpGrandTotal: true,
  includeSummary: true,
  zoneOn: { a1: false, a2: false },
  templateSig: liveSig,
};

const kept = reconcileQuoteExportPrefs({
  stored: storedLive,
  templates: [personal],
  defaultTemplateId: personal.id,
  zones: zonesA,
});
assert.equal(kept.includeSummary, true);
assert.equal(kept.showKpGrandTotal, true);
assert.deepEqual(kept.zoneOn, { a1: false, a2: false });
assert.equal(kept.templateSig, liveSig);

const edited: ExportTemplate = {
  ...personal,
  settings: { ...personal.settings, showKpGrandTotal: false, includeSummary: false },
};
const refreshed = reconcileQuoteExportPrefs({
  stored: storedLive,
  templates: [edited],
  defaultTemplateId: edited.id,
  zones: zonesA,
});
assert.equal(refreshed.showKpGrandTotal, false);
assert.equal(refreshed.includeSummary, false);
assert.deepEqual(refreshed.zoneOn, { a1: false, a2: false });
assert.equal(refreshed.templateSig, signatureForTemplate(edited.id, [edited]));

const legacy = reconcileQuoteExportPrefs({
  stored: { ...storedLive, templateSig: "" },
  templates: [edited],
  defaultTemplateId: edited.id,
  zones: zonesA,
});
assert.equal(legacy.showKpGrandTotal, false);
assert.deepEqual(legacy.zoneOn, { a1: false, a2: false });

const deleted = reconcileQuoteExportPrefs({
  stored: storedLive,
  templates: [],
  defaultTemplateId: "gone-default",
  zones: zonesA,
});
assert.equal(deleted.templateId, STANDARD_TEMPLATE_ID);
assert.equal(deleted.showKpGrandTotal, true);
assert.deepEqual(deleted.zoneOn, { a1: false, a2: false });

const other: ExportTemplate = {
  id: "tpl-default",
  name: "Другой",
  comment: "",
  note: "",
  settings: { ...parseExportTemplateSettings(null), showEquipmentPrice: false },
};
const afterDefault = reconcileQuoteExportPrefs({
  stored: storedLive,
  templates: [personal, other],
  defaultTemplateId: other.id,
  zones: zonesA,
});
assert.equal(afterDefault.templateId, personal.id);
assert.equal(afterDefault.includeSummary, true);

const staleLast = reconcileQuoteExportPrefs({
  stored: null,
  templates: [other],
  defaultTemplateId: other.id,
  lastTemplateId: "deleted-last",
  hasLastTemplate: true,
  zones: zonesB,
});
assert.equal(staleLast.templateId, other.id);
assert.equal(staleLast.showEquipmentPrice, false);

writeQuoteExportPrefs("quote-sig", {
  ...storedLive,
  templateSig: liveSig,
});
assert.equal(readQuoteExportPrefs("quote-sig")?.templateSig, liveSig);

console.log("export-prefs.test.ts ok");
